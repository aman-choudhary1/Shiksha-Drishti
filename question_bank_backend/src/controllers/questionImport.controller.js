const path = require('path');
const fs = require('fs');
const ApiResponse = require('../utils/apiResponse');
const QuestionImportService = require('../services/questionImport.service');
const ExamRepository = require('../repositories/exam.repository');
const { importOptionsSchema } = require('../validators/questionImport.validator');
const { generateTemplate } = require('../../scripts/generate_template');

class QuestionImportController {
  /**
   * POST /api/question-imports/validate
   * Dry-run validation without database insertion
   */
  static async validateExcel(req, res, next) {
    try {
      if (!req.file || !req.file.buffer) {
        return ApiResponse.error(res, 'No Excel file provided. Upload a file using field "file".', 400);
      }

      const formMeta = {
        exam_name: req.body.exam_name,
        year: req.body.year ? parseInt(req.body.year, 10) : undefined,
        language: req.body.language,
      };

      const result = await QuestionImportService.validateUpload(
        req.file.buffer,
        req.file.originalname,
        formMeta
      );

      return ApiResponse.success(res, result, 'Excel file validated successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/question-imports
   * Transactional import of questions
   */
  static async importExcel(req, res, next) {
    try {
      if (!req.file || !req.file.buffer) {
        return ApiResponse.error(res, 'No Excel file provided. Upload a file using field "file".', 400);
      }

      // Validate options from body
      const validatedOptions = importOptionsSchema.parse(req.body);

      const result = await QuestionImportService.importQuestions(
        req.file.buffer,
        req.file.originalname,
        validatedOptions
      );

      const statusCode = result.status === 'completed' ? 201 : 200;
      return ApiResponse.success(
        res,
        result,
        `Import completed with status: ${result.status}`,
        statusCode
      );
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/question-imports
   * Returns paginated import history
   */
  static async getImportHistory(req, res, next) {
    try {
      const page = parseInt(req.query.page || '1', 10);
      const limit = parseInt(req.query.limit || '20', 10);

      const result = await ExamRepository.getImportJobs({ page, limit });
      return ApiResponse.paginated(res, result.items, result.pagination, 'Import history retrieved');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/question-imports/:id
   * Retrieves single import details with error logs
   */
  static async getImportDetails(req, res, next) {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        return ApiResponse.error(res, 'Invalid import ID', 400);
      }

      const job = await ExamRepository.getImportJobById(id);
      if (!job) {
        return ApiResponse.error(res, `Import job #${id} not found`, 404);
      }

      return ApiResponse.success(res, job, 'Import job details retrieved');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/question-imports/template
   * Downloads reference Excel template CGTET2016_Minimal_Question_Upload.xlsx
   */
  static async downloadTemplate(req, res, next) {
    try {
      const templatePath = path.join(__dirname, '../../fixtures/CGTET2016_Minimal_Question_Upload.xlsx');
      if (!fs.existsSync(templatePath)) {
        await generateTemplate(templatePath);
      }

      res.setHeader('Content-Disposition', 'attachment; filename="CGTET2016_Minimal_Question_Upload.xlsx"');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      return res.sendFile(templatePath);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = QuestionImportController;
