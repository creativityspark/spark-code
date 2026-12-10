import { Csp_Dataverse_RunFetchXmlJsonService } from '../../generated/services/Csp_Dataverse_RunFetchXmlJsonService.ts'
import type { TableInfo } from './metadataService.ts'
import { responseObject, unwrapResult } from './serviceErrors.ts'

export interface RecordMatch {
  id: string
  name: string
}

const api = 'csp_Dataverse_RunFetchXmlJson'
export const lookupPageSize = 25

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Escapes FetchXML like-operator wildcards so the search term matches literally. */
function escapeLike(value: string): string {
  return value.replace(/[[%_]/g, '[$&]')
}

export function buildLookupFetchXml(table: TableInfo, term: string): string {
  const entity = escapeXml(table.logicalName)
  const id = escapeXml(table.primaryIdAttribute)
  const name = table.primaryNameAttribute ? escapeXml(table.primaryNameAttribute) : null
  const filter = name && term.trim()
    ? `<filter><condition attribute="${name}" operator="like" value="%${escapeXml(escapeLike(term.trim()))}%"/></filter>`
    : ''
  const order = name ? `<order attribute="${name}"/>` : ''
  return `<fetch top="${lookupPageSize}"><entity name="${entity}"><attribute name="${id}"/>`
    + `${name ? `<attribute name="${name}"/>` : ''}${order}${filter}</entity></fetch>`
}

export async function searchRecords(table: TableInfo, term: string): Promise<RecordMatch[]> {
  const result = await Csp_Dataverse_RunFetchXmlJsonService.csp_Dataverse_RunFetchXmlJson(
    buildLookupFetchXml(table, term),
  )
  const data = responseObject(unwrapResult(result, api), api)
  if (typeof data.ResultsJson !== 'string') throw new Error(`${api} returned no ResultsJson.`)
  const rows: unknown = JSON.parse(data.ResultsJson)
  if (!Array.isArray(rows)) throw new Error(`${api} returned ResultsJson that is not an array.`)
  return rows.flatMap((row): RecordMatch[] => {
    if (!row || typeof row !== 'object') return []
    const values = row as Record<string, unknown>
    const id = values[table.primaryIdAttribute]
    if (typeof id !== 'string') return []
    const name = table.primaryNameAttribute ? values[table.primaryNameAttribute] : undefined
    return [{ id, name: typeof name === 'string' && name ? name : '(no name)' }]
  })
}
