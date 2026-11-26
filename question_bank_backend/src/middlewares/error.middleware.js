const multer = require('multer');
const { ZodError } = require('zod');
const ApiResponse = require('../utils/apiResponse');

function errorHandler(err, req, res, next) {
  // Multer-specific errors
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const maxMb = process.env.MAX_UPLOAD_MB || '5';
      return ApiResponse.error(res, `Uploaded file exceeds the maximum allowed limit of ${maxMb}MB.`, 400);
    }
    return ApiResponse.error(res, `File upload error: ${err.message}`, 400);
  }

  // Zod request schema validation errors
  if (err instanceof ZodError) {
    const formattedErrors = err.errors.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
    return ApiResponse.error(res, 'Validation error in request parameters', 400, formattedErrors);
  }

  // PostgreSQL duplicate key or foreign key errors
  if (err.code === '23505') {
    return ApiResponse.error(res, `Database conflict: Record with unique constraint already exists (${err.detail || ''})`, 409);
  }
  if (err.code === '23503') {
    return ApiResponse.error(res, `Database foreign key violation: Referenced record does not exist (${err.detail || ''})`, 400);
  }

  // Handled application errors with explicit status code
  if (err.statusCode) {
    return ApiResponse.error(res, err.message, err.statusCode, err.errors || null);
  }

  // General internal server error
  console.error('Unhandled server error:', err);
  const isProd = process.env.NODE_ENV === 'production';
  return ApiResponse.error(
    res,
    isProd ? 'An internal server error occurred. Please contact the administrator.' : err.message,
    500,
    isProd ? null : { stack: err.stack }
  );
}

function notFoundHandler(req, res) {
  return ApiResponse.error(res, `Endpoint not found: ${req.method} ${req.originalUrl}`, 404);
}

module.exports = {
  errorHandler,
  notFoundHandler,
};
