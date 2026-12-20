import AppError from '../utils/AppError.js'

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err)
  const code = err.code === 'P2023' ? 400 : err.statusCode ?? err.status
  const status = Number.isInteger(code) && code >= 400 && code <= 599 ? code : 500
  if (status >= 500) console.error({ event: 'request_failed', method: req.method, status })
  const message = status >= 500 ? 'Lỗi máy chủ'
    : err instanceof AppError ? err.message : 'Yêu cầu không hợp lệ'
  res.status(status).json({ success: false, message })
}
