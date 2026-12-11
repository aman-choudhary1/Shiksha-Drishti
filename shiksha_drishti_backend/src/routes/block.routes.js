const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/auth');
const {
  getBlockOverview,
  getBlockClusters,
  getBlockSchools,
  getBlockQuestionAnalytics,
  getBlockFacultyMatrix,
} = require('../controllers/block.controller');

// All block routes require authentication
router.use(authenticate);

// Block Officer, BEO, District Officer, DEO, State Admin can view block analytics
const blockRoleCheck = (req, res, next) => {
  const allowed = ['BLOCK_OFFICER', 'BEO', 'DISTRICT_OFFICER', 'DEO', 'STATE_ADMIN', 'SUPER_ADMIN', 'DATA_ANALYST'];
  if (!allowed.includes(req.user?.role)) {
    return res.status(403).json({ error: 'Access denied: Requires Block Officer or Administrator privileges' });
  }
  next();
};

router.use(blockRoleCheck);

router.get('/overview', getBlockOverview);
router.get('/clusters', getBlockClusters);
router.get('/schools', getBlockSchools);
router.get('/questions', getBlockQuestionAnalytics);
router.get('/faculty', getBlockFacultyMatrix);

// UDISE+ marks of the whole block, aggregates only (no student names or
// rows): services/blockMarks.service.js. A block officer always gets their
// own block; district / state users pass ?block_cd=.
router.get('/udise-marks', async (req, res, next) => {
  try {
    const { blockReport } = require('../services/blockMarks.service');
    const { ReportError } = require('../services/schoolMarks.service');
    const own = ['BLOCK_OFFICER', 'BEO'].includes(req.user.role);
    const blockCd = String(own ? req.user.scope_value || '' : (req.query.block_cd || req.user.scope_value || ''));
    if (!blockCd) return res.status(400).json({ error: 'No block is linked to this account' });
    try {
      return res.json(await blockReport(blockCd, req.query.year || '2026-27'));
    } catch (err) {
      if (err instanceof ReportError) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
