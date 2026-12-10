import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const executeApi = mock.fn()
mock.module('../src/tools/run-csharp/runCSharpService.ts', {
  namedExports: {
    runCSharp: executeApi,
    getRunCSharpErrorMessage: error => error.message,
  },
})
const { createRunCSharpLifecycle } = await import('../src/tools/run-csharp/runCSharpLifecycle.ts')

function deferred() {
  let resolve
  let reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

const response = (outputs, diagnostics = {}) => ({
  Outputs: outputs,
  CompilerErrors: null,
  RuntimeErrors: null,
  ...diagnostics,
})

test('prevents overlap, clears old output and measures UTF-8 bytes', async () => {
  executeApi.mock.resetCalls()
  const states = []
  const lifecycle = createRunCSharpLifecycle(state => states.push(state))
  executeApi.mock.mockImplementation(async () => response('é😀'))
  await lifecycle.execute({ Code: 'first' })
  assert.equal(states.at(-1).status, 'success')
  assert.equal(states.at(-1).outputBytes, 6)
  assert.ok(states.at(-1).durationMs >= 0)

  const request = deferred()
  executeApi.mock.mockImplementation(() => request.promise)
  const run = lifecycle.execute({ Code: 'second' })
  assert.deepEqual(states.at(-1), { status: 'running', pending: true })
  await lifecycle.execute({ Code: 'ignored' })
  await Promise.resolve()
  assert.equal(executeApi.mock.callCount(), 2)
  request.resolve(response('new'))
  await run
  assert.equal(states.at(-1).output, 'new')
  assert.equal(states.at(-1).outputBytes, 3)
})

test('timeout stops waiting but retains the lock until the request settles', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  executeApi.mock.resetCalls()
  const states = []
  const lifecycle = createRunCSharpLifecycle(state => states.push(state))
  executeApi.mock.mockImplementation(async () => response('previous'))
  await lifecycle.execute({ Code: 'first' })
  const request = deferred()
  executeApi.mock.mockImplementation(() => request.promise)
  const run = lifecycle.execute({ Code: 'script' })
  assert.deepEqual(states.at(-1), { status: 'running', pending: true })
  await Promise.resolve()
  t.mock.timers.tick(130_000)
  await run
  assert.equal(states.at(-1).status, 'failure')
  assert.equal(states.at(-1).message, 'TIMEOUT')
  assert.equal(states.at(-1).pending, true)
  assert.equal(states.at(-1).outputBytes, 0)
  assert.equal('output' in states.at(-1), false)
  await lifecycle.execute({ Code: 'ignored' })
  assert.equal(executeApi.mock.callCount(), 2)

  request.resolve(response('late output'))
  await new Promise(setImmediate)
  assert.equal(states.at(-1).status, 'failure')
  assert.equal(states.at(-1).message, 'TIMEOUT')
  assert.equal(states.at(-1).pending, false)
  executeApi.mock.mockImplementation(async () => response(null))
  await lifecycle.execute({ Code: 'retry' })
  assert.equal(states.at(-1).status, 'success')
  assert.equal(states.at(-1).outputBytes, 0)
})

test('validation, API faults and script diagnostics never retain successful output', async () => {
  const states = []
  const lifecycle = createRunCSharpLifecycle(state => states.push(state))
  executeApi.mock.mockImplementation(async () => response('previous'))
  await lifecycle.execute({ Code: 'script' })
  await lifecycle.execute({ Code: '  ' })
  assert.equal(states.at(-1).status, 'failure')
  assert.equal('output' in states.at(-1), false)
  executeApi.mock.mockImplementation(async () => { throw new Error('HTTP failure') })
  await lifecycle.execute({ Code: 'script' })
  assert.equal(states.at(-1).message, 'HTTP failure')
  assert.equal(states.at(-1).outputBytes, 0)
  executeApi.mock.mockImplementation(async () => response('not valid', { RuntimeErrors: 'exception' }))
  await lifecycle.execute({ Code: 'script' })
  assert.equal(states.at(-1).status, 'failure')
  assert.match(states.at(-1).message, /Runtime errors: exception/)
  assert.equal('output' in states.at(-1), false)
})

test('rejects invalid typed input before calling the API and forwards valid input', async () => {
  executeApi.mock.resetCalls()
  const states = []
  const lifecycle = createRunCSharpLifecycle(state => states.push(state))
  executeApi.mock.mockImplementation(async () => response('ok'))
  for (const input of ['not json', '', '  ']) {
    await lifecycle.execute({ Code: 'script', InputTypeName: 'Person', InputParameters: input })
    assert.match(states.at(-1).message, /InputParameters.*valid JSON/)
  }
  assert.equal(executeApi.mock.callCount(), 0)
  const request = { Code: 'script', InputTypeName: 'Person', InputParameters: '{"name":"Ada"}' }
  await lifecycle.execute(request)
  assert.deepEqual(executeApi.mock.calls[0].arguments, [request])
  await lifecycle.execute({ Code: 'script', InputTypeName: 'string', InputParameters: 'plain text' })
  assert.equal(states.at(-1).status, 'success')
})
