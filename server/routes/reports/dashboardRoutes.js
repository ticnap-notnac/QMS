import express from 'express'
import {
  getResolutionTrends,
  getPendingRatings,
  getDashboardAnalytics
} from '../../controllers/reports/dashboardController.js'

const router = express.Router()

router.get('/resolution-trends', getResolutionTrends)
router.get('/analytics', getDashboardAnalytics)
router.get('/pending-ratings', getPendingRatings)

export default router
