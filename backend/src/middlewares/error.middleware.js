import AppError from '../utils/AppError.js';

export const errorHandler = (err, req, res, next) => {
    let error = err;

    // Provide default status code and message if not present
    const statusCode = error.statusCode || error.status || 500;
    const message = error.message || 'Lỗi máy chủ';

    // Log the error stack in both dev and prod if it's a 500 (programmer error)
    if (statusCode === 500) {
        console.error(`[${new Date().toISOString()}] ERROR 💥:`, err.stack || err);
    }

    res.status(statusCode).json({
        success: false,
        message: message,
        ...(error.errors ? { errors: error.errors } : {}),
        ...(process.env.NODE_ENV !== 'production' && { stack: err.stack })
    });
}