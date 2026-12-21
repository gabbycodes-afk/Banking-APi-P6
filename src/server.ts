
import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import authRoutes from './routes/auth.routes.js'
import accountRoutes from './routes/accounts.routes.js'
import customerRoutes from './routes/customers.routes.js'
import { authenticate } from './middleware/auth.js'
import { requestLogger } from './middleware/logger.js'
import { notFound, errorHandler } from './middleware/errorHandler.js'

const app = express()
const PORT = 3000

app.use(cors({ origin: 'http://localhost:5173' }))
app.use(express.json())
app.use(requestLogger)

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() })
})

// PUBLIC authentication routes
app.use('/api/auth', authRoutes)

// PROTECTED account routes
app.use('/api/accounts', authenticate, accountRoutes)

// PROTECTED customer routes
app.use('/api/customers', authenticate, customerRoutes)

app.use(notFound)
app.use(errorHandler)

app.listen(PORT, () => {
  console.log(`Banking API running on http://localhost:${PORT}`)
})
