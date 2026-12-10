import type { RenderMode } from './renderTypes.ts'

const guidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isValidGuid(value: string): boolean {
  return guidPattern.test(value.trim())
}

export type ContextParseResult =
  | { ok: true; value: string | undefined; keys: string[] }
  | { ok: false; error: string }

/**
 * Parses a context editor as a JSON object. Blank optional context is omitted (value undefined);
 * the returned value is the original text so the API receives exactly what the user typed.
 */
export function parseContextObject(text: string, label: string, required: boolean): ContextParseResult {
  if (!text.trim()) {
    return required
      ? { ok: false, error: `${label} is required. Enter a JSON object, for example {}.` }
      : { ok: true, value: undefined, keys: [] }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : ''
    return { ok: false, error: `${label} is not valid JSON.${detail}` }
  }
  if (parsed === null) return { ok: false, error: `${label} must be a JSON object, not null.` }
  if (Array.isArray(parsed)) return { ok: false, error: `${label} must be a JSON object, not an array.` }
  if (typeof parsed !== 'object') {
    return { ok: false, error: `${label} must be a JSON object, not a ${typeof parsed}.` }
  }
  return { ok: true, value: text, keys: Object.keys(parsed) }
}

/** First-level keys of a context editor, or an empty list when it is not a valid JSON object. */
export function contextKeys(text: string): string[] {
  const result = parseContextObject(text, 'Context', false)
  return result.ok ? result.keys : []
}

export interface RenderInputs {
  template: string
  context: string
  table: string
  recordId: string
  resource: string
}

export type RenderRequest =
  | { mode: 'simple'; Template: string; Context: string }
  | { mode: 'record'; Template: string; RecordType: string; RecordId: string; AdditionalContext?: string }
  | { mode: 'web'; WebResourceName: string; RecordType: string; RecordId: string; AdditionalContext?: string }

export type RenderFieldErrors = Partial<Record<keyof RenderInputs, string>>

export type RenderValidationResult =
  | { ok: true; request: RenderRequest }
  | { ok: false; errors: RenderFieldErrors }

export function validateRenderInputs(mode: RenderMode, inputs: RenderInputs): RenderValidationResult {
  const errors: RenderFieldErrors = {}
  const contextLabel = mode === 'simple' ? 'Context' : 'Additional Context'
  const context = parseContextObject(inputs.context, contextLabel, mode === 'simple')
  if (!context.ok) errors.context = context.error

  if (mode !== 'web' && !inputs.template.trim()) errors.template = 'Template is required.'
  if (mode === 'web' && !inputs.resource.trim()) errors.resource = 'Select a web resource.'
  if (mode !== 'simple') {
    if (!inputs.table.trim()) errors.table = 'Table logical name is required.'
    if (!inputs.recordId.trim()) errors.recordId = 'Record GUID is required.'
    else if (!isValidGuid(inputs.recordId)) {
      errors.recordId = 'Record GUID must look like 00000000-0000-0000-0000-000000000000.'
    }
  }

  if (!context.ok || Object.keys(errors).length > 0) return { ok: false, errors }

  const recordType = inputs.table.trim()
  const recordId = inputs.recordId.trim()
  switch (mode) {
    case 'simple':
      return { ok: true, request: { mode, Template: inputs.template, Context: context.value! } }
    case 'record':
      return {
        ok: true,
        request: {
          mode,
          Template: inputs.template,
          RecordType: recordType,
          RecordId: recordId,
          ...(context.value === undefined ? {} : { AdditionalContext: context.value }),
        },
      }
    case 'web':
      return {
        ok: true,
        request: {
          mode,
          WebResourceName: inputs.resource.trim(),
          RecordType: recordType,
          RecordId: recordId,
          ...(context.value === undefined ? {} : { AdditionalContext: context.value }),
        },
      }
  }
}
