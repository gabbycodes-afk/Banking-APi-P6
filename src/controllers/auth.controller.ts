
import { Request, Response } from 'express'
import bcrypt from 'bcrypt'
import { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken
} from '../lib/tokens.js'
import { AppError } from '../middleware/errorHandler.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const validatePassword = (password: unknown): string => {
  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400)
  }

  return password
}

// Issue a token pair and store the refresh token's hash
const issueTokens = async (
  customerId: number,
  role: 'customer' | 'teller' | 'admin'
) => {
  const payload = { sub: customerId, role }

  const accessToken = signAccessToken(payload)
  const refreshToken = signRefreshToken(payload)

  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      customerId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    }
  })

  return { accessToken, refreshToken }
}

// POST /api/auth/register
export const register = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { firstName, lastName, email, password } = req.body

  if (
    typeof firstName !== 'string' || !firstName.trim() ||
    typeof lastName !== 'string' || !lastName.trim()
  ) {
    throw new AppError('firstName and lastName are required', 400)
  }

  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    throw new AppError('A valid email is required', 400)
  }

  const validPassword = validatePassword(password)
  const passwordHash = await bcrypt.hash(validPassword, 12)

  try {
    const customer = await prisma.customer.create({
      data: {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        passwordHash
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true
      }
    })

    res.status(201).json({ success: true, data: customer })
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new AppError('An account with this email already exists', 409)
    }

    throw err
  }
}

// POST /api/auth/login
export const login = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { email, password } = req.body

  if (
    typeof email !== 'string' ||
    typeof password !== 'string'
  ) {
    throw new AppError('email and password are required', 400)
  }

  const customer = await prisma.customer.findUnique({
    where: { email: email.trim().toLowerCase() }
  })

  const valid = customer
    ? await bcrypt.compare(password, customer.passwordHash)
    : false

  if (!customer || !valid) {
    throw new AppError('Invalid email or password', 401)
  }

  const { accessToken, refreshToken } = await issueTokens(
    customer.id,
    customer.role
  )

  res.json({
    success: true,
    data: {
      accessToken,
      refreshToken,
      customer: {
        id: customer.id,
        firstName: customer.firstName,
        lastName: customer.lastName,
        email: customer.email,
        role: customer.role
      }
    }
  })
}

// POST /api/auth/refresh
export const refresh = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { refreshToken } = req.body

  if (typeof refreshToken !== 'string') {
    throw new AppError('refreshToken is required', 400)
  }

  let payload

  try {
    payload = verifyRefreshToken(refreshToken)
  } catch {
    throw new AppError('Invalid or expired refresh token', 401)
  }

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) }
  })

  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    throw new AppError('Invalid or expired refresh token', 401)
  }

  const customer = await prisma.customer.findUnique({
    where: { id: payload.sub }
  })

  if (!customer || customer.id !== stored.customerId) {
    throw new AppError('Invalid or expired refresh token', 401)
  }

  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() }
  })

  const tokens = await issueTokens(customer.id, customer.role)

  res.json({ success: true, data: tokens })
}

// POST /api/auth/logout
export const logout = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { refreshToken } = req.body

  if (typeof refreshToken === 'string') {
    await prisma.refreshToken.updateMany({
      where: {
        tokenHash: hashToken(refreshToken),
        revokedAt: null
      },
      data: { revokedAt: new Date() }
    })
  }

  res.json({ success: true, message: 'Logged out' })
}

// GET /api/auth/me
export const getMe = async (
  req: Request,
  res: Response
): Promise<void> => {
  const customerId = req.user?.sub

  if (!customerId) {
    throw new AppError('Authentication required', 401)
  }

  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      createdAt: true
    }
  })

  if (!customer) {
    throw new AppError('Customer not found', 404)
  }

  res.json({
    success: true,
    data: customer
  })
}


// POST /api/auth/change-password
export const changePassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  const customerId = req.user?.sub

  if (!customerId) {
    throw new AppError('Authentication required', 401)
  }

  const { currentPassword, newPassword } = req.body

  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw new AppError('Current password is required', 400)
  }

  const validNewPassword = validatePassword(newPassword)

  if (currentPassword === validNewPassword) {
    throw new AppError(
      'New password must be different from current password',
      400
    )
  }

  const customer = await prisma.customer.findUnique({
    where: { id: customerId }
  })

  if (!customer) {
    throw new AppError('Customer not found', 404)
  }

  const passwordMatches = await bcrypt.compare(
    currentPassword,
    customer.passwordHash
  )

  if (!passwordMatches) {
    throw new AppError('Current password is incorrect', 401)
  }

  const newPasswordHash = await bcrypt.hash(validNewPassword, 12)

  await prisma.$transaction([
    prisma.customer.update({
      where: { id: customerId },
      data: { passwordHash: newPasswordHash }
    }),
    prisma.refreshToken.updateMany({
      where: {
        customerId,
        revokedAt: null
      },
      data: {
        revokedAt: new Date()
      }
    })
  ])

  res.json({
    success: true,
    message: 'Password changed successfully. Please log in again.'
  })
}