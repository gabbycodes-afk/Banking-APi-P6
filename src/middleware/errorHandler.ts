import { Request, Response, NextFunction } from 'express'

// A custom error class that carries an HTTP status code
export class AppError extends Error {
  statusCode: number

  constructor(message: string, statusCode: number) {
    super(message)
    this.statusCode = statusCode
  }
}

// 404 handler: runs when no route matched
export const notFound = (req: Request, res: Response): void => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`
  })
}

// Error handler: Express recognizes it by its FOUR parameters
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const statusCode = err instanceof AppError ? err.statusCode : 500

  // Never leak internal error details for unexpected errors
  const message =
    err instanceof AppError ? err.message : 'Internal server error'

  if (statusCode === 500) {
    console.error('Unexpected error:', err)
  }

  res.status(statusCode).json({ success: false, message })
}