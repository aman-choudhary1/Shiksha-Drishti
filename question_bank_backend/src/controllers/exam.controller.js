const ApiResponse = require('../utils/apiResponse');
const ExamRepository = require('../repositories/exam.repository');

class ExamController {
  /**
   * GET /api/exams
   * List available exams with question and subject counts
   */
  static async listExams(req, res, next) {
    try {
      const exams = await ExamRepository.listExams();
      return ApiResponse.success(res, exams, 'Exams retrieved successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/:id
   * Get single exam by ID
   */
  static async getExam(req, res, next) {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return ApiResponse.error(res, 'Invalid exam ID', 400);

      const exam = await ExamRepository.getExamById(id);
      if (!exam) return ApiResponse.error(res, `Exam #${id} not found`, 404);

      return ApiResponse.success(res, exam, 'Exam retrieved successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/exams/:examId/subjects
   * List subjects for an exam
   */
  static async getExamSubjects(req, res, next) {
    try {
      const examId = parseInt(req.params.examId, 10);
      if (isNaN(examId)) return ApiResponse.error(res, 'Invalid exam ID', 400);

      const subjects = await ExamRepository.getSubjectsForExam(examId);
      return ApiResponse.success(res, subjects, 'Subjects for exam retrieved');
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /api/exams/:id
   * Admin-only deletion with confirmation
   */
  static async deleteExam(req, res, next) {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return ApiResponse.error(res, 'Invalid exam ID', 400);

      const confirm = req.query.confirm === 'true' || req.body?.confirm === true;
      if (!confirm) {
        return ApiResponse.error(
          res,
          'Explicit confirmation required to delete an examination and all associated questions. Provide query parameter ?confirm=true.',
          400
        );
      }

      const deleted = await ExamRepository.deleteExam(id);
      if (!deleted) {
        return ApiResponse.error(res, `Exam #${id} not found or already deleted`, 404);
      }

      return ApiResponse.success(
        res,
        deleted,
        `Exam "${deleted.name}" (${deleted.year || 'N/A'}) and all related questions deleted successfully.`
      );
    } catch (err) {
      next(err);
    }
  }
}

module.exports = ExamController;
