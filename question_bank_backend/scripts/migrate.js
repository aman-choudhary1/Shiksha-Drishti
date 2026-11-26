require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, Pool } = require('pg');

async function ensureDatabaseExists() {
  const targetDb = process.env.DB_NAME || 'question_bank_db';
  const user = process.env.DB_USER || 'postgres';
  const password = process.env.DB_PASSWORD || '12345';
  const host = process.env.DB_HOST || 'localhost';
  const port = parseInt(process.env.DB_PORT || '5432', 10);

  // Connect to default 'postgres' database to check/create target database
  const maintenanceClient = new Client({
    user,
    password,
    host,
    port,
    database: 'postgres',
  });

  try {
    await maintenanceClient.connect();
    const res = await maintenanceClient.query(
      `SELECT 1 FROM pg_database WHERE datname = $1`,
      [targetDb]
    );

    if (res.rowCount === 0) {
      console.log(`Database "${targetDb}" does not exist. Creating...`);
      // Escape identifier safely
      await maintenanceClient.query(`CREATE DATABASE "${targetDb}"`);
      console.log(`Database "${targetDb}" created successfully.`);
    } else {
      console.log(`Database "${targetDb}" already exists.`);
    }
  } catch (err) {
    console.warn(`Warning checking/creating database: ${err.message}`);
  } finally {
    await maintenanceClient.end().catch(() => {});
  }
}

async function runMigrations() {
  await ensureDatabaseExists();

  const connectionString = process.env.DATABASE_URL;
  const poolConfig = connectionString
    ? { connectionString }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        database: process.env.DB_NAME || 'question_bank_db',
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || '12345',
      };

  const pool = new Pool(poolConfig);
  const client = await pool.connect();

  try {
    console.log('Running database migrations...');
    const migrationFilePath = path.join(__dirname, '../migrations/001_init_schema.sql');
    const sql = fs.readFileSync(migrationFilePath, 'utf8');

    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('Migrations executed successfully.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  runMigrations().then(() => {
    console.log('Migration process completed.');
    process.exit(0);
  });
}

module.exports = { runMigrations, ensureDatabaseExists };
