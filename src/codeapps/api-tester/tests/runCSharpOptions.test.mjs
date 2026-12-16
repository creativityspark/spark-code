import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildRunCSharpRequest, defaultOptions, normalizeOptions, optionCount } from '../src/tools/run-csharp/runCSharpOptions.ts'

test('default request omits empty optional payloads and retains string types', () => {
  assert.deepEqual(buildRunCSharpRequest('code', ' \n', '  ', defaultOptions), {
    Code: 'code', InputTypeName: 'string', OutputTypeName: 'string',
  })
  assert.equal(optionCount(defaultOptions), 0)
  assert.equal(buildRunCSharpRequest('code', ' plain text ', '', defaultOptions).InputParameters, ' plain text ')
})

test('normalizes saved options, counts non-default fields and constructs the request', () => {
  const options = normalizeOptions({
    inputTypeName: ' Person ', outputTypeName: ' Result ',
    referencedAssemblies: [' A.dll ', '', 'B.dll', 'A.dll'], usingStatements: 'using Example;\n',
  })
  assert.equal(optionCount(options), 4)
  assert.deepEqual(buildRunCSharpRequest('code', '{"x":1}', 'class Person {}', options), {
    Code: 'code', InputParameters: '{"x":1}', Types: 'class Person {}',
    InputTypeName: 'Person', OutputTypeName: 'Result', ReferencedAssemblies: 'A.dll,B.dll',
    UsingStatements: 'using Example;\n',
  })
  assert.equal(optionCount({ ...defaultOptions, inputTypeName: ' ', usingStatements: ' \n' }), 0)
  assert.equal(normalizeOptions({ ...defaultOptions, inputTypeName: '' }).inputTypeName, 'string')
})
