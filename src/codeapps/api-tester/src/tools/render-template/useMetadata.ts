import { useEffect, useState } from 'react'
import type { FieldInfo, TableInfo } from './metadataService.ts'
import { listFields, listTables } from './metadataService.ts'
import { describeServiceError } from './serviceErrors.ts'

export type TablesState =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; tables: TableInfo[] }
  | { status: 'error'; message: string }

export function useTables(enabled: boolean) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ attempt: number; value: TablesState } | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    listTables().then(
      (tables) => { if (!cancelled) setState({ attempt, value: { status: 'ready', tables } }) },
      (error: unknown) => {
        console.error('Table metadata request failed.', error)
        if (!cancelled) {
          setState({ attempt, value: { status: 'error', message: describeServiceError('Table metadata', error) } })
        }
      },
    )
    return () => { cancelled = true }
  }, [enabled, attempt])

  const tables: TablesState = state?.attempt === attempt ? state.value : { status: enabled ? 'loading' : 'idle' }
  return { tables, retry: () => { setAttempt((value) => value + 1) } }
}

export type FieldsState =
  | { status: 'none' | 'loading' }
  | { status: 'ready'; fields: FieldInfo[] }
  | { status: 'error'; message: string }

/** Loads fields for a table; responses for an earlier table or attempt are ignored. */
export function useTableFields(table: string, enabled: boolean) {
  const key = enabled ? table.trim().toLowerCase() : ''
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ key: string; attempt: number; value: FieldsState } | null>(null)

  useEffect(() => {
    if (!key) return
    let cancelled = false
    // Debounce manual typing so every keystroke does not request metadata.
    const timer = setTimeout(() => {
      listFields(key).then(
        (fields) => { if (!cancelled) setState({ key, attempt, value: { status: 'ready', fields } }) },
        (error: unknown) => {
          console.error('Field metadata request failed.', error)
          if (!cancelled) {
            setState({ key, attempt, value: { status: 'error', message: describeServiceError('Field metadata', error) } })
          }
        },
      )
    }, 300)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [key, attempt])

  const fields: FieldsState = !key
    ? { status: 'none' }
    : state?.key === key && state.attempt === attempt ? state.value : { status: 'loading' }
  return { fields, retry: () => { setAttempt((value) => value + 1) } }
}
