import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const simpleCall = mock.fn()
const recordCall = mock.fn()
const webCall = mock.fn()
const metadataCall = mock.fn()
const fetchCall = mock.fn()
const publishCall = mock.fn()
const webresource = { get: mock.fn(), getAll: mock.fn(), update: mock.fn() }

const services = {
  Csp_Templates_RenderTemplateService: { Csp_Templates_RenderTemplateService: { csp_Templates_RenderTemplate: simpleCall } },
  Csp_Templates_RenderDataverseTemplateService: { Csp_Templates_RenderDataverseTemplateService: { csp_Templates_RenderDataverseTemplate: recordCall } },
  Csp_Templates_RenderWebResourceTemplateService: { Csp_Templates_RenderWebResourceTemplateService: { csp_Templates_RenderWebResourceTemplate: webCall } },
  RetrieveMetadataChangesService: { RetrieveMetadataChangesService: { RetrieveMetadataChanges: metadataCall } },
  Csp_Dataverse_RunFetchXmlJsonService: { Csp_Dataverse_RunFetchXmlJsonService: { csp_Dataverse_RunFetchXmlJson: fetchCall } },
  Csp_Dataverse_PublishWebResourceService: { Csp_Dataverse_PublishWebResourceService: { csp_Dataverse_PublishWebResource: publishCall } },
  WebresourcesetService: { WebresourcesetService: webresource },
}
for (const [name, namedExports] of Object.entries(services)) {
  mock.module(`../src/generated/services/${name}.ts`, { namedExports })
}

const { renderTemplate } = await import('../src/tools/render-template/renderTemplateService.ts')
const { listFields, listTables } = await import('../src/tools/render-template/metadataService.ts')
const { buildLookupFetchXml, searchRecords } = await import('../src/tools/render-template/recordLookupService.ts')
const web = await import('../src/tools/render-template/webResourceService.ts')
const { saveAndPublish, publishSaved } = await import('../src/tools/render-template/savePublish.ts')
const { classifyServiceError } = await import('../src/tools/render-template/serviceErrors.ts')

const guid = '00000000-0000-0000-0000-000000000001'

test('each mode calls only its own action with the documented parameters', async () => {
  simpleCall.mock.mockImplementation(async () => ({ success: true, data: { Results: 'Hello Cris' } }))
  recordCall.mock.mockImplementation(async () => ({ success: true, data: { Results: 'Override' } }))
  webCall.mock.mockImplementation(async () => ({
    success: true,
    data: { Results: '<h1>Hi</h1>', FrontMatter: { '@odata.type': '#Microsoft.Dynamics.CRM.expando', title: 'Welcome Cris' } },
  }))

  assert.deepEqual(await renderTemplate({ mode: 'simple', Template: 'Hello {{ name }}', Context: '{"name":"Cris"}' }), { results: 'Hello Cris', frontMatter: null })
  assert.deepEqual(simpleCall.mock.calls[0].arguments, ['Hello {{ name }}', '{"name":"Cris"}'])

  await renderTemplate({ mode: 'record', Template: '{{ name }}', RecordType: 'account', RecordId: guid })
  assert.deepEqual(recordCall.mock.calls[0].arguments, ['{{ name }}', undefined, guid, 'account'])

  assert.deepEqual(
    await renderTemplate({ mode: 'web', WebResourceName: 'csp_/a.liquid', RecordType: 'account', RecordId: guid, AdditionalContext: '{}' }),
    { results: '<h1>Hi</h1>', frontMatter: { title: 'Welcome Cris' } },
  )
  assert.deepEqual(webCall.mock.calls[0].arguments, ['csp_/a.liquid', guid, 'account', '{}'])
  assert.equal(simpleCall.mock.callCount(), 1)
  assert.equal(recordCall.mock.callCount(), 1)
})

test('render adapters reject SDK failures and invalid response shapes', async () => {
  const fault = Object.assign(new Error('Principal user is missing prvReadAccount privilege'), { status: 403 })
  simpleCall.mock.mockImplementation(async () => ({ success: false, error: fault }))
  await assert.rejects(renderTemplate({ mode: 'simple', Template: 'x', Context: '{}' }), fault)
  assert.equal(classifyServiceError(fault), 'permission')

  simpleCall.mock.mockImplementation(async () => ({ success: true, data: { Results: 5 } }))
  await assert.rejects(renderTemplate({ mode: 'simple', Template: 'x', Context: '{}' }), /invalid Results/)

  webCall.mock.mockImplementation(async () => ({ success: true, data: { Results: '' } }))
  assert.deepEqual(
    await renderTemplate({ mode: 'web', WebResourceName: 'a', RecordType: 'account', RecordId: guid }),
    { results: '', frontMatter: null },
  )
})

test('metadata uses RetrieveMetadataChanges with a serialized query and caches results', async () => {
  metadataCall.mock.mockImplementation(async (query) => {
    const parsed = JSON.parse(query)
    if (parsed.AttributeQuery) {
      return {
        success: true,
        data: {
          EntityMetadata: [{
            LogicalName: 'account',
            Attributes: [
              { LogicalName: 'name', DisplayName: { UserLocalizedLabel: { Label: 'Account Name' } } },
              { LogicalName: 'primarycontactidname', AttributeOf: 'primarycontactid' },
              { LogicalName: 'accountnumber', DisplayName: { UserLocalizedLabel: null } },
            ],
          }],
        },
      }
    }
    return {
      success: true,
      data: {
        EntityMetadata: [
          { LogicalName: 'contact', PrimaryIdAttribute: 'contactid', PrimaryNameAttribute: 'fullname', DisplayName: { UserLocalizedLabel: { Label: 'Contact' } } },
          { LogicalName: 'account', PrimaryIdAttribute: 'accountid', PrimaryNameAttribute: 'name', DisplayName: {} },
        ],
      },
    }
  })
  const tables = await listTables()
  assert.deepEqual(tables.map((table) => [table.logicalName, table.displayName]), [['account', 'account'], ['contact', 'Contact']])
  await listTables()
  assert.equal(metadataCall.mock.callCount(), 1)
  assert.equal(typeof metadataCall.mock.calls[0].arguments[0], 'string')
  // Web API metadata condition values are Edm.String, even for Boolean conditions.
  const tableQuery = JSON.parse(metadataCall.mock.calls[0].arguments[0])
  assert.deepEqual(tableQuery.Criteria.Conditions[0].Value, { Value: 'false', Type: 'System.Boolean' })
  assert.deepEqual(await listFields('Account'), [
    { logicalName: 'name', displayName: 'Account Name' },
    { logicalName: 'accountnumber', displayName: 'accountnumber' },
  ])
  const fieldQuery = JSON.parse(metadataCall.mock.calls[1].arguments[0])
  assert.equal(fieldQuery.Criteria.Conditions[0].Value.Value, 'account')

  metadataCall.mock.mockImplementation(async () => ({ success: true, data: { EntityMetadata: [] } }))
  await assert.rejects(listFields('missing'), /not found/)
})

test('record lookup builds escaped FetchXML and maps ResultsJson rows', async () => {
  const table = { logicalName: 'account', displayName: 'Account', primaryIdAttribute: 'accountid', primaryNameAttribute: 'name' }
  const xml = buildLookupFetchXml(table, ` O'Brien & 50%_ `)
  assert.match(xml, /value="%O&apos;Brien &amp; 50\[%\]\[_\]%"/)
  assert.match(xml, /<fetch top="25">/)
  assert.doesNotMatch(buildLookupFetchXml(table, ''), /<filter>/)

  fetchCall.mock.mockImplementation(async () => ({
    success: true,
    data: { ResultsJson: JSON.stringify([{ accountid: guid, name: 'Contoso' }, { accountid: 'b', name: null }, { name: 'no id' }]) },
  }))
  assert.deepEqual(await searchRecords(table, 'Con'), [{ id: guid, name: 'Contoso' }, { id: 'b', name: '(no name)' }])
})

test('web resources round-trip UTF-8 content and search by name server-side', async () => {
  const text = '---\ntitle: Café ✓\n---\n<h1>{{ name }}</h1>'
  const encoded = web.encodeUtf8Base64(text)
  assert.equal(web.decodeBase64Utf8(encoded), text)

  webresource.getAll.mock.mockImplementation(async () => ({ success: true, data: [{ webresourceid: '1', name: "csp_/o'k.liquid", displayname: 'OK' }] }))
  assert.deepEqual(await web.searchWebResources(" o'k "), [{ id: '1', name: "csp_/o'k.liquid", displayName: 'OK' }])
  assert.equal(webresource.getAll.mock.calls[0].arguments[0].filter, "contains(name,'o''k')")

  webresource.get.mock.mockImplementation(async () => ({
    success: true,
    data: { webresourceid: '1', name: 'csp_/a.liquid', content: encoded, versionnumber: 7, modifiedon: 't1' },
  }))
  const loaded = await web.loadWebResource('1')
  assert.equal(loaded.content, text)
  assert.equal(loaded.versionNumber, 7)
})

test('save blocks concurrent changes and publish failure stays saved-but-unpublished', async () => {
  const resource = { id: '1', name: 'csp_/a.liquid' }
  webresource.update.mock.resetCalls()
  webresource.get.mock.mockImplementation(async () => ({ success: true, data: { versionnumber: 8, modifiedon: 't2' } }))
  await assert.rejects(web.saveWebResource(resource, { versionNumber: 7, modifiedOn: 't1' }, 'draft'), web.ConcurrentChangeError)
  assert.equal(webresource.update.mock.callCount(), 0)

  const phases = []
  const outcome = await saveAndPublish(resource, { versionNumber: 7, modifiedOn: 't1' }, 'draft', {
    save: async () => ({ versionNumber: 9, modifiedOn: 't3' }),
    publish: async () => { throw new Error('PublishXml failed') },
  }, (phase) => { phases.push(phase.phase) })
  assert.deepEqual(phases, ['saving', 'publishing', 'publish-failed'])
  assert.equal(outcome.final.savedContent, 'draft')
  assert.match(outcome.final.message, /saved but are not confirmed published/)
  assert.deepEqual(outcome.revision, { versionNumber: 9, modifiedOn: 't3' })

  const retried = await publishSaved(resource.name, 'draft', async () => {}, () => {})
  assert.deepEqual(retried, { phase: 'published', savedContent: 'draft' })

  const failedSave = await saveAndPublish(resource, { versionNumber: 7, modifiedOn: 't1' }, 'draft', {
    save: async () => { throw new web.ConcurrentChangeError(resource.name) },
    publish: async () => { throw new Error('should not publish') },
  }, () => {})
  assert.equal(failedSave.final.phase, 'save-failed')
  assert.match(failedSave.final.message, /changed by someone else/)
  assert.deepEqual(failedSave.revision, { versionNumber: 7, modifiedOn: 't1' })
})

test('successful save writes Base64 content after the version check', async () => {
  const resource = { id: '1', name: 'csp_/a.liquid' }
  let version = 7
  webresource.get.mock.mockImplementation(async () => ({ success: true, data: { versionnumber: version, modifiedon: 't1' } }))
  webresource.update.mock.mockImplementation(async () => { version = 8; return { success: true, data: {} } })
  const revision = await web.saveWebResource(resource, { versionNumber: 7, modifiedOn: 't1' }, 'é')
  assert.deepEqual(webresource.update.mock.calls.at(-1).arguments, ['1', { content: web.encodeUtf8Base64('é') }])
  assert.deepEqual(revision, { versionNumber: 8, modifiedOn: 't1' })
})
