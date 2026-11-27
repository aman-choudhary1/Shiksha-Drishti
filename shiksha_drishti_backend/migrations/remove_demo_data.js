/**
 * remove_demo_data.js
 *
 * Deletes exactly the rows that seed_demo_districts.js inserted (tracked in
 * sd_demo_seed_rows), in foreign-key order, in one transaction.
 * Nothing else is touched.
 *
 * Usage:  node migrations/remove_demo_data.js            (dry run: shows counts)
 *         node migrations/remove_demo_data.js --apply    (deletes)
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const pool = require('../src/config/db');

const BATCH = 'DEMO_SEED_2026_11';
const APPLY = process.argv.includes('--apply');

// Children first.
const ORDER = [
  'sd_question_marks',
  'sd_subject_marks',
  'sd_assessments', // sd_assessment_subjects rows go with it (ON DELETE CASCADE)
  'sd_students',
  'sd_teacher_assignments',
  'sd_users',
];

async function main() {
  const client = await pool.connect();
  try {
    const { rows: [exists] } = await client.query(`SELECT to_regclass('sd_demo_seed_rows') AS t`);
    if (!exists.t) { console.log('No demo data table found; nothing to remove.'); return; }

    const { rows: counts } = await client.query(
      `SELECT tbl, COUNT(*)::int AS n FROM sd_demo_seed_rows WHERE batch = $1 GROUP BY tbl`, [BATCH]);
    if (counts.length === 0) { console.log(`No rows for batch ${BATCH}; nothing to remove.`); return; }
    counts.forEach((c) => console.log(`  ${c.tbl.padEnd(24)} ${c.n}`));

    if (!APPLY) { console.log('\nDry run only. Re-run with --apply to delete these rows.'); return; }

    await client.query('BEGIN');
    for (const tbl of ORDER) {
      const r = await client.query(
        `DELETE FROM ${tbl} WHERE id IN (SELECT row_id FROM sd_demo_seed_rows WHERE batch = $1 AND tbl = $2)`,
        [BATCH, tbl]);
      console.log(`  deleted ${String(r.rowCount).padStart(6)} from ${tbl}`);
    }
    await client.query(`DELETE FROM sd_demo_seed_rows WHERE batch = $1`, [BATCH]);
    await client.query('COMMIT');
    console.log(`✓ Demo batch ${BATCH} removed.`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('✗ Removal failed, nothing was deleted:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
