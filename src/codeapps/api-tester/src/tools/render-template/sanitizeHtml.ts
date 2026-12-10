const removedElements = 'script,style,link,meta,base,iframe,frame,frameset,object,embed,form,input,button,select,textarea,applet,audio,video,source,track,portal,noscript'
const blockedAttributes = new Set(['href', 'src', 'srcset', 'poster', 'formaction', 'action', 'srcdoc', 'background', 'ping', 'xlink:href', 'data'])

/**
 * Removes active and network-capable content. The result is still only ever rendered inside an
 * iframe without script or same-origin privileges and with a deny-all content security policy.
 */
export function sanitizeHtml(html: string): { html: string; removed: number } {
  const template = document.createElement('template')
  template.innerHTML = html
  let removed = 0
  template.content.querySelectorAll(removedElements).forEach((element) => {
    element.remove()
    removed++
  })
  template.content.querySelectorAll('*').forEach((element) => {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase()
      if (name.startsWith('on') || blockedAttributes.has(name)) {
        element.removeAttribute(attribute.name)
        removed++
      }
    }
  })
  return { html: template.innerHTML, removed }
}

export function previewDocument(html: string): string {
  return '<!doctype html><html><head><meta charset="utf-8">'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'
    + '<style>body{margin:12px;font:13px/1.5 "Segoe UI",system-ui,sans-serif;background:#fff;color:#1f2328}</style>'
    + `</head><body>${html}</body></html>`
}
