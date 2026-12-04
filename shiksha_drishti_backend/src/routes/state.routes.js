const express = require('express');
const router  = express.Router();
const authenticate = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');
const {
  getStateOverview,
  getStateDistricts,
  getStateQuestionAnalytics,
  getStateTeacherMatrix,
  getStateStudentPerformance,
  getStateSubjectTrends,
  getStatePromotionReadiness,
  getStateSubmissionTracker,
} = require('../controllers/state.controller');

// All state routes require authentication
router.use(authenticate);

// Only STATE_ADMIN and SUPER_ADMIN can access state-level analytics
const stateRoleCheck = (req, res, next) => {
  const allowed = ['STATE_ADMIN', 'SUPER_ADMIN'];
  if (!allowed.includes(req.user?.role)) {
    return res.status(403).json({ error: 'Access denied: State Administrator privileges required' });
  }
  next();
};

router.use(stateRoleCheck);

router.get('/overview',             getStateOverview);
router.get('/districts',            getStateDistricts);
router.get('/questions',            getStateQuestionAnalytics);
router.get('/teachers',             getStateTeacherMatrix);
router.get('/students',             asyncHandler(getStateStudentPerformance));
router.get('/subject-trends',       getStateSubjectTrends);
router.get('/promotion-readiness',  getStatePromotionReadiness);
router.get('/submission-tracker',   getStateSubmissionTracker);

// Student Insights: two-year UDISE student register analysis (snapshot-based)
const studentInsights = require('../services/studentInsights.service');
router.get('/student-insights/status', asyncHandler(async (req, res) => res.json(await studentInsights.getStatus())));
router.get('/student-insights/filters', asyncHandler(async (req, res) => res.json(await studentInsights.filters())));
router.get('/student-insights/year', asyncHandler(async (req, res) => {
  const data = await studentInsights.yearReport(req.query);
  if (!data) return res.status(409).json({ error: 'Snapshot not built yet', status: await studentInsights.getStatus() });
  return res.json(data);
}));
router.get('/student-insights/compare', asyncHandler(async (req, res) => {
  const data = await studentInsights.compareReport(req.query);
  if (!data) return res.status(409).json({ error: 'Snapshot not built yet', status: await studentInsights.getStatus() });
  return res.json(data);
}));
router.get('/student-insights/marks', asyncHandler(async (req, res) => {
  const data = await studentInsights.marksReport(req.query);
  if (!data) return res.status(409).json({ error: 'Snapshot not built yet', status: await studentInsights.getStatus() });
  return res.json(data);
}));
router.post('/student-insights/refresh', asyncHandler(async (req, res) => {
  studentInsights.startBuild(`manual:${req.user?.user_id || ''}`).catch(() => {});
  res.status(202).json(await studentInsights.getStatus());
}));

module.exports = router;
