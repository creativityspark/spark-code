export type ServiceErrorKind = 'permission' | 'not-found' | 'network' | 'service'

export function getServiceErrorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) return error
  if (typeof error === 'object' && error !== null && 'message' in error
    && typeof error.message === 'string' && error.message.trim()) {
    if ('status' in error && typeof error.status === 'number' && error.status > 0) {
      return `HTTP ${error.status}: ${error.message}`
    }
    return error.message
  }
  return 'The request failed without a readable error message. See the browser console for details.'
}

/** Best-effort classification so permission and missing-item failures are labelled distinctly. */
export function classifyServiceError(error: unknown): ServiceErrorKind {
  const status = typeof error === 'object' && error !== null && 'status' in error
    && typeof error.status === 'number' ? error.status : 0
  const message = getServiceErrorMessage(error).toLowerCase()
  if (status === 401 || status === 403 || /privilege|permission|access denied|not authorized|unauthorized|0x80040220/.test(message)) {
    return 'permission'
  }
  if (status === 404 || /does not exist|not found|0x80040217/.test(message)) return 'not-found'
  if (/network|failed to fetch|timeout|timed out/.test(message)) return 'network'
  return 'service'
}

export function describeServiceError(operation: string, error: unknown): string {
  const prefix = {
    permission: `${operation} failed: permission denied.`,
    'not-found': `${operation} failed: not found.`,
    network: `${operation} failed: network error.`,
    service: `${operation} failed.`,
  }[classifyServiceError(error)]
  return `${prefix} ${getServiceErrorMessage(error)}`
}

export function unwrapResult<T>(
  result: { success: boolean; data?: T; error?: unknown },
  operation: string,
): T | undefined {
  if (!result.success) throw result.error ?? new Error(`${operation} failed without error details.`)
  return result.data
}

export function responseObject(data: unknown, operation: string): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${operation} returned an invalid response body.`)
  }
  return data as Record<string, unknown>
}
