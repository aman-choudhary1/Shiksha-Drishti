const express = require('express');
const router = express.Router();
const asyncHandler = require('../utils/asyncHandler');
const authenticate = require('../middleware/auth');
const {
  getSchoolOverview,
  getTeacherPerformance,
  getStudentDirectory,
  getSchoolExams,
  getSchoolLearningOutcomes,
  getSubjectClassBenchmark,
} = require('../controllers/principal.controller');

// All principal routes require authentication
router.use(authenticate);

// Middleware to check School Admin / State Admin access
function requireSchoolAdminOrHigher(req, res, next) {
  const allowed = ['SCHOOL_ADMIN', 'STATE_ADMIN', 'SUPER_ADMIN', 'DATA_ANALYST', 'TEACHER'];
  if (!allowed.includes(req.user?.role)) {
    return res.status(403).json({ error: 'Access restricted to School Principals and Administrators' });
  }
  next();
}

router.use(requireSchoolAdminOrHigher);

router.get('/overview', asyncHandler(getSchoolOverview));
router.get('/teachers', asyncHandler(getTeacherPerformance));
router.get('/students', asyncHandler(getStudentDirectory));
router.get('/exams', asyncHandler(getSchoolExams));
router.get('/learning-outcomes', asyncHandler(getSchoolLearningOutcomes));
router.get('/subject-benchmark', asyncHandler(getSubjectClassBenchmark));

// School Marks Report: the school's real previous-year marks from the UDISE+
// register (services/schoolMarks.service.js). A principal always gets their
// own school; state-level users pass ?udise=.
router.get('/udise-marks', asyncHandler(async (req, res) => {
  const { schoolReport, ReportError } = require('../services/schoolMarks.service');
  const own = ['SCHOOL_ADMIN', 'TEACHER'].includes(req.user.role);
  const udise = own ? req.user.primary_udise : (req.query.udise || req.user.primary_udise);
  if (!udise) return res.status(400).json({ error: 'No school is linked to this account' });
  try {
    res.json(await schoolReport(String(udise), req.query.year || '2026-27'));
  } catch (err) {
    if (err instanceof ReportError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
}));

// One student's full UDISE+ record (services/schoolStudent.service.js).
// Same school rule as above; contact details only for the school's own login.
function udiseFor(req) {
  const own = ['SCHOOL_ADMIN', 'TEACHER'].includes(req.user.role);
  return { own, udise: String(own ? req.user.primary_udise || '' : (req.query.udise || req.user.primary_udise || '')) };
}

router.get('/udise-students', asyncHandler(async (req, res) => {
  const { search } = require('../services/schoolStudent.service');
  const { ReportError } = require('../services/schoolMarks.service');
  const { udise } = udiseFor(req);
  if (!udise) return res.status(400).json({ error: 'No school is linked to this account' });
  try {
    res.json(await search(udise, req.query.q, req.query.year || '2026-27'));
  } catch (err) {
    if (err instanceof ReportError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
}));

router.get('/udise-students/:id', asyncHandler(async (req, res) => {
  const { detail } = require('../services/schoolStudent.service');
  const { ReportError } = require('../services/schoolMarks.service');
  const { udise, own } = udiseFor(req);
  if (!udise) return res.status(400).json({ error: 'No school is linked to this account' });
  try {
    res.json(await detail(udise, req.params.id, req.query.year || '2026-27', { contact: own }));
  } catch (err) {
    if (err instanceof ReportError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
}));

module.exports = router;
