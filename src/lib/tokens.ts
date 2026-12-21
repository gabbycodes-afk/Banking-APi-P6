import jwt from 'jsonwebtoken'
import crypto from 'crypto'

export interface TokenPayload {
  sub: number          // subject: the customer id
  role: 'customer' | 'teller' | 'admin'
}

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET

if (!ACCESS_SECRET || !REFRESH_SECRET) {
  // Fail loudly at startup rather than silently signing with undefined
  throw new Error('JWT secrets are not set in the environment')
}

export const signAccessToken = (payload: TokenPayload): string =>
  jwt.sign(payload, ACCESS_SECRET, { expiresIn: '15m' })

export const signRefreshToken = (payload: TokenPayload): string =>
  jwt.sign(payload, REFRESH_SECRET, { expiresIn: '7d' })

export const verifyAccessToken = (token: string): TokenPayload =>
  jwt.verify(token, ACCESS_SECRET) as unknown as TokenPayload

export const verifyRefreshToken = (token: string): TokenPayload =>
  jwt.verify(token, REFRESH_SECRET) as unknown as TokenPayload

// Refresh tokens are stored hashed. SHA-256 is fine here because the
// token is already long and random (unlike a human-chosen password).
export const hashToken = (token: string): string =>
  crypto.createHash('sha256').update(token).digest('hex')