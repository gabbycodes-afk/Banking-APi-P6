import { TokenPayload } from '../lib/tokens.js'

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload
    }
  }
}

export {}