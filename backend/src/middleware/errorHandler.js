import { logRequestError } from "./requestContext.js";
/**
 * middleware/errorHandler.js
 * Global error handler — must be the last middleware registered in app.js.
 * Catches all errors thrown by controllers and formats a consistent JSON response.
 */

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  const status = err.name === 'ZodError' ? 400 : err.status ?? err.statusCode ?? 500;
  const isDev  = process.env.NODE_ENV !== "production";

  // Log to stderr in all envs
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.path} → ${status}`, err.message);
  if (isDev && err.stack) console.error(err.stack);

  res.status(status).json({
    error:   err.name === 'ZodError' ? 'Invalid request fields' : !isDev && status >= 500 ? "Internal Server Error" : (err.message ?? "Internal Server Error"),
    ...(isDev && err.stack ? { stack: err.stack } : {}),
  });
}

/** Wraps an async route handler so unhandled promise rejections call next(err) */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
