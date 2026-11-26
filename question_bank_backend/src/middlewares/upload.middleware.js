const multer = require('multer');
const path = require('path');

const MAX_UPLOAD_MB = parseInt(process.env.MAX_UPLOAD_MB || '5', 10);
const MAX_FILE_SIZE = MAX_UPLOAD_MB * 1024 * 1024;

// Use memory storage for fast, clean in-memory workbook processing
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedExts = ['.xlsx'];
  const allowedMimes = [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/octet-stream' // sometimes sent by curl/custom clients
  ];

  if (!allowedExts.includes(ext)) {
    return cb(new Error('Invalid file type. Only Excel files (.xlsx) are permitted.'));
  }

  cb(null, true);
};

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
  },
  fileFilter,
});

module.exports = upload;
