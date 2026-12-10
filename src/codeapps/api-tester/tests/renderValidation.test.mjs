import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isValidGuid, parseContextObject, validateRenderInputs } from '../src/tools/render-template/renderValidation.ts'
import { insertSnippet } from '../src/tools/render-template/editorInsert.ts'

const guid = '00000000-0000-0000-0000-000000000001'
const empty = { template: '', context: '', table: '', recordId: '', resource: '' }

test('context must be a JSON object; blank optional context is omitted', () => {
  assert.deepEqual(parseContextObject(' {"name":"Cris"} ', 'Context', true), {
    ok: true, value: ' {"name":"Cris"} ', keys: ['name'],
  })
  assert.deepEqual(parseContextObject('  ', 'Additional Context', false), { ok: true, value: undefined, keys: [] })
  for (const [text, fragment] of [['', 'required'], ['{', 'not valid JSON'], ['[]', 'array'], ['null', 'null'], ['42', 'number'], ['"x"', 'string']]) {
    const result = parseContextObject(text, 'Context', true)
    assert.equal(result.ok, false, text)
    assert.match(result.error, new RegExp(fragment), text)
  }
})

test('simple mode sends Template and Context only', () => {
  assert.deepEqual(validateRenderInputs('simple', { ...empty, template: 'Hello {{ name }}', context: '{"name":"Cris"}', table: 'account', recordId: guid }), {
    ok: true,
    request: { mode: 'simple', Template: 'Hello {{ name }}', Context: '{"name":"Cris"}' },
  })
  const invalid = validateRenderInputs('simple', { ...empty, template: ' ', context: '[]' })
  assert.equal(invalid.ok, false)
  assert.deepEqual(Object.keys(invalid.errors).sort(), ['context', 'template'])
})

test('record mode requires template, table and a valid GUID and omits blank context', () => {
  assert.deepEqual(validateRenderInputs('record', { ...empty, template: '{{ name }}', table: ' account ', recordId: ` ${guid} ` }), {
    ok: true,
    request: { mode: 'record', Template: '{{ name }}', RecordType: 'account', RecordId: guid },
  })
  const withContext = validateRenderInputs('record', { ...empty, template: 'x', table: 'account', recordId: guid, context: '{"name":"Override"}' })
  assert.equal(withContext.request.AdditionalContext, '{"name":"Override"}')
  const invalid = validateRenderInputs('record', { ...empty, recordId: 'not-a-guid', context: 'null' })
  assert.deepEqual(Object.keys(invalid.errors).sort(), ['context', 'recordId', 'table', 'template'])
})

test('web resource mode requires a resource and never sends editor text', () => {
  const result = validateRenderInputs('web', { ...empty, template: 'draft', resource: 'csp_/a.liquid', table: 'contact', recordId: guid })
  assert.deepEqual(result, {
    ok: true,
    request: { mode: 'web', WebResourceName: 'csp_/a.liquid', RecordType: 'contact', RecordId: guid },
  })
  const missing = validateRenderInputs('web', { ...empty, table: 'contact', recordId: guid })
  assert.deepEqual(Object.keys(missing.errors), ['resource'])
})

test('guid and cursor insertion helpers', () => {
  assert.equal(isValidGuid(guid.toUpperCase()), true)
  assert.equal(isValidGuid('{' + guid + '}'), false)
  assert.deepEqual(insertSnippet('Hello world', 6, 11, '{{ name }}'), { value: 'Hello {{ name }}', cursor: 16 })
  assert.deepEqual(insertSnippet('ab', 1, 1, 'X'), { value: 'aXb', cursor: 2 })
})
