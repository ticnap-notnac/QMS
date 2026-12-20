import { Router } from 'express'
import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { generateSuggestionFromText, classifyTags, describeEvidence, scanLabel, getJobStatus } from '../../controllers/ai/suggestionController.js'

const router = Router()

const aiGenerationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
  message: { error: 'Too many AI suggestion requests. Please wait a few minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false,
})

router.post('/generate-text', aiGenerationLimiter, generateSuggestionFromText)
router.get('/job/:jobId', getJobStatus)
router.post('/classify-tags', classifyTags)
router.post('/describe-evidence', aiGenerationLimiter, describeEvidence)
router.post('/scan-label', aiGenerationLimiter, scanLabel)

export default router
