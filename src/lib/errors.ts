/**
 * Every error response has the same shape:
 *   { "error": { "code": "validation_failed", "message": "…", "fields": { "email": "…" } } }
 * `message` is safe to show to people; `fields` maps form fields to messages.
 */
export type ErrorCode =
  | 'bad_request'
  | 'validation_failed'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'too_large'
  | 'mail_failed'
  | 'internal';

export class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 502 | 503,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function errorBody(code: ErrorCode, message: string, fields?: Record<string, string>) {
  return { error: fields ? { code, message, fields } : { code, message } };
}

/** 422 with field messages, the answer to a form with problems */
export const invalid = (fields: Record<string, string>, message = 'Please fix the highlighted fields.') =>
  new ApiError(422, 'validation_failed', message, fields);
