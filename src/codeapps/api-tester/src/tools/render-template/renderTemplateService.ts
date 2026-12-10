import { Csp_Templates_RenderTemplateService } from '../../generated/services/Csp_Templates_RenderTemplateService.ts'
import { Csp_Templates_RenderDataverseTemplateService } from '../../generated/services/Csp_Templates_RenderDataverseTemplateService.ts'
import { Csp_Templates_RenderWebResourceTemplateService } from '../../generated/services/Csp_Templates_RenderWebResourceTemplateService.ts'
import type { RenderOutput } from './renderTypes.ts'
import type { RenderRequest } from './renderValidation.ts'
import { responseObject, unwrapResult } from './serviceErrors.ts'

function nullableResults(data: Record<string, unknown>, api: string): string | null {
  const value = data.Results
  // Dataverse can omit null response properties on the wire.
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new Error(`${api} returned an invalid Results response property.`)
  return value
}

/** FrontMatter is an Entity response property; strip OData annotations and keep the rendered values. */
function frontMatter(data: Record<string, unknown>, api: string): Record<string, unknown> | null {
  const value = data.FrontMatter
  if (value === undefined || value === null) return null
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${api} returned an invalid FrontMatter response property.`)
  }
  const entries = Object.entries(value).filter(([key]) => !key.startsWith('@') && !key.includes('@odata.'))
  return entries.length > 0 ? Object.fromEntries(entries) : null
}

export async function renderTemplate(request: RenderRequest): Promise<RenderOutput> {
  switch (request.mode) {
    case 'simple': {
      const api = 'csp_Templates_RenderTemplate'
      const result = await Csp_Templates_RenderTemplateService.csp_Templates_RenderTemplate(
        request.Template,
        request.Context,
      )
      const data = responseObject(unwrapResult(result, api), api)
      return { results: nullableResults(data, api), frontMatter: null }
    }
    case 'record': {
      const api = 'csp_Templates_RenderDataverseTemplate'
      const result = await Csp_Templates_RenderDataverseTemplateService.csp_Templates_RenderDataverseTemplate(
        request.Template,
        request.AdditionalContext,
        request.RecordId,
        request.RecordType,
      )
      const data = responseObject(unwrapResult(result, api), api)
      return { results: nullableResults(data, api), frontMatter: null }
    }
    case 'web': {
      const api = 'csp_Templates_RenderWebResourceTemplate'
      const result = await Csp_Templates_RenderWebResourceTemplateService.csp_Templates_RenderWebResourceTemplate(
        request.WebResourceName,
        request.RecordId,
        request.RecordType,
        request.AdditionalContext,
      )
      const data = responseObject(unwrapResult(result, api), api)
      return { results: nullableResults(data, api), frontMatter: frontMatter(data, api) }
    }
  }
}
