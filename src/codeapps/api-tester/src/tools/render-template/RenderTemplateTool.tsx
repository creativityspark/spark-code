import { useState } from 'react'

const modes = [
  { id: 'simple', label: 'Simple', context: 'Context' },
  { id: 'record', label: 'Record', context: 'Additional Context' },
  { id: 'web-resource', label: 'Web resource', context: 'Additional Context' },
] as const

type Mode = typeof modes[number]['id']

function Draft({ id, context }: { id: Mode; context: string }) {
  const [template, setTemplate] = useState('')
  const [contextText, setContextText] = useState(id === 'simple' ? '{}' : '')

  return (
    <div className="render-template-workspace">
      <div className="render-template-inputs">
        <div className="render-template-field">
          <label htmlFor={`${id}-context`}>{context}</label>
          <textarea
            id={`${id}-context`}
            value={contextText}
            onChange={(event) => { setContextText(event.target.value) }}
            spellCheck={false}
          />
        </div>
        <div className="render-template-field">
          <label htmlFor={`${id}-template`}>Template</label>
          <textarea
            id={`${id}-template`}
            value={template}
            onChange={(event) => { setTemplate(event.target.value) }}
            spellCheck={false}
          />
        </div>
      </div>
      <div className="render-template-field">
        <label htmlFor={`${id}-result`}>Result</label>
        <textarea id={`${id}-result`} value="" readOnly />
      </div>
    </div>
  )
}

export function RenderTemplateTool() {
  const [mode, setMode] = useState<Mode>('simple')

  return (
    <div className="render-template-tool">
      <div className="render-template-toolbar">
        <label htmlFor="render-template-mode">Mode</label>
        <select
          id="render-template-mode"
          value={mode}
          onChange={(event) => { setMode(event.target.value as Mode) }}
        >
          {modes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <button type="button" className="button" disabled>Run</button>
        <p role="status">Idle. Execution is not yet available.</p>
      </div>
      {modes.map(({ id, context }) => (
        <section key={id} hidden={id !== mode} className="render-template-mode">
          <Draft id={id} context={context} />
        </section>
      ))}
    </div>
  )
}
