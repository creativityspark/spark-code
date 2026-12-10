import type { RenderMode, RenderOutput } from './renderTypes.ts'
import type { RenderRequest } from './renderValidation.ts'

export interface RenderSubmission {
  request: RenderRequest
  /** Set in Web resource mode when Run used published content while the editor had unpublished edits. */
  draftDirty?: boolean
}

export type ModeRun =
  | { status: 'idle' }
  | { status: 'running'; requestId: number; submission: RenderSubmission; previous: CompletedOutput | null }
  | {
    status: 'success'
    requestId: number
    submission: RenderSubmission
    output: RenderOutput
    durationMs: number
  }
  | {
    status: 'failure'
    requestId: number
    submission: RenderSubmission
    message: string
    durationMs: number
    previous: CompletedOutput | null
  }

/** A result kept for reference after a newer request started or failed; always shown as stale. */
export interface CompletedOutput {
  requestId: number
  submission: RenderSubmission
  output: RenderOutput
}

export interface RenderRunState {
  /** True while any request is in flight, including one that already timed out locally. */
  pending: boolean
  runs: Record<RenderMode, ModeRun>
}

export const renderTimeoutMs = 130_000

function lastOutput(run: ModeRun): CompletedOutput | null {
  if (run.status === 'success') {
    return { requestId: run.requestId, submission: run.submission, output: run.output }
  }
  if (run.status === 'running' || run.status === 'failure') return run.previous
  return null
}

export function createRenderLifecycle(
  onChange: (state: RenderRunState) => void,
  getErrorMessage: (error: unknown) => string,
  timeoutMs = renderTimeoutMs,
) {
  let nextRequestId = 0
  let state: RenderRunState = {
    pending: false,
    runs: { simple: { status: 'idle' }, record: { status: 'idle' }, web: { status: 'idle' } },
  }
  const update = (mode: RenderMode | null, run: ModeRun | null, pending: boolean) => {
    state = { pending, runs: mode && run ? { ...state.runs, [mode]: run } : state.runs }
    onChange(state)
  }

  /** Returns false without calling the API when another request is still in flight. */
  async function execute(submission: RenderSubmission, call: () => Promise<RenderOutput>): Promise<boolean> {
    if (state.pending) return false
    const mode = submission.request.mode
    const requestId = ++nextRequestId
    const previous = lastOutput(state.runs[mode])
    update(mode, { status: 'running', requestId, submission, previous }, true)
    const start = performance.now()

    const request = Promise.resolve().then(call)
    let settled = false
    void request.then(release, release)
    function release() {
      settled = true
      if (state.pending) update(null, null, false)
    }

    // Only the request that started this run may complete it.
    const isCurrent = () => {
      const run = state.runs[mode]
      return run.status !== 'idle' && run.requestId === requestId
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const output = await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { reject(new Error('TIMEOUT')) }, timeoutMs)
        }),
      ])
      if (isCurrent()) {
        update(mode, { status: 'success', requestId, submission, output, durationMs: performance.now() - start }, !settled)
      }
    } catch (error) {
      const timedOut = error instanceof Error && error.message === 'TIMEOUT'
      if (!timedOut) console.error('RenderTemplate API request failed.', error)
      if (isCurrent()) {
        update(mode, {
          status: 'failure',
          requestId,
          submission,
          message: timedOut
            ? `No response after ${Math.round(timeoutMs / 1000)} seconds. The request may still complete on the server; Run is available again when it settles.`
            : getErrorMessage(error),
          durationMs: performance.now() - start,
          previous,
        }, !settled)
      }
    } finally {
      clearTimeout(timer)
    }
    return true
  }

  return { execute, getState: () => state }
}
