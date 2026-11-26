const express = require('express');
const router = express.Router();
const upload = require('../middlewares/upload.middleware');
const { requireAdminAuth } = require('../middlewares/auth.middleware');
const QuestionImportController = require('../controllers/questionImport.controller');

// Template download (public / admin preview)
router.get('/template', QuestionImportController.downloadTemplate);

// Validate Excel file (no db mutations)
router.post('/validate', upload.single('file'), QuestionImportController.validateExcel);

// Import questions from Excel (Admin protected)
router.post('/', upload.single('file'), requireAdminAuth, QuestionImportController.importExcel);

// Get paginated import history (Admin protected)
router.get('/', requireAdminAuth, QuestionImportController.getImportHistory);

// Get import job details and errors (Admin protected)
router.get('/:id', requireAdminAuth, QuestionImportController.getImportDetails);

module.exports = router;
