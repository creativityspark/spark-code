import { getRunCSharpErrorMessage, runCSharp } from './runCSharpService.ts'
import type { RunCSharpRequest } from './runCSharpService.ts'

export type RunState =
  | { status: 'ready' | 'running'; pending: boolean }
  | { status: 'success'; pending: boolean; output: string | null; durationMs: number; outputBytes: number }
  | { status: 'failure'; pending: boolean; message: string; section?: 'InputParameters'; durationMs?: number; outputBytes?: number }

const timeoutMs = 130_000

export function createRunCSharpLifecycle(onChange: (state: RunState) => void) {
  let state: RunState = { status: 'ready', pending: false }
  let pending = false
  const update = (next: RunState) => {
    state = next
    onChange(next)
  }

  async function execute(requestBody: RunCSharpRequest) {
    if (pending) return
    if (!requestBody.Code.trim()) {
      update({ status: 'failure', pending: false, message: 'Enter Code before running.' })
      return
    }
    if ((requestBody.InputTypeName?.trim() || 'string') !== 'string') {
      try {
        JSON.parse(requestBody.InputParameters ?? '')
      } catch {
        update({ status: 'failure', pending: false, section: 'InputParameters', message: 'InputParameters must contain valid JSON for the selected input type.' })
        return
      }
    }

    pending = true
    update({ status: 'running', pending: true })
    const start = performance.now()
    const request = Promise.resolve().then(() => runCSharp(requestBody))
    void request.then(() => settled(), () => settled())
    function settled() {
      pending = false
      if (state.status === 'failure' && state.pending) update({ ...state, pending: false })
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { reject(new Error('TIMEOUT')) }, timeoutMs)
        }),
      ])
      const durationMs = performance.now() - start
      if (result.CompilerErrors || result.RuntimeErrors) {
        const diagnostics = [
          result.CompilerErrors && `Compiler errors: ${result.CompilerErrors}`,
          result.RuntimeErrors && `Runtime errors: ${result.RuntimeErrors}`,
        ].filter(Boolean).join('\n')
        update({ status: 'failure', pending, message: diagnostics, durationMs, outputBytes: 0 })
      } else {
        update({
          status: 'success',
          pending,
          output: result.Outputs,
          durationMs,
          outputBytes: new TextEncoder().encode(result.Outputs ?? '').byteLength,
        })
      }
    } catch (error) {
      if (!(error instanceof Error && error.message === 'TIMEOUT')) {
        console.error('RunCSharp API request failed.', error)
      }
      update({
        status: 'failure',
        pending,
        message: getRunCSharpErrorMessage(error),
        durationMs: performance.now() - start,
        outputBytes: 0,
      })
    } finally {
      clearTimeout(timer)
    }
  }

  return { execute }
}
