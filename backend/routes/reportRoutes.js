import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  saveReport,
  getUserReports,
  getReportById,
  shareReport,
  getSharedReport,
  deleteReport,
  saveInProgressReport,
  getReportByBrandId,
  getReportsByBrand,
  getVisibilityTrend,
  runCompetitorComparison,
  getCompetitorComparison,
  resetCompetitorComparison,
} from '../controllers/reportController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protected routes
router.post('/save', protect, saveReport);
router.post('/save-progress', protect, saveInProgressReport);
router.get('/list', protect, getUserReports);
router.get('/by-brand/:brandId', protect, getReportByBrandId);
router.get('/brand/:brandId', protect, getReportsByBrand);
router.get('/brand/:brandId/all', protect, getReportsByBrand);
router.get('/brand/:brandId/visibility-trend', protect, getVisibilityTrend);
router.get('/:id', protect, getReportById);
router.post('/:id/share', protect, shareReport);
router.delete('/:id', protect, deleteReport);
router.post('/:id/competitor-comparison', protect, runCompetitorComparison);
router.get('/:id/competitor-comparison', protect, getCompetitorComparison);
router.delete('/:id/competitor-comparison', protect, resetCompetitorComparison);

// Public route for shared reports — rate-limited to prevent token enumeration
const sharedReportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many requests, please try again later.',
});
router.get('/shared/:token', sharedReportLimiter, getSharedReport);

export default router;
