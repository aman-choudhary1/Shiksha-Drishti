const { Pool } = require('pg');

/**
 * Read-only pool for the staging UDISE sync database (udise_sync), which holds
 * the student registers: student_2526 (2025-26) and students (2026-27).
 *
 * Only used by the Student Insights snapshot builder. The queries are full
 * scans of 6-8M rows, so the pool is tiny and every session is read-only.
 * Configured with UDISE_DB_HOST / _PORT / _NAME / _USER / _PASSWORD.
 */
const configured = Boolean(process.env.UDISE_DB_HOST && process.env.UDISE_DB_NAME);

const udisePool = configured
  ? new Pool({
      host: process.env.UDISE_DB_HOST,
      port: Number(process.env.UDISE_DB_PORT) || 5432,
      database: process.env.UDISE_DB_NAME,
      user: process.env.UDISE_DB_USER,
      password: process.env.UDISE_DB_PASSWORD,
      max: 3,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
      application_name: 'shiksha_drishti_student_insights',
      options: '-c default_transaction_read_only=on -c statement_timeout=1800000',
    })
  : null;

if (udisePool) {
  udisePool.on('error', (err) => console.warn('[SD-UdiseDB] pool error:', err.message));
}

// Small pool for live, single-school reads (School Marks Report): index scans
// on udise_sch_code / student_pen that finish in milliseconds. Kept apart from
// udisePool so a long snapshot build never queues a principal's request.
const udiseLivePool = configured
  ? new Pool({
      host: process.env.UDISE_DB_HOST,
      port: Number(process.env.UDISE_DB_PORT) || 5432,
      database: process.env.UDISE_DB_NAME,
      user: process.env.UDISE_DB_USER,
      password: process.env.UDISE_DB_PASSWORD,
      max: 4,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
      keepAlive: true,
      application_name: 'shiksha_drishti_school_marks',
      options: '-c default_transaction_read_only=on -c statement_timeout=45000',
    })
  : null;

if (udiseLivePool) {
  udiseLivePool.on('error', (err) => console.warn('[SD-UdiseDB] live pool error:', err.message));
}

module.exports = { udisePool, udiseLivePool, udiseConfigured: configured };
