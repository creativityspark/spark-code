import { RetrieveMetadataChangesService } from '../../generated/services/RetrieveMetadataChangesService.ts'
import { responseObject, unwrapResult } from './serviceErrors.ts'

export interface TableInfo {
  logicalName: string
  displayName: string
  primaryIdAttribute: string
  primaryNameAttribute: string | null
}

export interface FieldInfo {
  logicalName: string
  displayName: string
}

const api = 'RetrieveMetadataChanges'

function label(value: unknown, fallback: string): string {
  if (value && typeof value === 'object' && 'UserLocalizedLabel' in value) {
    const localized = value.UserLocalizedLabel
    if (localized && typeof localized === 'object' && 'Label' in localized
      && typeof localized.Label === 'string' && localized.Label.trim()) {
      return localized.Label
    }
  }
  return fallback
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null
}

async function retrieveEntityMetadata(query: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  // The generated client serializes object function parameters with String(), producing
  // "[object Object]". Passing the JSON text makes the parameter alias carry the real query.
  const result = await RetrieveMetadataChangesService.RetrieveMetadataChanges(
    JSON.stringify(query) as unknown as Record<string, unknown>,
  )
  const data = responseObject(unwrapResult(result, api), api)
  if (!Array.isArray(data.EntityMetadata)) throw new Error(`${api} returned no EntityMetadata collection.`)
  return data.EntityMetadata.filter((item): item is Record<string, unknown> =>
    Boolean(item) && typeof item === 'object' && !Array.isArray(item))
}

export function tablesQuery() {
  return {
    Criteria: {
      FilterOperator: 'And',
      Conditions: [{
        PropertyName: 'IsIntersect',
        ConditionOperator: 'Equals',
        // Web API metadata condition values are Edm.String; the Type member supplies the real type.
        Value: { Value: 'false', Type: 'System.Boolean' },
      }],
    },
    Properties: {
      AllProperties: false,
      PropertyNames: ['LogicalName', 'DisplayName', 'PrimaryIdAttribute', 'PrimaryNameAttribute'],
    },
  }
}

export function fieldsQuery(logicalName: string) {
  return {
    Criteria: {
      FilterOperator: 'And',
      Conditions: [{
        PropertyName: 'LogicalName',
        ConditionOperator: 'Equals',
        Value: { Value: logicalName, Type: 'System.String' },
      }],
    },
    Properties: { AllProperties: false, PropertyNames: ['LogicalName', 'Attributes'] },
    AttributeQuery: {
      Properties: { AllProperties: false, PropertyNames: ['LogicalName', 'DisplayName', 'AttributeOf'] },
    },
  }
}

let tablesCache: Promise<TableInfo[]> | null = null
const fieldsCache = new Map<string, Promise<FieldInfo[]>>()

/** Lists tables from environment metadata. Listing a table does not imply read access to its rows. */
export function listTables(): Promise<TableInfo[]> {
  tablesCache ??= retrieveEntityMetadata(tablesQuery()).then((items) => items
    .map((item): TableInfo | null => {
      const logicalName = text(item.LogicalName)
      const primaryIdAttribute = text(item.PrimaryIdAttribute)
      if (!logicalName || !primaryIdAttribute) return null
      return {
        logicalName,
        displayName: label(item.DisplayName, logicalName),
        primaryIdAttribute,
        primaryNameAttribute: text(item.PrimaryNameAttribute),
      }
    })
    .filter((item): item is TableInfo => item !== null)
    .sort((a, b) => a.logicalName.localeCompare(b.logicalName)))
  tablesCache.catch(() => { tablesCache = null })
  return tablesCache
}

export function listFields(table: string): Promise<FieldInfo[]> {
  const key = table.trim().toLowerCase()
  let cached = fieldsCache.get(key)
  if (!cached) {
    cached = retrieveEntityMetadata(fieldsQuery(key)).then((items) => {
      const entity = items.find((item) => item.LogicalName === key)
      if (!entity) throw new Error(`Table "${key}" was not found in environment metadata.`)
      if (!Array.isArray(entity.Attributes)) throw new Error(`${api} returned no attributes for "${key}".`)
      return entity.Attributes
        .filter((attribute): attribute is Record<string, unknown> =>
          Boolean(attribute) && typeof attribute === 'object' && !text(attribute.AttributeOf))
        .map((attribute) => {
          const logicalName = text(attribute.LogicalName) ?? ''
          return { logicalName, displayName: label(attribute.DisplayName, logicalName) }
        })
        .filter((field) => field.logicalName)
        .sort((a, b) => a.displayName.localeCompare(b.displayName))
    })
    fieldsCache.set(key, cached)
    cached.catch(() => { fieldsCache.delete(key) })
  }
  return cached
}

export function clearMetadataCache() {
  tablesCache = null
  fieldsCache.clear()
}
