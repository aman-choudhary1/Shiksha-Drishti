const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { testConnection } = require('./config/db');
const questionImportRoutes = require('./routes/questionImport.routes');
const examRoutes = require('./routes/exam.routes');
const questionRoutes = require('./routes/question.routes');
const { errorHandler, notFoundHandler } = require('./middlewares/error.middleware');
const ApiResponse = require('./utils/apiResponse');

const app = express();

const path = require('path');

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

// Serve static frontend dashboard
app.use(express.static(path.join(__dirname, '../public')));

// CORS configuration
const defaultOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:4000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:4000',
];
const envOrigins = (process.env.FRONTEND_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (such as mobile apps, curl, Postman)
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }

      // Allow any localhost / 127.0.0.1 port in development mode
      if (process.env.NODE_ENV !== 'production') {
        try {
          const parsed = new URL(origin);
          if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
            return callback(null, true);
          }
        } catch (_) {}
      }

      return callback(new Error(`CORS policy violation: Origin ${origin} not permitted.`));
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
    credentials: true,
  })
);

// Body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    const dbStatus = await testConnection();
    return ApiResponse.success(
      res,
      {
        status: 'UP',
        service: 'Question Bank Management Backend',
        environment: process.env.NODE_ENV || 'development',
        frontendAddress: process.env.FRONTEND_URL || (process.env.FRONTEND_ORIGIN ? process.env.FRONTEND_ORIGIN.split(',')[0].trim() : 'http://localhost:5173'),
        database: {
          connected: true,
          databaseName: dbStatus.db,
          serverTime: dbStatus.now,
        },
      },
      'Service is healthy'
    );
  } catch (err) {
    return ApiResponse.error(
      res,
      'Service is degraded: Database connectivity check failed',
      503,
      { error: err.message }
    );
  }
});

// API Routes
app.use('/api/question-imports', questionImportRoutes);
app.use('/api/exams', examRoutes);
app.use('/api/questions', questionRoutes);

// Catch 404
app.use(notFoundHandler);

// Centralized Error Handler
app.use(errorHandler);

module.exports = app;
