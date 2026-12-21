import { Request, Response, NextFunction, RequestHandler } from 'express'

// Wraps an async handler so any thrown error reaches errorHandler
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next)
  }