const express = require('express');
const router = express.Router();
const QuestionController = require('../controllers/question.controller');
const { requireAdminAuth, optionalAdminAuth } = require('../middlewares/auth.middleware');

// Public student practice test routes (suppresses is_correct unless admin)
router.get('/', optionalAdminAuth, QuestionController.listQuestions);
router.get('/:id', optionalAdminAuth, QuestionController.getQuestion);

// Protected admin answer-key inspection
router.get('/:id/answer-key', requireAdminAuth, QuestionController.getQuestionAnswerKey);

module.exports = router;
