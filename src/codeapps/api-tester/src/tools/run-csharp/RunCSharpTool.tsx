import { useState } from 'react'
import { createRunCSharpLifecycle } from './runCSharpLifecycle'
import type { RunState } from './runCSharpLifecycle'

export function RunCSharpTool() {
  const [code, setCode] = useState('output = "hello";')
  const [run, setRun] = useState<RunState>({ status: 'ready', pending: false })
  const [lifecycle] = useState(() => createRunCSharpLifecycle(setRun))

  return (
    <div className="run-csharp-tool">
      <div className="run-csharp-toolbar">
        <button
          type="button"
          className="button run-csharp-run"
          disabled={run.pending || run.status === 'running'}
          onClick={() => { void lifecycle.execute(code) }}
        >
          {run.status === 'running' ? 'Running...' : 'Run'}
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
          <label htmlFor="run-csharp-code">Code</label>
          <textarea
            id="run-csharp-code"
            value={code}
            onChange={(event) => { setCode(event.target.value) }}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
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
    </div>
  )
}
