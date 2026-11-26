const request = require('supertest');
const path = require('path');
const ExcelJS = require('exceljs');
const app = require('../src/app');
const { pool } = require('../src/config/db');
const { generateTemplate } = require('../scripts/generate_template');

const ADMIN_KEY = process.env.ADMIN_API_KEY || 'vsk_admin_secret_key_2026';
const FIXTURE_PATH = path.join(__dirname, '../fixtures/CGTET2016_Minimal_Question_Upload.xlsx');

beforeAll(async () => {
  // Ensure template fixture exists
  await generateTemplate(FIXTURE_PATH);
});

afterAll(async () => {
  await pool.end();
});

describe('Question Bank API Test Suite', () => {
  describe('A. Health Check Endpoint', () => {
    it('GET /api/health should return status UP and DB connection info', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('UP');
      expect(res.body.data.database.connected).toBe(true);
    });
  });

  describe('B. Template Download', () => {
    it('GET /api/question-imports/template should download the reference Excel template', async () => {
      const res = await request(app).get('/api/question-imports/template');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('CGTET2016_Minimal_Question_Upload.xlsx');
    });
  });

  describe('C. Authentication & Security', () => {
    it('POST /api/question-imports should reject unauthorized requests (401)', async () => {
      const res = await request(app)
        .post('/api/question-imports')
        .attach('file', FIXTURE_PATH);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('POST /api/question-imports should reject invalid API keys (403)', async () => {
      const res = await request(app)
        .post('/api/question-imports')
        .set('x-api-key', 'wrong_secret_key')
        .attach('file', FIXTURE_PATH);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });

  describe('D. Excel Validation (Dry-Run)', () => {
    it('POST /api/question-imports/validate should validate the template file and return report', async () => {
      const res = await request(app)
        .post('/api/question-imports/validate')
        .attach('file', FIXTURE_PATH);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary.totalRows).toBeGreaterThanOrEqual(2);
      expect(res.body.data.summary.validRows).toBeGreaterThanOrEqual(2);
      expect(res.body.data.summary.invalidRows).toBe(0);
      expect(res.body.data.metadata.exam_name).toBe('CGTET');
      expect(res.body.data.metadata.year).toBe(2016);
      expect(res.body.data.preview.length).toBeGreaterThanOrEqual(2);
    });

    it('POST /api/question-imports/validate should detect conflicting form vs sheet metadata', async () => {
      const res = await request(app)
        .post('/api/question-imports/validate')
        .field('exam_name', 'DIFFERENT_EXAM')
        .attach('file', FIXTURE_PATH);

      expect(res.status).toBe(200);
      expect(res.body.data.isMetadataValid).toBe(false);
      expect(res.body.data.metadataErrors.length).toBeGreaterThan(0);
      expect(res.body.data.metadataErrors[0]).toContain('Conflicting exam name');
    });

    it('POST /api/question-imports/validate should fail if "Questions" sheet is missing', async () => {
      const emptyWb = new ExcelJS.Workbook();
      emptyWb.addWorksheet('Other_Sheet');
      const buffer = await emptyWb.xlsx.writeBuffer();

      const res = await request(app)
        .post('/api/question-imports/validate')
        .attach('file', buffer, 'missing_sheet.xlsx');

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Missing required worksheet "Questions"');
    });

    it('POST /api/question-imports/validate should fail if required columns are missing', async () => {
      const badWb = new ExcelJS.Workbook();
      const ws = badWb.addWorksheet('Questions');
      ws.addRow(['question_no', 'subject']); // missing all other headers
      const buffer = await badWb.xlsx.writeBuffer();

      const res = await request(app)
        .post('/api/question-imports/validate')
        .attach('file', buffer, 'missing_headers.xlsx');

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Missing required column headers');
    });

    it('POST /api/question-imports/validate should accept user-friendly headers and aliases', async () => {
      const friendlyWb = new ExcelJS.Workbook();
      const ws = friendlyWb.addWorksheet('Questions');
      ws.addRow([
        'Question No.', 'Subject', 'Question (English)', 'Question (Hindi)',
        'Option A (English)', 'Option A (Hindi)', 'Option B (English)', 'Option B (Hindi)',
        'Option C (English)', 'Option C (Hindi)', 'Option D (English)', 'Option D (Hindi)',
        'Correct Answer (A/B/C/D)'
      ]);
      ws.addRow([
        1, 'General Science', 'What is H2O?', 'H2O क्या है?',
        'Water', 'पानी', 'Salt', 'नमक', 'Sugar', 'शक्कर', 'Oxygen', 'ऑक्सीजन', 'A'
      ]);

      const meta = friendlyWb.addWorksheet('Upload_Metadata');
      meta.addRow(['Property Name', 'Property Value']);
      meta.addRow(['Exam Name', 'USER_FRIENDLY_TEST_EXAM']);
      meta.addRow(['Exam Year', 2026]);

      const buffer = await friendlyWb.xlsx.writeBuffer();
      const res = await request(app)
        .post('/api/question-imports/validate')
        .attach('file', buffer, 'friendly_headers.xlsx');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary.totalRows).toBe(1);
      expect(res.body.data.summary.validRows).toBe(1);
      expect(res.body.data.summary.invalidRows).toBe(0);
      expect(res.body.data.metadata.exam_name).toBe('USER_FRIENDLY_TEST_EXAM');
      expect(res.body.data.metadata.year).toBe(2026);
    });
  });

  describe('E. Question Import Workflow & Duplicate Policy', () => {
    it('POST /api/question-imports should successfully import bilingual questions inside a transaction', async () => {
      // Clean up previous test exam if any
      const existingExam = await pool.query(
        "SELECT id FROM exams WHERE LOWER(name) = 'cgtet' AND year = 2016"
      );
      if (existingExam.rowCount > 0) {
        await pool.query('DELETE FROM exams WHERE id = $1', [existingExam.rows[0].id]);
      }

      const res = await request(app)
        .post('/api/question-imports')
        .set('x-api-key', ADMIN_KEY)
        .field('mode', 'strict')
        .field('duplicate_policy', 'reject_duplicates')
        .attach('file', FIXTURE_PATH);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('completed');
      expect(res.body.data.importedQuestions).toBeGreaterThanOrEqual(2);
      expect(res.body.data.rejectedRows).toBe(0);

      // Verify questions in database
      const qRes = await pool.query(
        'SELECT * FROM questions WHERE exam_id = $1 ORDER BY question_number ASC',
        [res.body.data.examId]
      );
      expect(qRes.rowCount).toBeGreaterThanOrEqual(2);

      // Verify Hindi unicode preservation
      const firstQ = qRes.rows[0];
      expect(firstQ.question_text_hi).toContain('गुणवत्तापूर्ण समावेशी शिक्षा');

      // Verify 4 options with exact correct option
      const optRes = await pool.query(
        'SELECT * FROM question_options WHERE question_id = $1 ORDER BY option_key ASC',
        [firstQ.id]
      );
      expect(optRes.rowCount).toBe(4);
      expect(optRes.rows.map((o) => o.option_key)).toEqual(['A', 'B', 'C', 'D']);
      const correctOpt = optRes.rows.find((o) => o.is_correct);
      expect(correctOpt.option_key).toBe('A');
      expect(correctOpt.option_text_hi).toContain('बाल-केन्द्रित सामाजिक');
    });

    it('POST /api/question-imports should reject duplicate import when duplicate_policy=reject_duplicates (409)', async () => {
      const res = await request(app)
        .post('/api/question-imports')
        .set('x-api-key', ADMIN_KEY)
        .field('mode', 'strict')
        .field('duplicate_policy', 'reject_duplicates')
        .attach('file', FIXTURE_PATH);

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Duplicate questions detected in database');
    });

    it('POST /api/question-imports with duplicate_policy=skip_existing should skip existing rows', async () => {
      const res = await request(app)
        .post('/api/question-imports')
        .set('x-api-key', ADMIN_KEY)
        .field('mode', 'strict')
        .field('duplicate_policy', 'skip_existing')
        .attach('file', FIXTURE_PATH);

      expect(res.status).toBe(200);
      expect(res.body.data.skippedRows).toBeGreaterThanOrEqual(2);
      expect(res.body.data.importedQuestions).toBe(0);
    });

    it('POST /api/question-imports with duplicate_policy=replace_exam should replace all questions when confirmed', async () => {
      const res = await request(app)
        .post('/api/question-imports')
        .set('x-api-key', ADMIN_KEY)
        .field('mode', 'strict')
        .field('duplicate_policy', 'replace_exam')
        .field('confirm_replace', 'true')
        .attach('file', FIXTURE_PATH);

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('completed');
      expect(res.body.data.importedQuestions).toBeGreaterThanOrEqual(2);
    });
  });

  describe('F. Strict vs Partial Mode with Incomplete Rows', () => {
    let faultyBuffer;

    beforeAll(async () => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Questions');
      ws.addRow([
        'question_no', 'subject', 'question_en', 'question_hi',
        'option_a_en', 'option_a_hi', 'option_b_en', 'option_b_hi',
        'option_c_en', 'option_c_hi', 'option_d_en', 'option_d_hi',
        'correct_answer'
      ]);
      // Valid row
      ws.addRow([
        1, 'Mathematics', 'What is 5 + 7?', '5 + 7 क्या है?',
        '10', '१०', '12', '१२', '14', '१४', '15', '१५', 'B'
      ]);
      // Invalid row (invalid correct_answer 'Z', missing option D)
      ws.addRow([
        2, 'Mathematics', 'What is 10 / 2?', '10 / 2 क्या है?',
        '2', '२', '5', '५', '8', '८', '', '', 'Z'
      ]);

      const meta = wb.addWorksheet('Upload_Metadata');
      meta.addRow(['Property', 'Value']);
      meta.addRow(['exam_name', 'TEST_MATH_EXAM']);
      meta.addRow(['year', 2026]);

      faultyBuffer = await wb.xlsx.writeBuffer();
    });

    it('Strict Mode: rejects entire import if any row is invalid (422)', async () => {
      const res = await request(app)
        .post('/api/question-imports')
        .set('x-api-key', ADMIN_KEY)
        .field('mode', 'strict')
        .attach('file', faultyBuffer, 'faulty.xlsx');

      expect(res.status).toBe(422);
      expect(res.body.message).toContain('Import rejected in Strict Mode');
      expect(res.body.errors.invalidRows.length).toBe(1);
    });

    it('Partial Mode: imports valid row and reports rejected rows (completed_with_errors)', async () => {
      const res = await request(app)
        .post('/api/question-imports')
        .set('x-api-key', ADMIN_KEY)
        .field('mode', 'partial')
        .field('duplicate_policy', 'replace_exam')
        .field('confirm_replace', 'true')
        .attach('file', faultyBuffer, 'faulty.xlsx');

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('completed_with_errors');
      expect(res.body.data.importedQuestions).toBe(1);
      expect(res.body.data.rejectedRows).toBe(1);
      expect(res.body.data.errors.invalidRows[0].errors).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Option D is missing'),
          expect.stringContaining('Invalid correct_answer: "Z"')
        ])
      );
    });
  });

  describe('G. Student Query Endpoints & Answer-Key Security', () => {
    it('GET /api/questions should paginate questions and NEVER expose is_correct to students', async () => {
      const res = await request(app).get('/api/questions?page=1&limit=5');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);

      // Verify options do not expose is_correct
      const firstQ = res.body.data[0];
      expect(firstQ.options.length).toBe(4);
      firstQ.options.forEach((opt) => {
        expect(opt.is_correct).toBeUndefined();
      });
    });

    it('GET /api/questions/:id should return single question without is_correct', async () => {
      const listRes = await request(app).get('/api/questions?limit=1');
      const qId = listRes.body.data[0].id;

      const res = await request(app).get(`/api/questions/${qId}`);
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(qId);
      res.body.data.options.forEach((opt) => {
        expect(opt.is_correct).toBeUndefined();
      });
    });

    it('GET /api/questions/:id/answer-key should require admin authorization (401)', async () => {
      const listRes = await request(app).get('/api/questions?limit=1');
      const qId = listRes.body.data[0].id;

      const res = await request(app).get(`/api/questions/${qId}/answer-key`);
      expect(res.status).toBe(401);
    });

    it('GET /api/questions/:id/answer-key should return answer key for authenticated admin', async () => {
      const listRes = await request(app).get('/api/questions?limit=1');
      const qId = listRes.body.data[0].id;

      const res = await request(app)
        .get(`/api/questions/${qId}/answer-key`)
        .set('x-api-key', ADMIN_KEY);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.correctOptionKey).toMatch(/^[A-D]$/);
      expect(res.body.data.allOptions.some((o) => o.is_correct)).toBe(true);
    });
  });

  describe('H. Exams, Subjects & Import History', () => {
    it('GET /api/exams should return all exams with question counts', async () => {
      const res = await request(app).get('/api/exams');
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0]).toHaveProperty('total_questions');
    });

    it('GET /api/exams/:examId/subjects should list subjects for an exam', async () => {
      const examsRes = await request(app).get('/api/exams');
      const examId = examsRes.body.data[0].id;

      const res = await request(app).get(`/api/exams/${examId}/subjects`);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0]).toHaveProperty('question_count');
    });

    it('GET /api/question-imports should list import jobs with pagination', async () => {
      const res = await request(app)
        .get('/api/question-imports')
        .set('x-api-key', ADMIN_KEY);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0]).toHaveProperty('status');
      expect(res.body.pagination).toHaveProperty('totalPages');
    });

    it('DELETE /api/exams/:id should require confirm=true query parameter', async () => {
      const examsRes = await request(app).get('/api/exams');
      const examId = examsRes.body.data[0].id;

      const res = await request(app)
        .delete(`/api/exams/${examId}`)
        .set('x-api-key', ADMIN_KEY);

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('confirmation required');
    });
  });
});
