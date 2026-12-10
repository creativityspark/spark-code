import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRenderLifecycle } from '../src/tools/render-template/renderLifecycle.ts'

const simple = { request: { mode: 'simple', Template: 'Hi', Context: '{}' } }
const record = { request: { mode: 'record', Template: 'Hi', RecordType: 'account', RecordId: 'x' } }
const output = (results) => ({ results, frontMatter: null })

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

test('prevents overlapping runs and binds completion to the submitting mode', async () => {
  const states = []
  const lifecycle = createRenderLifecycle((state) => { states.push(state) }, String)
  const first = deferred()
  const running = lifecycle.execute(simple, () => first.promise)
  assert.equal(lifecycle.getState().pending, true)
  assert.equal(lifecycle.getState().runs.simple.status, 'running')

  let called = false
  assert.equal(await lifecycle.execute(record, async () => { called = true; return output('x') }), false)
  assert.equal(called, false)

  first.resolve(output('Hello Cris'))
  await running
  const state = lifecycle.getState()
  assert.equal(state.pending, false)
  assert.equal(state.runs.simple.status, 'success')
  assert.equal(state.runs.simple.output.results, 'Hello Cris')
  assert.equal(state.runs.simple.submission, simple)
  assert.equal(state.runs.record.status, 'idle')
})

test('failure keeps the earlier result as stale and surfaces the error', async () => {
  const lifecycle = createRenderLifecycle(() => {}, (error) => `Render failed: ${error.message}`)
  await lifecycle.execute(simple, async () => output('old'))
  const next = deferred()
  const running = lifecycle.execute(simple, () => next.promise)
  const during = lifecycle.getState().runs.simple
  assert.equal(during.status, 'running')
  assert.equal(during.previous.output.results, 'old')

  next.reject(new Error('Liquid syntax error'))
  await running
  const run = lifecycle.getState().runs.simple
  assert.equal(run.status, 'failure')
  assert.equal(run.message, 'Render failed: Liquid syntax error')
  assert.equal(run.previous.output.results, 'old')
  assert.equal(run.previous.requestId < run.requestId, true)
})

test('timeout reports failure but keeps the run lock until the request settles', async () => {
  const lifecycle = createRenderLifecycle(() => {}, String, 5)
  const slow = deferred()
  await lifecycle.execute(simple, () => slow.promise)
  assert.equal(lifecycle.getState().runs.simple.status, 'failure')
  assert.match(lifecycle.getState().runs.simple.message, /No response/)
  assert.equal(lifecycle.getState().pending, true)
  assert.equal(await lifecycle.execute(simple, async () => output('x')), false)
  slow.resolve(output('late'))
  await slow.promise
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(lifecycle.getState().pending, false)
  assert.equal(lifecycle.getState().runs.simple.status, 'failure')
})
