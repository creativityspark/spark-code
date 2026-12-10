import { useMemo, useState } from 'react'
import { CopyButton } from './CopyButton'
import type { CompletedOutput, ModeRun, RenderSubmission } from './renderLifecycle.ts'
import type { RenderMode } from './renderTypes.ts'
import { modeApi, modeLabel } from './renderTypes.ts'
import { previewDocument, sanitizeHtml } from './sanitizeHtml.ts'

type View = 'text' | 'html' | 'json'

function describeSubmission({ request, draftDirty }: RenderSubmission): string {
  const parts = [modeLabel(request.mode)]
  if (request.mode === 'web') parts.push(`resource ${request.WebResourceName}`)
  if (request.mode !== 'simple') parts.push(`${request.RecordType} ${request.RecordId}`)
  if (request.mode === 'web') {
    parts.push(draftDirty ? 'published content (editor draft had unpublished edits)' : 'published content')
  }
  return parts.join(' · ')
}

function HtmlPreview({ html }: { html: string }) {
  const sanitized = useMemo(() => sanitizeHtml(html), [html])
  return (
    <>
      <p className="render-note">
        Inert preview: scripts, event handlers, forms, links and external resources are removed or blocked
        {sanitized.removed > 0 ? ` (${sanitized.removed} unsafe item${sanitized.removed === 1 ? '' : 's'} omitted)` : ''}.
      </p>
      <iframe title="Sanitized HTML preview" sandbox="" srcDoc={previewDocument(sanitized.html)} />
    </>
  )
}

function JsonView({ text }: { text: string }) {
  const parsed = useMemo(() => {
    try {
      return { ok: true as const, value: JSON.stringify(JSON.parse(text), null, 2) }
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : String(error) }
    }
  }, [text])
  if (parsed.ok) return <pre>{parsed.value}</pre>
  return (
    <>
      <p className="render-inline-error" role="alert">Results is not valid JSON: {parsed.message}</p>
      <pre>{text}</pre>
    </>
  )
}

function FrontMatter({ completed }: { completed: CompletedOutput }) {
  const frontMatter = completed.output.frontMatter
  return (
    <div className="render-frontmatter" role="region" aria-label="Rendered FrontMatter">
      <strong>Rendered FrontMatter</strong>
      <span className="preview-label">FrontMatter output · separate from Results</span>
      {frontMatter
        ? <pre>{JSON.stringify(frontMatter, null, 2)}</pre>
        : <p className="render-muted">No front matter returned.</p>}
    </div>
  )
}

export function ResultsPanel({ mode, run }: { mode: RenderMode; run: ModeRun }) {
  const [view, setView] = useState<View>('html')
  const completed: CompletedOutput | null = run.status === 'success'
    ? { requestId: run.requestId, submission: run.submission, output: run.output }
    : run.status === 'idle' ? null : run.previous
  const stale = run.status !== 'success' && completed !== null
  const results = completed?.output.results ?? null

  return (
    <div className="render-result" role="region" aria-label={`${modeLabel(mode)} results`}>
      <div className="render-panel-head">
        <span>Results</span>
        <span className="preview-label">{modeApi(mode)}</span>
      </div>
      <div className="render-out-toolbar">
        <div className="render-seg" role="group" aria-label="Results view">
          {(['html', 'text', 'json'] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => { setView(id) }}
            >
              {id === 'text' ? 'Text' : id.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="spacer" />
        <CopyButton text={results ?? ''} label="Results" />
      </div>
      {run.status === 'failure' && <p className="render-inline-error render-run-error" role="alert">{run.message}</p>}
      {stale && (
        <p className="render-stale">
          Stale: showing the earlier result of request #{completed.requestId} ({describeSubmission(completed.submission)}).
        </p>
      )}
      <div className={`render-output${stale ? ' stale' : ''}`}>
        {completed === null && <div className="render-empty">Run a template to see its result.</div>}
        {completed !== null && results === null && <div className="render-empty">No Results value was returned.</div>}
        {completed !== null && results !== null && view === 'text' && (
          results === '' ? <div className="render-empty">Results is an empty string.</div> : <pre>{results}</pre>
        )}
        {completed !== null && results !== null && view === 'html' && <HtmlPreview html={results} />}
        {completed !== null && results !== null && view === 'json' && <JsonView text={results} />}
      </div>
      {mode === 'web' && completed !== null && <FrontMatter completed={completed} />}
    </div>
  )
}
