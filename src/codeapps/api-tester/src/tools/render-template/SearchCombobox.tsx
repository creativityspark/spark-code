import { useEffect, useId, useState } from 'react'
import type { KeyboardEvent, Ref } from 'react'
import { describeServiceError } from './serviceErrors.ts'

export interface ComboOption {
  key: string
  label: string
  detail?: string
}

type Results<T> =
  | { status: 'done'; search: (term: string) => Promise<T[]>; term: string; items: T[] }
  | { status: 'error'; search: (term: string) => Promise<T[]>; term: string; message: string }

const debounceMs = 250

/**
 * Accessible combobox whose options come from a server-side search of `term`.
 * Selecting an option closes the list; the parent owns the input text.
 */
export function SearchCombobox<T>({
  id, value, term, onInputChange, search, toOption, onSelect, onClose, operation, pageSize,
  unavailable, placeholder, inputRef, invalid, describedBy, disabled,
}: {
  id: string
  value: string
  term: string
  onInputChange: (text: string) => void
  search: ((term: string) => Promise<T[]>) | null
  toOption: (item: T) => ComboOption
  onSelect: (item: T) => void
  onClose?: () => void
  operation: string
  pageSize: number
  unavailable?: string
  placeholder?: string
  inputRef?: Ref<HTMLInputElement>
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<Results<T> | null>(null)
  const [active, setActive] = useState(-1)

  useEffect(() => {
    if (!open || !search) return
    let cancelled = false
    const timer = setTimeout(() => {
      search(term).then(
        (items) => { if (!cancelled) { setResults({ status: 'done', search, term, items }); setActive(-1) } },
        (error: unknown) => {
          console.error(`${operation} failed.`, error)
          if (!cancelled) setResults({ status: 'error', search, term, message: describeServiceError(operation, error) })
        },
      )
    }, debounceMs)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [open, search, term, operation])

  // Results belong to the search function and term that produced them; anything else is still loading.
  const current = results && results.search === search && results.term === term ? results : null
  const items = current?.status === 'done' ? current.items : []
  const activeIndex = active < items.length ? active : -1
  const optionId = (index: number) => `${listId}-option-${index}`

  const close = () => {
    setOpen(false)
    setActive(-1)
    onClose?.()
  }
  const choose = (item: T) => {
    setOpen(false)
    setActive(-1)
    onSelect(item)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) { setOpen(true); return }
      if (items.length === 0) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((activeIndex + step + items.length) % items.length)
    } else if (open && (event.key === 'Home' || event.key === 'End') && items.length > 0) {
      event.preventDefault()
      setActive(event.key === 'Home' ? 0 : items.length - 1)
    } else if (event.key === 'Enter' && open && activeIndex >= 0) {
      event.preventDefault()
      choose(items[activeIndex])
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }

  let status: string | null = null
  if (!search) status = unavailable ?? 'Search is unavailable.'
  else if (!current) status = 'Searching…'
  else if (current.status === 'error') status = current.message
  else if (items.length === 0) status = term ? `No matches for “${term}”.` : 'No items found.'
  const truncated = current?.status === 'done' && items.length >= pageSize

  return (
    <div className="combo">
      <input
        id={id}
        ref={inputRef}
        type="text"
        role="combobox"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        onFocus={() => { setOpen(true) }}
        onClick={() => { setOpen(true) }}
        onBlur={() => { if (open) close() }}
        onChange={(event) => { onInputChange(event.target.value); setOpen(true) }}
        onKeyDown={onKeyDown}
      />
      <div className="combo-popup" hidden={!open}>
        {status && (
          <p className={current?.status === 'error' ? 'render-inline-error combo-status' : 'render-muted combo-status'} aria-live="polite">
            {status}
          </p>
        )}
        <ul id={listId} role="listbox" aria-label="Matches" hidden={items.length === 0}>
          {items.map((item, index) => {
            const option = toOption(item)
            return (
              <li
                key={option.key}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                className="combo-option"
                onMouseDown={(event) => { event.preventDefault() }}
                onMouseEnter={() => { setActive(index) }}
                onClick={() => { choose(item) }}
              >
                <span>{option.label}</span>
                {option.detail && <code>{option.detail}</code>}
              </li>
            )
          })}
        </ul>
        {truncated && <p className="render-muted combo-status">Showing the first {pageSize} matches; type to refine.</p>}
      </div>
    </div>
  )
}
