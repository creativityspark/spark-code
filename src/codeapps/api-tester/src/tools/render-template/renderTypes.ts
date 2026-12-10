export type RenderMode = 'simple' | 'record' | 'web'

export const renderModes: readonly { id: RenderMode; label: string; api: string }[] = [
  { id: 'simple', label: 'Simple', api: 'csp_Templates_RenderTemplate' },
  { id: 'record', label: 'Record', api: 'csp_Templates_RenderDataverseTemplate' },
  { id: 'web', label: 'Web resource', api: 'csp_Templates_RenderWebResourceTemplate' },
]

export function modeLabel(mode: RenderMode): string {
  return renderModes.find(({ id }) => id === mode)!.label
}

export function modeApi(mode: RenderMode): string {
  return renderModes.find(({ id }) => id === mode)!.api
}

export interface RenderOutput {
  results: string | null
  /** Rendered front matter values; null when the API returned none. Web resource mode only. */
  frontMatter: Record<string, unknown> | null
}
