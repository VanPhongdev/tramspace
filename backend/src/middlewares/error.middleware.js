import AppError from '../utils/AppError.js'
import { ZodError } from 'zod'
const labels = {
  400: 'INVALID_INPUT',
  401: 'AUTH_REQUIRED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'TOO_LARGE',
  416: 'INVALID_RANGE',
  422: 'INVALID_STATE',
  429: 'RATE_LIMIT',
  503: 'UNAVAILABLE',
}
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err)
  const mapped = {
    P2002: 409,
    P2034: 409,
    P2025: 404,
    P2023: 400,
    P1017: 503,
    P1001: 503,
    P1002: 503,
    P2024: 503,
  }
  const status =
    err instanceof ZodError
      ? 400
      : mapped[err.code] || err.statusCode || (typeof err.status === 'number' ? err.status : 500)
  const code = labels[status] || 'INTERNAL'
  if (status >= 500) console.error({ event: 'request_failed', status, requestId: req.requestId })
  const message =
    status >= 500 ? 'Dịch vụ gặp lỗi' : err instanceof AppError ? err.message : 'Yêu cầu không hợp lệ'
  const fields = err instanceof ZodError ? err.flatten().fieldErrors : {}
  res
    .status(status)
    .json({
      success: false,
      message,
      errors: fields,
      error: { code, messageKey: 'errors.' + code, fields, requestId: req.requestId },
    })
}
