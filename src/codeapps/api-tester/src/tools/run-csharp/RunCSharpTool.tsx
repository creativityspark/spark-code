import { useEffect, useRef, useState } from 'react'
import { createRunCSharpLifecycle } from './runCSharpLifecycle'
import type { RunState } from './runCSharpLifecycle'
import { buildRunCSharpRequest, defaultOptions, normalizeOptions, optionCount } from './runCSharpOptions'
import type { RunCSharpOptions } from './runCSharpOptions'

type EditorTab = 'Code' | 'InputParameters' | 'Types'
const tabs: EditorTab[] = ['Code', 'InputParameters', 'Types']

function OptionsDialog({ options, types, onSave, onCancel }: {
  options: RunCSharpOptions
  types: string
  onSave: (options: RunCSharpOptions) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(options)
  const [assembly, setAssembly] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const suggestions = [...new Set(['string', 'int', 'decimal', 'bool', 'DateTime',
    ...Array.from(types.matchAll(/\b(?:class|struct|enum)\s+([A-Za-z_]\w*)/g), match => match[1])])]
  const addAssemblies = (value: string) => {
    setDraft(current => normalizeOptions({
      ...current, referencedAssemblies: [...current.referencedAssemblies, ...value.split(',')],
    }))
    setAssembly('')
  }
  const summary = normalizeOptions({ ...draft, referencedAssemblies: [...draft.referencedAssemblies, ...assembly.split(',')] })
  const request = buildRunCSharpRequest('', '', '', summary)

  useEffect(() => { dialog.current?.showModal() }, [])

  return (
    <dialog ref={dialog} className="run-csharp-dialog" aria-labelledby="run-csharp-options-title"
      onCancel={(event) => { event.preventDefault(); onCancel() }}>
      <form onSubmit={(event) => { event.preventDefault(); onSave(summary) }}>
        <h2 id="run-csharp-options-title">RunCSharp options</h2>
        <label htmlFor="run-csharp-input-type">InputTypeName</label>
        <input id="run-csharp-input-type" list="run-csharp-type-suggestions" placeholder="string"
          value={draft.inputTypeName} onChange={(event) => { setDraft({ ...draft, inputTypeName: event.target.value }) }} />
        <label htmlFor="run-csharp-output-type">OutputTypeName</label>
        <input id="run-csharp-output-type" list="run-csharp-type-suggestions" placeholder="string"
          value={draft.outputTypeName} onChange={(event) => { setDraft({ ...draft, outputTypeName: event.target.value }) }} />
        <datalist id="run-csharp-type-suggestions">{suggestions.map(value => <option key={value} value={value} />)}</datalist>
        <label htmlFor="run-csharp-assembly">ReferencedAssemblies</label>
        <div className="run-csharp-tags">
          {draft.referencedAssemblies.map(value => (
            <button type="button" className="button" key={value}
              aria-label={`Remove ${value}`}
              onClick={() => { setDraft({ ...draft, referencedAssemblies: draft.referencedAssemblies.filter(item => item !== value) }) }}>
              {value} ×
            </button>
          ))}
          <input id="run-csharp-assembly" value={assembly} placeholder="Add an assembly"
            onChange={(event) => {
              const value = event.target.value
              if (value.includes(',')) addAssemblies(value)
              else setAssembly(value)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault()
                addAssemblies(assembly)
              } else if (event.key === 'Backspace' && !assembly) {
                setDraft({ ...draft, referencedAssemblies: draft.referencedAssemblies.slice(0, -1) })
              }
            }} />
        </div>
        <label htmlFor="run-csharp-usings">UsingStatements</label>
        <textarea id="run-csharp-usings" rows={4} value={draft.usingStatements}
          onChange={(event) => { setDraft({ ...draft, usingStatements: event.target.value }) }} />
        <p>Request options</p>
        <pre>{JSON.stringify({
          InputTypeName: request.InputTypeName, OutputTypeName: request.OutputTypeName,
          ...(request.ReferencedAssemblies && { ReferencedAssemblies: request.ReferencedAssemblies }),
          ...(request.UsingStatements && { UsingStatements: request.UsingStatements }),
        }, null, 2)}</pre>
        <div className="run-csharp-dialog-actions">
          <button type="button" className="button" onClick={() => { setDraft(defaultOptions); setAssembly('') }}>Reset to defaults</button>
          <button type="button" className="button" onClick={onCancel}>Cancel</button>
          <button type="submit" className="button">Save</button>
        </div>
      </form>
    </dialog>
  )
}

export function RunCSharpTool() {
  const [code, setCode] = useState('output = "hello";')
  const [input, setInput] = useState('')
  const [types, setTypes] = useState('')
  const [activeTab, setActiveTab] = useState<EditorTab>('Code')
  const [options, setOptions] = useState<RunCSharpOptions>(defaultOptions)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [run, setRun] = useState<RunState>({ status: 'ready', pending: false })
  const [lifecycle] = useState(() => createRunCSharpLifecycle(state => {
    setRun(state)
    if (state.status === 'failure' && state.section === 'InputParameters') setActiveTab('InputParameters')
  }))
  const count = optionCount(options)
  const editors = [
    { name: 'Code' as const, value: code, setValue: setCode },
    { name: 'InputParameters' as const, value: input, setValue: setInput },
    { name: 'Types' as const, value: types, setValue: setTypes },
  ]

  return (
    <div className="run-csharp-tool">
      <div className="run-csharp-toolbar">
        <button
          type="button"
          className="button run-csharp-run"
          disabled={run.pending || run.status === 'running'}
          onClick={() => { void lifecycle.execute(buildRunCSharpRequest(code, input, types, options)) }}
        >
          {run.status === 'running' ? 'Running...' : 'Run'}
        </button>
        <button type="button" className="button" onClick={() => { setOptionsOpen(true) }}>
          Options {count > 0 && <span className="run-csharp-badge" aria-label={`${count} non-default options`}>{count}</span>}
        </button>
        <p role="status" aria-atomic="true">
          {run.status === 'ready' && 'Ready. Edit Code, then select Run. No code runs automatically.'}
          {run.status === 'running' && 'Running Code through the Power Apps connection...'}
          {run.status === 'success' && (run.output === null
            ? 'Succeeded. No output was returned.'
            : run.output === '' ? 'Succeeded. Output is an empty string.' : 'Succeeded.')}
          {run.status === 'failure' && 'Failed.'}
          {'durationMs' in run && run.durationMs !== undefined
            && ` Duration: ${Math.round(run.durationMs)} ms. Output: ${run.outputBytes} bytes.`}
          {run.status === 'failure' && run.pending
            && ' The request is still in flight; Run will be available when it finishes.'}
        </p>
      </div>
      <div className="run-csharp-workspace">
        <div className="run-csharp-field">
          <div className="run-csharp-tabs" role="tablist" aria-label="RunCSharp editors">
            {tabs.map((tab, index) => (
              <button key={tab} type="button" role="tab" id={`run-csharp-tab-${tab}`}
                aria-selected={activeTab === tab} aria-controls={`run-csharp-panel-${tab}`}
                tabIndex={activeTab === tab ? 0 : -1}
                onClick={() => { setActiveTab(tab) }}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                  event.preventDefault()
                  const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
                  setActiveTab(next)
                  document.getElementById(`run-csharp-tab-${next}`)?.focus()
                }}>{tab}</button>
            ))}
          </div>
          {editors.map(({ name, value, setValue }) => (
            <div key={name} className="run-csharp-editor" role="tabpanel" id={`run-csharp-panel-${name}`}
              aria-labelledby={`run-csharp-tab-${name}`} hidden={activeTab !== name}>
              <textarea aria-label={name} value={value} onChange={(event) => { setValue(event.target.value) }}
                spellCheck={false} autoCapitalize="off" autoCorrect="off" />
            </div>
          ))}
        </div>
        <div className="run-csharp-field">
          <label htmlFor="run-csharp-output">String output</label>
          <textarea
            id="run-csharp-output"
            value={run.status === 'success' ? run.output ?? '' : ''}
            readOnly
            spellCheck={false}
          />
        </div>
      </div>
      {run.status === 'failure' && <p className="run-csharp-error" role="alert">{run.message}</p>}
      {optionsOpen && <OptionsDialog options={options} types={types}
        onCancel={() => { setOptionsOpen(false) }}
        onSave={(value) => { setOptions(value); setOptionsOpen(false) }} />}
    </div>
  )
}
