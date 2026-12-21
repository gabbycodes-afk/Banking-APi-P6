import { Request, Response, NextFunction } from 'express'
import { verifyAccessToken } from '../lib/tokens.js'
import { AppError } from './errorHandler.js'

// AUTHENTICATION: is there a valid token?
export const authenticate = (req: Request, res: Response, next: NextFunction): void => {
  const header = req.headers.authorization

  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError('Authentication required', 401)
  }

  const token = header.slice('Bearer '.length)

  try {
    req.user = verifyAccessToken(token)
    next()
  } catch {
    throw new AppError('Invalid or expired token', 401)
  }
}

// AUTHORIZATION: does this role have permission?
export const requireRole =
  (...allowedRoles: Array<'customer' | 'teller' | 'admin'>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      throw new AppError('You do not have permission to do this', 403)
    }
    next()
  }