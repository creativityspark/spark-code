import type { RunCSharpRequest } from './runCSharpService.ts'

export interface RunCSharpOptions {
  inputTypeName: string
  outputTypeName: string
  referencedAssemblies: string[]
  usingStatements: string
}

export const defaultOptions: RunCSharpOptions = {
  inputTypeName: 'string',
  outputTypeName: 'string',
  referencedAssemblies: [],
  usingStatements: '',
}

export function normalizeOptions(options: RunCSharpOptions): RunCSharpOptions {
  return {
    inputTypeName: options.inputTypeName.trim() || 'string',
    outputTypeName: options.outputTypeName.trim() || 'string',
    referencedAssemblies: [...new Set(options.referencedAssemblies.map(value => value.trim()).filter(Boolean))],
    usingStatements: options.usingStatements,
  }
}

export function optionCount(options: RunCSharpOptions): number {
  const normalized = normalizeOptions(options)
  return Number(normalized.inputTypeName !== 'string')
    + Number(normalized.outputTypeName !== 'string')
    + Number(normalized.referencedAssemblies.length > 0)
    + Number(!!normalized.usingStatements.trim())
}

export function buildRunCSharpRequest(code: string, input: string, types: string, options: RunCSharpOptions): RunCSharpRequest {
  const normalized = normalizeOptions(options)
  return {
    Code: code,
    ...(input.trim() && { InputParameters: input }),
    ...(types.trim() && { Types: types }),
    InputTypeName: normalized.inputTypeName,
    OutputTypeName: normalized.outputTypeName,
    ...(normalized.referencedAssemblies.length && { ReferencedAssemblies: normalized.referencedAssemblies.join(',') }),
    ...(normalized.usingStatements.trim() && { UsingStatements: normalized.usingStatements }),
  }
}
