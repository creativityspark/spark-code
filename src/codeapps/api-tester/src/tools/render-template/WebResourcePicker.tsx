import { useState } from 'react'
import type { RefObject } from 'react'
import { SearchCombobox } from './SearchCombobox'
import type { WebResourceSummary } from './webResourceService.ts'
import { searchWebResources, webResourceSearchSize } from './webResourceService.ts'

/**
 * Server-side search by unique name. The input shows the loaded resource unless the user is typing;
 * choosing a match (including the loaded one, which reloads it) asks the parent to load it.
 */
export function WebResourcePicker({ selectedName, loading, disabled, onChoose, inputRef, invalid, describedBy }: {
  selectedName: string
  loading: boolean
  disabled: boolean
  onChoose: (resource: WebResourceSummary) => void
  inputRef: RefObject<HTMLInputElement | null>
  invalid?: boolean
  describedBy?: string
}) {
  const [typed, setTyped] = useState<string | null>(null)

  return (
    <div className="field full render-resource-picker">
      <label htmlFor="render-web-resource-search">Web resource unique name</label>
      <SearchCombobox
        id="render-web-resource-search"
        inputRef={inputRef}
        value={typed ?? selectedName}
        term={typed?.trim() ?? ''}
        onInputChange={setTyped}
        search={searchWebResources}
        toOption={(resource) => ({
          key: resource.id,
          label: resource.name,
          detail: resource.displayName && resource.displayName !== resource.name ? resource.displayName : undefined,
        })}
        onSelect={(resource) => { setTyped(null); onChoose(resource) }}
        onClose={() => { setTyped(null) }}
        operation="Web resource search"
        pageSize={webResourceSearchSize}
        placeholder="Search by name, for example csp_/templates/"
        disabled={disabled}
        invalid={invalid}
        describedBy={describedBy}
      />
      {loading && <p className="render-muted" aria-live="polite">Loading web resource…</p>}
    </div>
  )
}
