import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export interface ConfirmOptions {
  title: string
  message: ReactNode
  confirmLabel: string
}

/** Promise-based modal confirmation. Cancel, Escape and closing all resolve false. */
export function useConfirm() {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const resolveRef = useRef<((value: boolean) => void) | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const [options, setOptions] = useState<ConfirmOptions | null>(null)

  const confirm = useCallback((next: ConfirmOptions) => new Promise<boolean>((resolve) => {
    resolveRef.current?.(false)
    resolveRef.current = resolve
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setOptions(next)
    queueMicrotask(() => { if (!dialogRef.current?.open) dialogRef.current?.showModal() })
  }), [])

  const finish = (value: boolean) => {
    const resolve = resolveRef.current
    resolveRef.current = null
    if (dialogRef.current?.open) dialogRef.current.close()
    returnFocusRef.current?.focus()
    resolve?.(value)
  }

  const dialog = (
    <dialog
      ref={dialogRef}
      className="render-dialog"
      aria-labelledby="render-confirm-title"
      onClose={() => { if (resolveRef.current) finish(false) }}
    >
      {options && (
        <form method="dialog" onSubmit={(event) => { event.preventDefault(); finish(true) }}>
          <h2 id="render-confirm-title" className="render-dialog-head">{options.title}</h2>
          <div className="render-dialog-body">{options.message}</div>
          <div className="render-dialog-actions">
            <button type="button" className="button" autoFocus onClick={() => { finish(false) }}>Cancel</button>
            <button type="submit" className="button primary">{options.confirmLabel}</button>
          </div>
        </form>
      )}
    </dialog>
  )

  return { confirm, dialog }
}
