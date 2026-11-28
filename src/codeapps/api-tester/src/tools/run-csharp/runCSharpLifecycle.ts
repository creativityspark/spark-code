import { getRunCSharpErrorMessage, runCSharp } from './runCSharpService.ts'

export type RunState =
  | { status: 'ready' | 'running'; pending: boolean }
  | { status: 'success'; pending: boolean; output: string | null; durationMs: number; outputBytes: number }
  | { status: 'failure'; pending: boolean; message: string; durationMs?: number; outputBytes?: number }

const timeoutMs = 130_000

export function createRunCSharpLifecycle(onChange: (state: RunState) => void) {
  let state: RunState = { status: 'ready', pending: false }
  let pending = false
  const update = (next: RunState) => {
    state = next
    onChange(next)
  }

  async function execute(code: string) {
    if (pending) return
    if (!code.trim()) {
      update({ status: 'failure', pending: false, message: 'Enter Code before running.' })
      return
    }

    pending = true
    update({ status: 'running', pending: true })
    const start = performance.now()
    const request = Promise.resolve().then(() => runCSharp({ Code: code }))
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
