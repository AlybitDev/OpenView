import type { ErrorCode } from '@openview/shared'

/** An error that maps directly onto an HTTP response. */
export class ApiError extends Error {
  readonly code: ErrorCode
  readonly statusCode: number

  constructor(code: ErrorCode, message: string, statusCode: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.statusCode = statusCode
  }
}

/** The upstream exchange failed or returned something we cannot use. */
export class UpstreamError extends ApiError {
  constructor(message: string) {
    super('upstream_error', message, 502)
    this.name = 'UpstreamError'
  }
}
