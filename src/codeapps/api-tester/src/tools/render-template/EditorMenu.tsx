import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

export interface MenuItem {
  key: string
  label: string
  onSelect: () => void
}

export function EditorMenu({ label, items, empty, disabled, title }: {
  label: string
  items: MenuItem[]
  empty?: ReactNode
  disabled?: boolean
  title?: string
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => { document.removeEventListener('pointerdown', onPointer) }
  }, [open])

  useEffect(() => {
    if (open) wrapRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
  }, [open])

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const entries = [...(wrapRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
    const index = entries.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') {
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      entries[(index + step + entries.length) % entries.length]?.focus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className="editor-menu-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className="button small"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        title={title}
        onClick={() => { setOpen((value) => !value) }}
      >
        {label}
      </button>
      {open && (
        <div className="editor-menu" id={menuId} role="menu" aria-label={label} onKeyDown={move}>
          {items.length === 0 && <div className="editor-menu-note">{empty}</div>}
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              // Keep the editor selection; insertion restores focus itself.
              onMouseDown={(event) => { event.preventDefault() }}
              onClick={() => { setOpen(false); item.onSelect() }}
            >
              {item.label}
            </button>
          ))}
          {items.length > 0 && empty && <div className="editor-menu-note">{empty}</div>}
        </div>
      )}
    </div>
  )
}
