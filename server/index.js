import dns from 'dns'
// Force IPv4 globally to fix Supabase Pooler IPv6 ENETUNREACH issues on Render
dns.setDefaultResultOrder('ipv4first')

import 'dotenv/config'
import 'express-async-errors'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import userRoutes from './routes/admin/userRoutes.js'
import roleRoutes from './routes/admin/roleRoutes.js'
import departmentRoutes from './routes/admin/departmentRoutes.js'
import locationRoutes from './routes/admin/locationRoutes.js'
import productTypeRoutes from './routes/admin/productTypeRoutes.js'
import productRoutes from './routes/admin/productRoutes.js'
import issueTypeRoutes from './routes/admin/issueTypeRoutes.js'
import positionRoutes from './routes/admin/positionRoutes.js'
import logRoutes from './routes/system/logRoutes.js'
import debugRoutes from './routes/system/debugRoutes.js'
import suggestionRoutes from './routes/ai/suggestionRoutes.js'
import carRoutes from './routes/reports/carRoutes.js'
import qddrRoutes from './routes/reports/qddrRoutes.js'
import complianceRoutes from './routes/audit/complianceRoutes.js'
import siteRoutes from './routes/admin/siteRoutes.js'
import auditChecklistRoutes from './routes/audit/auditChecklistRoutes.js'
import notificationRoutes from './routes/system/notificationRoutes.js'
import dashboardRoutes from './routes/reports/dashboardRoutes.js'
import { internalIntegrationRouter, externalApiRouter } from './routes/integrations/integrationRoutes.js'
import { ensureIntegrationSchema } from './lib/ensureIntegrationSchema.js'
import { authMiddleware } from './middlewares/authMiddleware.js'
import { compressionMiddleware } from './middlewares/compressionMiddleware.js'
import { errorHandler } from './middlewares/errorMiddleware.js'
import { logClientError } from './controllers/system/logController.js'

const app = express()

import logger from './utils/logger.js'

app.use((req, res, next) => {
  logger.info(`[${req.method}] ${req.url}`)
  next()
})

app.use(helmet())
app.disable('x-powered-by')
app.set('trust proxy', 1)


const isProduction = process.env.NODE_ENV === 'production'
const configuredOrigins = String(process.env.FRONTEND_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean)

const allowedOrigins = [
  ...(!isProduction ? ['http://localhost:8080', 'http://localhost:5173'] : []),
  ...configuredOrigins
]

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true)
    const normalizedOrigin = String(origin).trim().replace(/\/+$/, '')
    if (allowedOrigins.includes(normalizedOrigin)) {
      callback(null, true)
    } else {
      callback(new Error('Not allowed by CORS'))
    }
  },
  credentials: true
}))

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 1000 : 5000, // 5000 requests in dev to avoid hot-reload blocking
  message: { error: 'Too many requests from this IP, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})
app.use(limiter)

app.use(express.json({ limit: '15mb' }))
app.use(compressionMiddleware)

app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }))

// External Public API v1 gateway (Must be mounted BEFORE the catch-all /api authMiddleware routes)
app.use('/api/v1/external', externalApiRouter)

// Client-side error reporting — mounted before catch-all /api authMiddleware so
// unauthenticated browsers (e.g. on a failed login) can report errors, strictly rate-limited
const clientErrorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many error reports from this IP, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})
app.post('/api/logs/client-error', clientErrorLimiter, logClientError)

// Apply authMiddleware once for all protected /api routes below
app.use('/api', authMiddleware)

app.use('/api/users', userRoutes)
app.use('/api/roles', roleRoutes)
app.use('/api/departments', departmentRoutes)
app.use('/api', locationRoutes)
app.use('/api', productTypeRoutes)
app.use('/api', productRoutes)
app.use('/api', issueTypeRoutes)
app.use('/api', positionRoutes)

app.use('/api/logs', logRoutes)
if (process.env.NODE_ENV !== 'production') {
  app.use('/api/debug', debugRoutes)
}
app.use('/api/suggestions', suggestionRoutes)
app.use('/api', carRoutes)
app.use('/api', qddrRoutes)
app.use('/api/compliance', complianceRoutes)
app.use('/api', siteRoutes)
app.use('/api', auditChecklistRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/integrations', internalIntegrationRouter)

// Ensure integration tables exist on boot in the background
ensureIntegrationSchema().catch(() => {})

app.use(errorHandler)

export default app
