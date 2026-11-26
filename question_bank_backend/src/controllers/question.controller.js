const ApiResponse = require('../utils/apiResponse');
const QuestionRepository = require('../repositories/question.repository');
const { questionFilterSchema } = require('../validators/questionImport.validator');

class QuestionController {
  /**
   * GET /api/questions
   * Student/Practice-Test question listing with pagination & filters
   * Does NOT expose is_correct unless authenticated admin
   */
  static async listQuestions(req, res, next) {
    try {
      const filters = questionFilterSchema.parse(req.query);
      const includeAnswerKey = Boolean(req.isAdmin);

      const result = await QuestionRepository.listQuestions(filters, includeAnswerKey);
      return ApiResponse.paginated(res, result.items, result.pagination, 'Questions retrieved');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/questions/:id
   * Student practice-test view of question and options
   * Never exposes is_correct to unauthenticated users
   */
  static async getQuestion(req, res, next) {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return ApiResponse.error(res, 'Invalid question ID', 400);

      const includeAnswerKey = Boolean(req.isAdmin);
      const question = await QuestionRepository.getQuestionById(id, includeAnswerKey);

      if (!question) {
        return ApiResponse.error(res, `Question #${id} not found`, 404);
      }

      return ApiResponse.success(res, question, 'Question retrieved');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/questions/:id/answer-key
   * Protected administrative endpoint returning answer key & verification
   */
  static async getQuestionAnswerKey(req, res, next) {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return ApiResponse.error(res, 'Invalid question ID', 400);

      const question = await QuestionRepository.getQuestionById(id, true);
      if (!question) {
        return ApiResponse.error(res, `Question #${id} not found`, 404);
      }

      const correctOption = (question.options || []).find((o) => o.is_correct);

      return ApiResponse.success(
        res,
        {
          questionId: question.id,
          questionNumber: question.question_number,
          subject: question.subject_name,
          exam: question.exam_name,
          correctOptionKey: correctOption ? correctOption.option_key : null,
          correctOption: correctOption || null,
          allOptions: question.options,
        },
        'Answer key retrieved successfully'
      );
    } catch (err) {
      next(err);
    }
  }
}

module.exports = QuestionController;
