
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { authenticate } from '../middleware/auth.js'
import {
  register,
  login,
  refresh,
  logout,
  getMe,
  changePassword
} from '../controllers/auth.controller.js'

const router = Router()

// Limit login attempts to 5 requests every 15 minutes
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again after 15 minutes.'
  },
  standardHeaders: 'draft-8',
  legacyHeaders: false
})

router.post('/register', asyncHandler(register))
router.post('/login', loginLimiter, asyncHandler(login))
router.post('/refresh', asyncHandler(refresh))
router.post('/logout', asyncHandler(logout))
router.get('/me', authenticate, asyncHandler(getMe))
router.post('/change-password', authenticate, asyncHandler(changePassword))

export default router
