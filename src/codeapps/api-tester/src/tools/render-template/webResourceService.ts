import { WebresourcesetService } from '../../generated/services/WebresourcesetService.ts'
import { Csp_Dataverse_PublishWebResourceService } from '../../generated/services/Csp_Dataverse_PublishWebResourceService.ts'
import { unwrapResult } from './serviceErrors.ts'

export interface WebResourceSummary {
  id: string
  name: string
  displayName: string
}

export interface LoadedWebResource extends WebResourceSummary {
  content: string
  versionNumber: number | null
  modifiedOn: string | null
}

export const webResourceSearchSize = 25

export function decodeBase64Utf8(base64: string): string {
  const binary = atob(base64)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new TextDecoder('utf-8').decode(bytes)
}

export function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

function odataString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** Server-side search by unique name. */
export async function searchWebResources(term: string): Promise<WebResourceSummary[]> {
  const trimmed = term.trim()
  const result = await WebresourcesetService.getAll({
    select: ['webresourceid', 'name', 'displayname'],
    ...(trimmed ? { filter: `contains(name,${odataString(trimmed)})` } : {}),
    orderBy: ['name asc'],
    top: webResourceSearchSize,
  })
  const rows = unwrapResult(result, 'Web resource search') ?? []
  return rows.map((row) => ({ id: row.webresourceid, name: row.name, displayName: row.displayname ?? '' }))
}

export async function loadWebResource(id: string): Promise<LoadedWebResource> {
  const result = await WebresourcesetService.get(id, {
    select: ['webresourceid', 'name', 'displayname', 'content', 'versionnumber', 'modifiedon'],
  })
  const row = unwrapResult(result, 'Web resource load')
  if (!row) throw new Error('Web resource load returned no record.')
  let content = ''
  try {
    content = row.content ? decodeBase64Utf8(row.content) : ''
  } catch {
    throw new Error(`Web resource "${row.name}" content is not valid Base64 UTF-8 text.`)
  }
  return {
    id: row.webresourceid,
    name: row.name,
    displayName: row.displayname ?? '',
    content,
    versionNumber: row.versionnumber ?? null,
    modifiedOn: row.modifiedon ?? null,
  }
}

export class ConcurrentChangeError extends Error {
  constructor(name: string) {
    super(`Web resource "${name}" was changed by someone else after it was loaded. Reload it before saving; your draft was kept.`)
    this.name = 'ConcurrentChangeError'
  }
}

export interface ResourceRevision {
  versionNumber: number | null
  modifiedOn: string | null
}

async function readRevision(id: string): Promise<ResourceRevision> {
  const result = await WebresourcesetService.get(id, { select: ['versionnumber', 'modifiedon'] })
  const row = unwrapResult(result, 'Web resource version check')
  if (!row) throw new Error('Web resource version check returned no record.')
  return { versionNumber: row.versionnumber ?? null, modifiedOn: row.modifiedon ?? null }
}

/**
 * Saves the draft after confirming the resource has not changed since `expected` was read.
 * Returns the revision after the save so a later save can detect further concurrent changes, or null
 * when the save succeeded but the new revision could not be read.
 */
export async function saveWebResource(
  resource: { id: string; name: string },
  expected: ResourceRevision,
  content: string,
): Promise<ResourceRevision | null> {
  const current = await readRevision(resource.id)
  if (current.versionNumber !== expected.versionNumber || current.modifiedOn !== expected.modifiedOn) {
    throw new ConcurrentChangeError(resource.name)
  }
  const result = await WebresourcesetService.update(resource.id, { content: encodeUtf8Base64(content) })
  unwrapResult(result, 'Web resource save')
  try {
    return await readRevision(resource.id)
  } catch (error) {
    console.error('Web resource saved, but its new revision could not be read.', error)
    return null
  }
}

export async function publishWebResource(name: string): Promise<void> {
  const result = await Csp_Dataverse_PublishWebResourceService.csp_Dataverse_PublishWebResource(name)
  unwrapResult(result, 'Web resource publish')
}
