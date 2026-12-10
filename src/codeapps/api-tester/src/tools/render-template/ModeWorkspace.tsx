import { useCallback, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { CopyButton } from './CopyButton'
import { EditorMenu } from './EditorMenu'
import type { MenuItem } from './EditorMenu'
import { insertIntoEditor } from './editorInsert.ts'
import { liquidTags } from './liquidTags.ts'
import type { RecordMatch } from './recordLookupService.ts'
import { lookupPageSize, searchRecords } from './recordLookupService.ts'
import type { ModeRun } from './renderLifecycle.ts'
import type { RenderMode } from './renderTypes.ts'
import type { RenderFieldErrors, RenderInputs } from './renderValidation.ts'
import { contextKeys, isValidGuid } from './renderValidation.ts'
import { ResultsPanel } from './ResultsPanel'
import { SearchCombobox } from './SearchCombobox'
import type { TablesState } from './useMetadata.ts'
import { useTableFields } from './useMetadata.ts'
import { WebResourcePicker } from './WebResourcePicker'
import type { WebResourceSummary } from './webResourceService.ts'

export type InputTab = 'primary' | 'additional'

export interface WebWorkspaceProps {
  selectedName: string
  loading: boolean
  busy: boolean
  draftLabel: string
  status: { kind: 'info' | 'error'; text: string } | null
  onChoose: (resource: WebResourceSummary) => void
  onRetryPublish: (() => void) | null
  searchInputRef: RefObject<HTMLInputElement | null>
}

function ErrorText({ id, message }: { id: string; message?: string }) {
  return <div id={id} className="context-error" aria-live="polite">{message}</div>
}

export function ModeWorkspace({
  mode, active, draft, onDraft, errors, tables, onRetryTables, run, inputTab, onInputTab, web,
}: {
  mode: RenderMode
  active: boolean
  draft: RenderInputs
  onDraft: (patch: Partial<RenderInputs>) => void
  errors: RenderFieldErrors
  tables: TablesState
  onRetryTables: () => void
  run: ModeRun
  inputTab: InputTab
  onInputTab: (tab: InputTab) => void
  web?: WebWorkspaceProps
}) {
  const id = (name: string) => `render-${mode}-${name}`
  const editorRef = useRef<HTMLTextAreaElement | null>(null)
  const [picked, setPicked] = useState<RecordMatch | null>(null)
  const isSimple = mode === 'simple'
  const contextLabel = isSimple ? 'Context' : 'Additional Context'

  const tableName = draft.table.trim().toLowerCase()
  const tableInfo = tables.status === 'ready'
    ? tables.tables.find((table) => table.logicalName === tableName) ?? null
    : null
  const searchTableRecords = useCallback(
    (term: string) => (tableInfo ? searchRecords(tableInfo, term) : Promise.resolve([])),
    [tableInfo],
  )
  const tableUnknown = tables.status === 'ready' && tableName !== '' && tableInfo === null
  // Without the table list, still try field metadata for a manually entered table.
  const { fields, retry: retryFields } = useTableFields(
    draft.table,
    !isSimple && active && (tableInfo !== null || (tables.status === 'error' && tableName !== '')),
  )

  const insert = (snippet: string) => {
    if (editorRef.current) insertIntoEditor(editorRef.current, snippet)
  }
  const fieldItems: MenuItem[] = [
    ...(fields.status === 'ready'
      ? fields.fields.map((field) => ({
        key: `field-${field.logicalName}`,
        label: `${field.displayName} (${field.logicalName})`,
        onSelect: () => { insert(`{{ ${field.logicalName} }}`) },
      }))
      : []),
    ...contextKeys(draft.context).map((key) => ({
      key: `context-${key}`,
      label: `${contextLabel}: ${key}`,
      onSelect: () => { insert(`{{ ${key} }}`) },
    })),
  ]
  const fieldNote = isSimple
    ? (fieldItems.length === 0 ? 'Add top-level keys to the Context JSON object to insert them.' : null)
    : fields.status === 'none'
      ? (tableUnknown ? 'Table not found in environment metadata.' : 'Select a table to list its fields.')
      : fields.status === 'loading'
        ? 'Loading field metadata…'
        : fields.status === 'error'
          ? <>Field metadata unavailable. {fields.message} <button type="button" className="link-button" onClick={retryFields}>Retry</button></>
          : fields.status === 'ready' && fields.fields.length === 0 ? 'Metadata returned no fields for this table.' : null
  const tagItems: MenuItem[] = isSimple ? [] : liquidTags.map((tag) => ({
    key: tag.label,
    label: tag.label,
    onSelect: () => { insert(tag.snippet) },
  }))

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const next = inputTab === 'primary' ? 'additional' : 'primary'
    onInputTab(next)
    document.getElementById(id(`tab-${next}`))?.focus()
  }

  const contextEditor = (
    <div className="field full">
      <div className="render-context-head">
        <label htmlFor={id('context')}>
          {contextLabel} <span className="preview-label">JSON object · {isSimple ? 'required' : 'optional'}</span>
        </label>
        <CopyButton text={draft.context} label={contextLabel} />
      </div>
      <textarea
        id={id('context')}
        value={draft.context}
        spellCheck={false}
        aria-invalid={errors.context ? true : undefined}
        aria-describedby={id('context-error')}
        onChange={(event) => { onDraft({ context: event.target.value }) }}
      />
      <ErrorText id={id('context-error')} message={errors.context} />
    </div>
  )

  return (
    <div className="render-layout">
      <div className="render-left">
        <div className="render-fields">
          {isSimple ? contextEditor : (
            <div className="field full">
              <div className="render-input-tabs" role="tablist" aria-label={`${mode === 'web' ? 'Web resource' : 'Record'} inputs`} onKeyDown={onTabKey}>
                {(['primary', 'additional'] as const).map((tab) => {
                  const invalid = tab === 'primary'
                    ? Boolean(errors.table || errors.recordId || errors.resource)
                    : Boolean(errors.context)
                  return (
                    <button
                      key={tab}
                      id={id(`tab-${tab}`)}
                      type="button"
                      role="tab"
                      aria-selected={inputTab === tab}
                      aria-controls={id(`pane-${tab}`)}
                      tabIndex={inputTab === tab ? 0 : -1}
                      onClick={() => { onInputTab(tab) }}
                    >
                      {tab === 'primary' ? 'Primary inputs' : 'Additional Context'}
                      {invalid && <span className="render-tab-error" aria-label="has errors"> !</span>}
                    </button>
                  )
                })}
              </div>
              <div id={id('pane-primary')} role="tabpanel" aria-labelledby={id('tab-primary')} hidden={inputTab !== 'primary'} className="render-input-pane">
                {web && (
                  <>
                    <WebResourcePicker
                      selectedName={web.selectedName}
                      loading={web.loading}
                      disabled={web.busy}
                      onChoose={web.onChoose}
                      inputRef={web.searchInputRef}
                      invalid={Boolean(errors.resource)}
                      describedBy={id('resource-error')}
                    />
                    <ErrorText id={id('resource-error')} message={errors.resource} />
                  </>
                )}
                <div className="render-row2">
                  <div className="field">
                    <label htmlFor={id('table')}>Table logical name</label>
                    <input
                      id={id('table')}
                      list={tables.status === 'ready' ? id('tables') : undefined}
                      value={draft.table}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={tables.status === 'loading' ? 'Loading tables…' : 'account'}
                      aria-invalid={errors.table ? true : undefined}
                      aria-describedby={`${id('table-error')} ${id('table-help')}`}
                      onChange={(event) => { onDraft({ table: event.target.value }) }}
                    />
                    {tables.status === 'ready' && (
                      <datalist id={id('tables')}>
                        {tables.tables.map((table) => (
                          <option key={table.logicalName} value={table.logicalName}>{table.displayName}</option>
                        ))}
                      </datalist>
                    )}
                    <div id={id('table-help')} className="render-muted" aria-live="polite">
                      {tables.status === 'loading' && 'Loading tables from environment metadata…'}
                      {tables.status === 'error' && (
                        <span className="render-inline-error">
                          {tables.message} Enter the logical name manually.{' '}
                          <button type="button" className="link-button" onClick={onRetryTables}>Retry</button>
                        </span>
                      )}
                      {tableInfo && `${tableInfo.displayName} (${tableInfo.logicalName})`}
                      {tableUnknown && 'Not found in environment metadata.'}
                    </div>
                    <ErrorText id={id('table-error')} message={errors.table} />
                  </div>
                  <div className="field">
                    <label htmlFor={id('record-id')}>Record GUID</label>
                    <SearchCombobox
                      id={id('record-id')}
                      value={draft.recordId}
                      term={isValidGuid(draft.recordId.trim()) ? '' : draft.recordId.trim()}
                      onInputChange={(recordId) => { onDraft({ recordId }) }}
                      search={tableInfo ? searchTableRecords : null}
                      toOption={(record) => ({ key: record.id, label: record.name, detail: record.id })}
                      onSelect={(record) => { setPicked(record); onDraft({ recordId: record.id }) }}
                      operation="Record lookup"
                      pageSize={lookupPageSize}
                      unavailable="Select a table from environment metadata to list its records. You can still type or paste a GUID."
                      placeholder="Search by name or paste a GUID"
                      invalid={Boolean(errors.recordId)}
                      describedBy={`${id('record-id-error')} ${id('record-id-help')}`}
                    />
                    <div id={id('record-id-help')} className="render-muted">
                      {picked && picked.id === draft.recordId.trim() && picked.name}
                    </div>
                    <ErrorText id={id('record-id-error')} message={errors.recordId} />
                  </div>
                </div>
              </div>
              <div id={id('pane-additional')} role="tabpanel" aria-labelledby={id('tab-additional')} hidden={inputTab !== 'additional'} className="render-input-pane">
                {contextEditor}
              </div>
            </div>
          )}
        </div>
        <div className="render-panel">
          <div className="render-panel-head">
            <label htmlFor={id('template')}>Template</label>
            <span className="preview-label">
              Liquid{mode === 'web' ? ' · local draft (Run uses published content)' : ' · required'}
            </span>
            <div className="spacer" />
            <EditorMenu label="Insert Field" items={fieldItems} empty={fieldNote} />
            <EditorMenu
              label="Insert Tag"
              items={tagItems}
              disabled={isSimple}
              title={isSimple ? 'Dataverse special tags are available in Record and Web resource modes.' : 'Insert a Dataverse special tag'}
            />
            <CopyButton text={draft.template} label="Template" />
            {web?.draftLabel && <span className="preview-label render-draft-label">{web.draftLabel}</span>}
          </div>
          {web?.status && (
            <p className={web.status.kind === 'error' ? 'render-inline-error render-status-line' : 'render-muted render-status-line'} role={web.status.kind === 'error' ? 'alert' : 'status'}>
              {web.status.text}
              {web.onRetryPublish && (
                <> <button type="button" className="button small" onClick={web.onRetryPublish}>Retry publish</button></>
              )}
            </p>
          )}
          <textarea
            id={id('template')}
            ref={editorRef}
            value={draft.template}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-invalid={errors.template ? true : undefined}
            aria-describedby={id('template-error')}
            onChange={(event) => { onDraft({ template: event.target.value }) }}
          />
          <ErrorText id={id('template-error')} message={errors.template} />
        </div>
      </div>
      <ResultsPanel mode={mode} run={run} />
    </div>
  )
}
