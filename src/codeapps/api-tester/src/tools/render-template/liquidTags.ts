export const templatesHelpUrl = 'https://github.com/creativityspark/spark-code/blob/main/templates.md'

export interface LiquidTag {
  label: string
  snippet: string
}

/** Documented Dataverse special tags (templates.md#special-tags). Server-side only. */
export const liquidTags: LiquidTag[] = [
  { label: '_envVar', snippet: '{% _envVar new_MyEnvironmentVariable %}' },
  { label: '_orgDetails FriendlyName', snippet: '{% _orgDetails FriendlyName %}' },
  { label: '_orgUrl', snippet: '{% _orgUrl %}' },
  { label: '_appUrl', snippet: '{% _appUrl my_canvas_app_name %}' },
  { label: '_appName', snippet: '{% _appName my_canvas_app_name %}' },
  {
    label: "_webResource (Base64; pair with base64_decode)",
    snippet: "{% _webResource 'csp_/templates/header.liquid' %}",
  },
  {
    label: 'fetchxml block',
    snippet: '{% fetchxml accounts %}\n<fetch><entity name="account"><attribute name="name" /></entity></fetch>\n{% endfetchxml %}',
  },
  {
    label: 'fetchxml results loop',
    snippet: '{% for account in accounts.results.entities %}{{ account.name }}{% endfor %}',
  },
]
