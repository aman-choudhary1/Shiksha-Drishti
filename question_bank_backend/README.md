# Excel-Based Question Bank Management System Backend

A robust, production-ready Node.js & Express.js backend that imports, validates, and manages multiple-choice examination questions from Excel files into PostgreSQL. Built specifically to handle bilingual examinations (e.g., **CGTET 2016** in English & Hindi) with strict data integrity, audit tracking, and student-facing test security.

---

## 1. Key Features

- **Multi-Sheet Excel Ingestion (ExcelJS)**:
  - Parses `Questions` sheet containing question text, 4 options (A–D), and correct answer key.
  - Automatically reads exam parameters from `Upload_Metadata` sheet (`exam_name`, `year`, `language`).
  - Ignores informational sheets like `Start_Here`.
- **Bilingual & Unicode Support**: Preserves complex Hindi Devanagari Unicode characters without corrupting formatting or translations.
- **Two-Phase Import Workflow**:
  - **Dry-run Validation (`POST /api/question-imports/validate`)**: Previews valid rows, highlights missing options, and flags duplicate questions without touching the database.
  - **Transactional Import (`POST /api/question-imports`)**: Atomic PostgreSQL transaction (`BEGIN ... COMMIT`) guarantees zero half-imported or orphaned rows.
- **Strict vs. Partial Import Modes**:
  - `strict` (default): Aborts entire import if even a single row is defective.
  - `partial`: Imports all valid questions, records skipped/faulty rows, and marks job as `completed_with_errors`.
- **Duplicate & Overwrite Protection**:
  - `reject_duplicates` (default): Prevents duplicate question entry.
  - `skip_existing`: Skips questions that already exist in database for the exam.
  - `replace_exam`: Overwrites and replaces questions only with explicit admin confirmation (`confirm_replace=true`).
- **Student Active-Test Security**:
  - Public test endpoints (`GET /api/questions`, `GET /api/questions/:id`) **never expose `is_correct`**.
  - Answer keys are sequestered behind an administrative endpoint (`GET /api/questions/:id/answer-key`) protected by API key authorization.

---

## 2. Technology Stack

- **Runtime**: Node.js (v18+)
- **Framework**: Express.js (CommonJS)
- **Database**: PostgreSQL (via `pg` Pool)
- **Excel Parser**: `exceljs`
- **File Uploads**: `multer` (Memory storage, size limit 5MB)
- **Validation**: `zod`
- **Security**: `helmet`, `cors`
- **Testing**: `jest`, `supertest`

---

## 3. Project Directory Structure

```
question_bank_backend/
├── src/
│   ├── app.js                          # Express app configuration & middlewares
│   ├── server.js                       # Server startup & graceful shutdown
│   ├── config/
│   │   └── db.js                       # PostgreSQL connection pool
│   ├── routes/
│   │   ├── questionImport.routes.js    # /api/question-imports
│   │   ├── exam.routes.js              # /api/exams
│   │   └── question.routes.js          # /api/questions
│   ├── controllers/
│   │   ├── questionImport.controller.js
│   │   ├── exam.controller.js
│   │   └── question.controller.js
│   ├── services/
│   │   ├── excelParser.service.js      # ExcelJS workbook & header parser
│   │   ├── validation.service.js       # Row & metadata validation engine
│   │   └── questionImport.service.js   # Transactional import coordinator
│   ├── repositories/
│   │   ├── exam.repository.js          # Exams & import_jobs DB operations
│   │   └── question.repository.js      # Questions & question_options DB operations
│   ├── middlewares/
│   │   ├── upload.middleware.js        # Multer file size & format validation
│   │   ├── auth.middleware.js          # Admin API key authentication
│   │   └── error.middleware.js         # Centralized error handler
│   ├── utils/
│   │   └── apiResponse.js              # Consistent JSON response wrapper
│   └── validators/
│       └── questionImport.validator.js # Zod schemas for query/body validation
├── migrations/
│   └── 001_init_schema.sql             # PostgreSQL schema with constraints & indexes
├── scripts/
│   ├── migrate.js                      # DB auto-creation & migration runner
│   └── generate_template.js            # Generates reference CGTET Excel template
├── fixtures/
│   └── CGTET2016_Minimal_Question_Upload.xlsx
├── tests/
│   └── questionImport.test.js          # 22 integration tests with supertest
├── .env.example                        # Configuration template
├── .env                                # Local environment file
├── .gitignore
├── package.json
└── README.md
```

---

## 4. Excel Column Mapping to Database Tables

The system accepts clean, user-friendly Excel headers (as well as legacy snake_case keys):

| User-Friendly Excel Header | Alternative Key | Database Table | Database Column | Notes / Validation |
| :--- | :--- | :--- | :--- | :--- |
| **`Question No.`** | `question_no` | `questions` | `question_number` | Positive integer, reusable across subjects |
| **`Subject`** | `subject` | `subjects` | `name` | Auto-created or linked via unique name |
| **`Question (English)`** | `question_en` | `questions` | `question_text_en` | English question text (nullable if Hindi present) |
| **`Question (Hindi)`** | `question_hi` | `questions` | `question_text_hi` | Hindi question text (nullable if English present) |
| **`Option A (English)`** | `option_a_en` | `question_options` | `option_text_en` (`key='A'`) | Option A in English |
| **`Option A (Hindi)`** | `option_a_hi` | `question_options` | `option_text_hi` (`key='A'`) | Option A in Hindi |
| **`Option B (English)`** | `option_b_en` | `question_options` | `option_text_en` (`key='B'`) | Option B in English |
| **`Option B (Hindi)`** | `option_b_hi` | `question_options` | `option_text_hi` (`key='B'`) | Option B in Hindi |
| **`Option C (English)`** | `option_c_en` | `question_options` | `option_text_en` (`key='C'`) | Option C in English |
| **`Option C (Hindi)`** | `option_c_hi` | `question_options` | `option_text_hi` (`key='C'`) | Option C in Hindi |
| **`Option D (English)`** | `option_d_en` | `question_options` | `option_text_en` (`key='D'`) | Option D in English |
| **`Option D (Hindi)`** | `option_d_hi` | `question_options` | `option_text_hi` (`key='D'`) | Option D in Hindi |
| **`Correct Answer (A/B/C/D)`** | `correct_answer` | `question_options` | `is_correct` | Exact option marked `is_correct = TRUE` |
| *Metadata Sheet* **`Exam Name`** | `exam_name` | `exams` | `name` | Non-empty string (e.g. CGTET) |
| *Metadata Sheet* **`Exam Year`** | `year` | `exams` | `year` | Integer (e.g. 2016) |
| *Metadata Sheet* **`Language`** | `language` | `exams` | `language` | e.g. English/Hindi |

---

## 5. Quick Start & Installation

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Configure Environment Variables
Copy `.env.example` to `.env` and verify database credentials:
```env
PORT=4000
NODE_ENV=development
DATABASE_URL=postgresql://postgres:12345@localhost:5432/question_bank_db
FRONTEND_ORIGIN=http://localhost:5173,http://localhost:3000
ADMIN_API_KEY=vsk_admin_secret_key_2026
MAX_UPLOAD_MB=5
```

### Step 3: Run Database Migrations
This script connects to PostgreSQL, creates `question_bank_db` if it does not exist, and applies all schema tables and indexes:
```bash
npm run migrate
```

### Step 4: Generate Reference Excel Template
Generates the official 3-sheet `CGTET2016_Minimal_Question_Upload.xlsx` template with sample questions in `fixtures/`:
```bash
npm run generate-template
```

### Step 5: Start Development Server
```bash
npm run dev
```
Server starts on `http://localhost:4000`.

### Step 6: Run Automated Integration Tests
Runs the full Jest suite (22 tests covering validation, authentication, transactions, unicode, and security):
```bash
npm test
```

---

## 6. API Reference & Examples

### A. Health Check
```http
GET /api/health
```
**Response (200 OK):**
```json
{
  "success": true,
  "message": "Service is healthy",
  "data": {
    "status": "UP",
    "service": "Question Bank Management Backend",
    "environment": "development",
    "database": {
      "connected": true,
      "databaseName": "question_bank_db",
      "serverTime": "2026-11-02T06:01:14.398Z"
    }
  }
}
```

---

### B. Download Excel Reference Template
```http
GET /api/question-imports/template
```
Downloads `CGTET2016_Minimal_Question_Upload.xlsx`.

---

### C. Validate Excel File (Dry-Run Preview)
```http
POST /api/question-imports/validate
Content-Type: multipart/form-data
```
**Form Fields:**
- `file`: `CGTET2016_Minimal_Question_Upload.xlsx`
- `exam_name` *(optional)*: `CGTET`
- `year` *(optional)*: `2016`

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Excel file validated successfully",
  "data": {
    "metadata": {
      "exam_name": "CGTET",
      "year": 2016,
      "language": "English/Hindi",
      "source_file": "CGTET2016_Minimal_Question_Upload.xlsx"
    },
    "isMetadataValid": true,
    "summary": {
      "totalRows": 3,
      "validRows": 3,
      "invalidRows": 0,
      "warningRows": 0,
      "inWorkbookDuplicates": 0,
      "databaseDuplicates": 0,
      "isValidForStrictImport": true
    },
    "warnings": [],
    "duplicateWarnings": [],
    "invalidRows": [],
    "preview": [
      {
        "excelRowNumber": 2,
        "question_no": 1,
        "subject": "Child Development and Pedagogy",
        "question_en": "What will be your effort for quality based inclusive education for all?",
        "question_hi": "सभी बच्चों को गुणवत्तापूर्ण समावेशी शिक्षा प्रदान करने के लिये आपका प्रयास होगा :",
        "correct_answer": "A"
      }
    ]
  }
}
```

---

### D. Import Questions (Transactional)
```http
POST /api/question-imports
Headers:
  x-api-key: vsk_admin_secret_key_2026
Content-Type: multipart/form-data
```
**Form Fields:**
- `file`: `[binary .xlsx file]`
- `mode`: `strict` (or `partial`)
- `duplicate_policy`: `reject_duplicates` (or `skip_existing` / `replace_exam`)
- `confirm_replace`: `true` *(required only if duplicate_policy=replace_exam)*

**Response (201 Created):**
```json
{
  "success": true,
  "message": "Import completed with status: completed",
  "data": {
    "importJobId": 1,
    "examId": 1,
    "examName": "CGTET",
    "examYear": 2016,
    "status": "completed",
    "mode": "strict",
    "duplicate_policy": "reject_duplicates",
    "totalRows": 3,
    "importedQuestions": 3,
    "rejectedRows": 0,
    "skippedRows": 0,
    "errors": null
  }
}
```

---

### E. List Questions (Student / Practice-Test Endpoint)
```http
GET /api/questions?examId=1&page=1&limit=10
```
*Notice that `is_correct` is omitted completely for student test integrity.*

**Response (200 OK):**
```json
{
  "success": true,
  "message": "Questions retrieved",
  "data": [
    {
      "id": 1,
      "exam_id": 1,
      "exam_name": "CGTET",
      "exam_year": 2016,
      "subject_id": 1,
      "subject_name": "Child Development and Pedagogy",
      "question_number": 1,
      "question_text_en": "What will be your effort for quality based inclusive education for all?",
      "question_text_hi": "सभी बच्चों को गुणवत्तापूर्ण समावेशी शिक्षा प्रदान करने के लिये आपका प्रयास होगा :",
      "options": [
        {
          "id": 1,
          "question_id": 1,
          "option_key": "A",
          "option_text_en": "Child-centered relevant and justified process of learning in social context.",
          "option_text_hi": "बाल-केन्द्रित सामाजिक रूप से प्रासंगिक और न्यायोचित सीखने की प्रक्रिया प्रदान करना।"
        },
        {
          "id": 2,
          "question_id": 1,
          "option_key": "B",
          "option_text_en": "Sensitivity towards all the needs of the children.",
          "option_text_hi": "बच्चों की सभी आवश्यकताओं की पूर्ति करना।"
        }
      ]
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 3,
    "totalPages": 1
  }
}
```

---

### F. Get Answer Key (Admin Only)
```http
GET /api/questions/1/answer-key
Headers:
  x-api-key: vsk_admin_secret_key_2026
```
**Response (200 OK):**
```json
{
  "success": true,
  "message": "Answer key retrieved successfully",
  "data": {
    "questionId": 1,
    "questionNumber": 1,
    "subject": "Child Development and Pedagogy",
    "exam": "CGTET",
    "correctOptionKey": "A",
    "correctOption": {
      "id": 1,
      "question_id": 1,
      "option_key": "A",
      "option_text_en": "Child-centered relevant and justified process of learning in social context.",
      "option_text_hi": "बाल-केन्द्रित सामाजिक रूप से प्रासंगिक और न्यायोचित सीखने की प्रक्रिया प्रदान करना।",
      "is_correct": true
    }
  }
}
```

---

### G. List Exams & Question Statistics
```http
GET /api/exams
```
**Response (200 OK):**
```json
{
  "success": true,
  "message": "Exams retrieved successfully",
  "data": [
    {
      "id": 1,
      "name": "CGTET",
      "year": 2016,
      "language": "English/Hindi",
      "source_file": "CGTET2016_Minimal_Question_Upload.xlsx",
      "total_questions": 3,
      "total_subjects": 2
    }
  ]
}
```

---

### H. Delete Exam (Admin Protected)
```http
DELETE /api/exams/1?confirm=true
Headers:
  x-api-key: vsk_admin_secret_key_2026
```
**Response (200 OK):**
```json
{
  "success": true,
  "message": "Exam \"CGTET\" (2016) and all related questions deleted successfully.",
  "data": {
    "id": 1,
    "name": "CGTET",
    "year": 2016
  }
}
```

---

## 7. License
Developed for the Chhattisgarh State School Education & VSK Assessment Platform.
