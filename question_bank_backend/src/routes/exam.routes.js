const express = require('express');
const router = express.Router();
const ExamController = require('../controllers/exam.controller');
const { requireAdminAuth } = require('../middlewares/auth.middleware');

// Public / student-accessible exam directory
router.get('/', ExamController.listExams);
router.get('/:id', ExamController.getExam);
router.get('/:examId/subjects', ExamController.getExamSubjects);

// Admin-only exam deletion
router.delete('/:id', requireAdminAuth, ExamController.deleteExam);

module.exports = router;
