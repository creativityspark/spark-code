import { useCallback, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ModeWorkspace } from './ModeWorkspace'
import type { InputTab, WebWorkspaceProps } from './ModeWorkspace'
import { createRenderLifecycle } from './renderLifecycle.ts'
import type { RenderRunState } from './renderLifecycle.ts'
import { renderTemplate } from './renderTemplateService.ts'
import type { RenderMode } from './renderTypes.ts'
import { modeApi, modeLabel, renderModes } from './renderTypes.ts'
import type { RenderFieldErrors, RenderInputs } from './renderValidation.ts'
import { validateRenderInputs } from './renderValidation.ts'
import { renderSamples } from './samples.ts'
import type { RenderSample } from './samples.ts'
import { publishSaved, saveAndPublish } from './savePublish.ts'
import type { PublishPhase } from './savePublish.ts'
import { describeServiceError } from './serviceErrors.ts'
import { templatesHelpUrl } from './liquidTags.ts'
import { useConfirm } from './useConfirm'
import { useTables } from './useMetadata.ts'
import { loadWebResource, publishWebResource, saveWebResource } from './webResourceService.ts'
import type { ResourceRevision, WebResourceSummary } from './webResourceService.ts'

const emptyInputs: RenderInputs = { template: '', context: '', table: '', recordId: '', resource: '' }

interface WebResourceState {
  loaded: { id: string; name: string } | null
  /** Content last loaded from or published to Dataverse; the draft is dirty when it differs. */
  baseline: string
  revision: ResourceRevision
  revisionUnknown: boolean
  loading: boolean
  loadError: string | null
  publish: PublishPhase
}

interface Banner { text: string; error: boolean }

const initialWeb: WebResourceState = {
  loaded: null,
  baseline: '',
  revision: { versionNumber: null, modifiedOn: null },
  revisionUnknown: false,
  loading: false,
  loadError: null,
  publish: { phase: 'idle' },
}

function sampleDiffers(draft: RenderInputs, sample: RenderSample): boolean {
  const pairs: [string, string][] = [
    [draft.template, sample.template],
    [draft.context, sample.context],
    [draft.table, sample.table ?? draft.table],
    [draft.recordId, sample.recordId ?? draft.recordId],
  ]
  return pairs.some(([current, next]) => current.trim() !== '' && current !== next)
}

export function RenderTemplateTool() {
  const [mode, setMode] = useState<RenderMode>('simple')
  const [drafts, setDrafts] = useState<Record<RenderMode, RenderInputs>>({
    simple: { ...emptyInputs, context: '{}' },
    record: emptyInputs,
    web: emptyInputs,
  })
  const [errors, setErrors] = useState<Record<RenderMode, RenderFieldErrors>>({ simple: {}, record: {}, web: {} })
  const [inputTabs, setInputTabs] = useState<Record<RenderMode, InputTab>>({ simple: 'primary', record: 'primary', web: 'primary' })
  const [runState, setRunState] = useState<RenderRunState | null>(null)
  const [lifecycle] = useState(() => createRenderLifecycle(setRunState, (error) => describeServiceError('Render', error)))
  const [web, setWeb] = useState<WebResourceState>(initialWeb)
  const [banner, setBanner] = useState<Banner | null>(null)
  const [metadataWanted, setMetadataWanted] = useState(false)
  const { tables, retry: retryTables } = useTables(metadataWanted)
  const { confirm, dialog } = useConfirm()
  const rootRef = useRef<HTMLDivElement>(null)
  const resourceSearchRef = useRef<HTMLInputElement>(null)
  const loadRequest = useRef(0)

  const state = runState ?? lifecycle.getState()
  const activeRun = state.runs[mode]
  const busyPublishing = web.publish.phase === 'saving' || web.publish.phase === 'publishing'
  const webDirty = web.loaded !== null && drafts.web.template !== web.baseline

  const updateDraft = useCallback((target: RenderMode, patch: Partial<RenderInputs>) => {
    setDrafts((current) => ({ ...current, [target]: { ...current[target], ...patch } }))
    setErrors((current) => {
      const next = { ...current[target] }
      for (const key of Object.keys(patch) as (keyof RenderInputs)[]) delete next[key]
      return { ...current, [target]: next }
    })
  }, [])

  const selectMode = (next: RenderMode) => {
    setMode(next)
    setBanner(null)
    if (next !== 'simple') setMetadataWanted(true)
  }

  const onModeKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const index = renderModes.findIndex(({ id }) => id === mode)
    const step = event.key === 'ArrowRight' ? 1 : -1
    const next = renderModes[(index + step + renderModes.length) % renderModes.length].id
    selectMode(next)
    document.getElementById(`render-mode-${next}`)?.focus()
  }

  const focusFirstInvalid = () => {
    requestAnimationFrame(() => {
      rootRef.current
        ?.querySelector<HTMLElement>(`[data-render-mode-panel="${mode}"] [aria-invalid="true"]`)
        ?.focus()
    })
  }

  const run = async () => {
    if (state.pending) {
      setBanner({ text: 'A RenderTemplate request is already running. Wait for it to finish.', error: false })
      return
    }
    const validation = validateRenderInputs(mode, drafts[mode])
    if (!validation.ok) {
      setErrors((current) => ({ ...current, [mode]: validation.errors }))
      if (mode !== 'simple') {
        const primaryInvalid = validation.errors.table || validation.errors.recordId || validation.errors.resource
        setInputTabs((current) => ({ ...current, [mode]: primaryInvalid ? 'primary' : 'additional' }))
      }
      setBanner({ text: 'Fix the highlighted inputs before running. Nothing was sent.', error: true })
      focusFirstInvalid()
      return
    }
    const draftDirty = mode === 'web' && webDirty
    if (draftDirty) {
      const proceed = await confirm({
        title: 'Run published content?',
        message: (
          <p>
            The editor has unpublished changes. Run renders the <strong>published</strong> content of{' '}
            <code>{web.loaded?.name}</code>, not your draft. Use Save and publish first to render the draft.
          </p>
        ),
        confirmLabel: 'Run published content',
      })
      if (!proceed) return
    }
    setBanner(draftDirty
      ? { text: 'Results use the published web resource, not the unpublished draft in the editor.', error: false }
      : null)
    const request = validation.request
    const started = await lifecycle.execute({ request, draftDirty }, () => renderTemplate(request))
    if (!started) setBanner({ text: 'A RenderTemplate request is already running. Wait for it to finish.', error: false })
  }

  const applySample = async (index: number) => {
    const sample = renderSamples[mode][index]
    if (!sample) return
    if (mode === 'web' && !web.loaded) {
      setBanner({ text: 'Select and load a web resource before applying a Web resource sample.', error: true })
      setInputTabs((current) => ({ ...current, web: 'primary' }))
      requestAnimationFrame(() => { resourceSearchRef.current?.focus() })
      return
    }
    if (sampleDiffers(drafts[mode], sample)) {
      const proceed = await confirm({
        title: 'Replace current inputs?',
        message: (
          <p>
            Applying “{sample.label}” replaces the template{mode === 'simple' ? ' and Context' : ', table, Record GUID and Additional Context'}.
            {mode === 'web' && ' It only changes the local draft; nothing is saved or published.'}
          </p>
        ),
        confirmLabel: 'Replace inputs',
      })
      if (!proceed) return
    }
    updateDraft(mode, {
      template: sample.template,
      context: sample.context,
      ...(mode === 'simple' ? {} : { table: sample.table ?? '', recordId: sample.recordId ?? '' }),
    })
    setBanner(mode === 'simple' ? null : {
      text: 'Sample applied. Its example GUID is a placeholder: replace it with a record from your environment.',
      error: false,
    })
  }

  const chooseResource = async (resource: WebResourceSummary) => {
    if (busyPublishing || web.loading) return
    if (webDirty) {
      const proceed = await confirm({
        title: 'Replace unpublished draft?',
        message: (
          <p>
            Loading <code>{resource.name}</code> replaces your unpublished edits to <code>{web.loaded?.name}</code>.
          </p>
        ),
        confirmLabel: 'Discard draft and load',
      })
      if (!proceed) return
    }
    const requestId = ++loadRequest.current
    setWeb((current) => ({ ...current, loading: true, loadError: null }))
    try {
      const loaded = await loadWebResource(resource.id)
      if (requestId !== loadRequest.current) return
      updateDraft('web', { template: loaded.content, resource: loaded.name })
      setWeb({
        ...initialWeb,
        loaded: { id: loaded.id, name: loaded.name },
        baseline: loaded.content,
        revision: { versionNumber: loaded.versionNumber, modifiedOn: loaded.modifiedOn },
      })
    } catch (error) {
      console.error('Web resource load failed.', error)
      if (requestId !== loadRequest.current) return
      setWeb((current) => ({
        ...current,
        loading: false,
        loadError: `${describeServiceError(`Loading ${resource.name}`, error)} The current draft was kept.`,
      }))
    }
  }

  const savePublish = async () => {
    const resource = web.loaded
    if (!resource || busyPublishing || web.loading) return
    // The modal confirmation blocks editing, so this is the content the user confirmed.
    const snapshot = drafts.web.template
    const proceed = await confirm({
      title: 'Save and publish web resource?',
      message: (
        <p>
          This saves the editor content to <code>{resource.name}</code> and publishes it. Publishing affects every
          user and process that uses this web resource.
        </p>
      ),
      confirmLabel: 'Save and publish',
    })
    if (!proceed) return
    const outcome = await saveAndPublish(
      resource,
      web.revision,
      snapshot,
      { save: saveWebResource, publish: publishWebResource },
      (phase) => { setWeb((current) => ({ ...current, publish: phase })) },
    )
    setWeb((current) => ({
      ...current,
      revision: outcome.revision,
      revisionUnknown: outcome.revisionUnknown,
      baseline: outcome.final.phase === 'published' ? snapshot : current.baseline,
    }))
  }

  const retryPublish = async () => {
    if (!web.loaded || web.publish.phase !== 'publish-failed') return
    const savedContent = web.publish.savedContent
    const final = await publishSaved(
      web.loaded.name,
      savedContent,
      publishWebResource,
      (phase) => { setWeb((current) => ({ ...current, publish: phase })) },
    )
    if (final.phase === 'published') setWeb((current) => ({ ...current, baseline: savedContent }))
  }

  const draftLabel = !web.loaded ? ''
    : web.publish.phase === 'saving' ? 'Saving…'
      : web.publish.phase === 'publishing' ? 'Publishing…'
        : web.publish.phase === 'publish-failed' ? 'Saved, not confirmed published'
          : webDirty ? 'Dirty draft' : 'Draft loaded'

  const webStatus: WebWorkspaceProps['status'] = web.loadError ? { kind: 'error', text: web.loadError }
    : web.publish.phase === 'save-failed' ? { kind: 'error', text: `${web.publish.message} The draft was kept.` }
      : web.publish.phase === 'publish-failed' ? { kind: 'error', text: web.publish.message }
        : web.publish.phase === 'saving' ? { kind: 'info', text: `Saving ${web.loaded?.name}…` }
          : web.publish.phase === 'publishing' ? { kind: 'info', text: `Saved. Publishing ${web.loaded?.name}…` }
            : web.publish.phase === 'published' ? {
              kind: 'info',
              text: `Saved and published ${web.loaded?.name}.${webDirty ? ' Edits made since then remain unpublished.' : ''}${web.revisionUnknown ? ' The new version could not be read; reload before saving again.' : ''}`,
            }
              : null

  const runningLabel = activeRun.status === 'running' ? '● Running'
    : activeRun.status === 'success' ? '● Success'
      : activeRun.status === 'failure' ? '● Failed' : '● Idle'
  const resultChars = activeRun.status === 'success' ? (activeRun.output.results ?? '').length : null

  return (
    <div
      className="render-tool"
      ref={rootRef}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter'
          && !(event.target as Element).closest('dialog')) {
          event.preventDefault()
          void run()
        }
      }}
    >
      <div className="render-toolbar" role="toolbar" aria-label="RenderTemplate actions">
        <div className="render-modes" role="tablist" aria-label="RenderTemplate mode" onKeyDown={onModeKey}>
          {renderModes.map(({ id, label }) => (
            <button
              key={id}
              id={`render-mode-${id}`}
              type="button"
              role="tab"
              aria-selected={mode === id}
              aria-controls={`render-mode-panel-${id}`}
              tabIndex={mode === id ? 0 : -1}
              onClick={() => { selectMode(id) }}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          aria-label={`${modeLabel(mode)} samples`}
          value=""
          onChange={(event) => { if (event.target.value !== '') void applySample(Number(event.target.value)) }}
        >
          <option value="">— Choose a {modeLabel(mode)} sample —</option>
          {renderSamples[mode].map((sample, index) => <option key={sample.label} value={index}>{sample.label}</option>)}
        </select>
        <button
          type="button"
          className="button"
          title="Open the template guide in a new tab"
          onClick={() => { window.open(templatesHelpUrl, '_blank', 'noopener,noreferrer') }}
        >
          Help
        </button>
        <div className="spacer" />
        {mode === 'web' && (
          <button
            type="button"
            className="button"
            disabled={!web.loaded || busyPublishing || web.loading || (!webDirty && web.publish.phase !== 'save-failed')}
            title={web.loaded ? `Save and publish ${web.loaded.name}` : 'Load a web resource first'}
            onClick={() => { void savePublish() }}
          >
            {busyPublishing ? 'Saving and publishing…' : 'Save and publish'}
          </button>
        )}
        <button
          type="button"
          className="button primary"
          disabled={state.pending}
          title="Render template (Ctrl+Enter)"
          onClick={() => { void run() }}
        >
          {state.pending ? 'Running…' : '▶ Run'}
        </button>
      </div>
      {banner && (
        <div className={`render-warning${banner.error ? ' error' : ''}`} role={banner.error ? 'alert' : 'status'}>
          {banner.text}
        </div>
      )}
      {renderModes.map(({ id }) => (
        <section
          key={id}
          id={`render-mode-panel-${id}`}
          role="tabpanel"
          aria-labelledby={`render-mode-${id}`}
          hidden={id !== mode}
          className="render-mode-panel"
          data-render-mode-panel={id}
        >
          <ModeWorkspace
            mode={id}
            active={id === mode}
            draft={drafts[id]}
            onDraft={(patch) => { updateDraft(id, patch) }}
            errors={errors[id]}
            tables={tables}
            onRetryTables={retryTables}
            run={state.runs[id]}
            inputTab={inputTabs[id]}
            onInputTab={(tab) => { setInputTabs((current) => ({ ...current, [id]: tab })) }}
            web={id === 'web' ? {
              selectedName: web.loaded?.name ?? '',
              loading: web.loading,
              busy: busyPublishing,
              draftLabel,
              status: webStatus,
              onChoose: (resource) => { void chooseResource(resource) },
              onRetryPublish: web.publish.phase === 'publish-failed' ? () => { void retryPublish() } : null,
              searchInputRef: resourceSearchRef,
            } : undefined}
          />
        </section>
      ))}
      <footer className="render-footer" aria-live="polite">
        <span>{runningLabel}{state.pending && activeRun.status !== 'running' ? ' (another mode is running)' : ''}</span>
        <span className="sep">|</span>
        <span>Mode: {modeLabel(mode)}</span>
        <span className="sep">|</span>
        <span>Duration: {'durationMs' in activeRun ? `${Math.round(activeRun.durationMs)} ms` : '–'}</span>
        <span className="sep">|</span>
        <span>Result: {resultChars === null ? '–' : `${resultChars} chars`}</span>
        <div className="spacer" />
        <span>Custom API: {modeApi(mode)}</span>
      </footer>
      {dialog}
    </div>
  )
}
