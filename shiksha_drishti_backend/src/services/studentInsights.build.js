/**
 * Student Insights snapshot builder.
 *
 * Reads the two UDISE student registers on the staging server (read-only) and
 * stores small pre-aggregated tables in the Shiksha Drishti database, so the
 * dashboard never scans the 6-8M row registers on a page load.
 *
 *   2025-26 = udise_sync.student_2526  WHERE year_id = '12'
 *   2026-27 = udise_sync.students      WHERE year_id = '13'
 * Both tables also keep a few older year_id rows (students whose record was
 * never moved forward); those are counted in meta but not analysed.
 *
 * district_cd / block_cd are empty in the source, so both are derived from the
 * school's UDISE code: first 4 digits = district, first 6 = block.
 *
 * Local tables (all replaced together on each build):
 *   sd_si_cube        year x block x class x gender x category x status, with indicator counts
 *   sd_si_school      year x school, enrolment and key counts
 *   sd_si_transition  2025-26 student -> what happened to them in 2026-27 (matched by PEN)
 *   sd_si_flow        district -> district movement of matched students
 *   sd_si_geo         district and block names
 *   sd_si_school_info school name / management / location
 *   sd_si_meta        one row per build
 */
const pool = require('../config/db');
const { udisePool } = require('../config/udiseDb');

const YEARS = [
  { key: '2025-26', table: 'student_2526', yearId: '12', refDate: '2025-09-30' },
  { key: '2026-27', table: 'students', yearId: '13', refDate: '2026-09-30' },
];

// Indicator counts kept on every cube / school row. Each condition becomes a
// boolean column in the scan CTE, so only small values (never the big `extra`
// jsonb) reach the aggregate. Columns available: e (extra), cls, st, g, dob,
// student_pen, mobile1.
const METRICS = {
  n: 'TRUE',
  active: "st = '1'",
  girls: "g = '2'",
  cwsn: "e->>'cwsnYn' = '1'",
  ews: "e->>'ewsYn' = '1'",
  bpl: "e->>'isBplYn' = '1'",
  new_adm: "e->>'classPY' = '99'",
  repeater: "e->>'classPY' = cls",
  res_known: "e->>'examResultPy' IN ('1','2','3','4','8')",
  res_pass: "e->>'examResultPy' = '1'",
  apaar: "e->>'apaarIDStatus' = '1'",
  aadhaar: "e->>'isUUIDVerified' = '1'",
  pen: "coalesce(student_pen, '') <> ''",
  mobile: "mobile1 ~ '^[6-9][0-9]{9}$'",
  digital: "e->>'digitalDeviceCapableYn' = '1'",
  scholarship: "(e->>'stateSchlrshpYn' = '1' OR e->>'centrlSchlrshpYn' = '1')",
  gifted: "e->>'isGiftedChild' = '1'",
  oosc: "e->>'ooscYn' = '1'",
  moi_hindi: "e->>'moi' = '4'",
  moi_english: "e->>'moi' = '19'",
  // 2+ years older than the age for the class (class 1 = age 6)
  overage: "dob IS NOT NULL AND (CASE WHEN cls ~ '^[0-9]+$' THEN cls::int END) BETWEEN 1 AND 12 AND date_part('year', age(:ref::date, dob)) >= (CASE WHEN cls ~ '^[0-9]+$' THEN cls::int END) + 7",
  att_cnt: 'att > 0',
  marks_cnt: 'marks > 0',
};
const SUMS = { att_sum: 'att', marks_sum: 'marks' };
const METRIC_COLS = [...Object.keys(METRICS), ...Object.keys(SUMS)];

const numExpr = (x, max) =>
  `CASE WHEN ${x} ~ '^[0-9]+(\\.[0-9]+)?$' AND (${x})::numeric <= ${max} THEN (${x})::numeric END`;

const CLS = "CASE WHEN class ~ '^-?[0-9]+$' THEN class ELSE 'X' END";
const GEN = "CASE WHEN gender IN ('1','2','3') THEN gender ELSE '0' END";
const CAT = "CASE WHEN social_category IN ('1','2','3','4') THEN social_category ELSE '0' END";
const STA = "CASE WHEN enrollment_status IN ('1','2','3','4','5') THEN enrollment_status ELSE '0' END";

// Aggregate one year's register. `by` is the GROUP BY list: the cube
// (block x class x gender x category x status) or one row per school.
function yearSql({ table, yearId, refDate }, by) {
  const aggs = [
    'count(*)::int AS n',
    ...Object.entries(METRICS)
      .filter(([k]) => k !== 'n')
      .map(([k, cond]) => `count(*) FILTER (WHERE ${cond.replace(':ref', `'${refDate}'`)})::int AS ${k}`),
    ...Object.entries(SUMS).map(([k, x]) => `coalesce(sum(${x}), 0)::bigint AS ${k}`),
  ].join(',\n        ');
  const dims = by === 'school' ? 'sch, blk' : 'blk, cls, g, cat, st';
  return `
    SELECT ${dims},
        ${aggs}
    FROM (
      SELECT udise_sch_code AS sch, left(udise_sch_code, 6) AS blk,
             ${CLS} AS cls, ${GEN} AS g, ${CAT} AS cat, ${STA} AS st,
             extra AS e, student_pen, mobile1, date_of_birth AS dob,
             ${numExpr("extra->>'attendencePy'", 366)} AS att,
             ${numExpr("extra->>'examMarksPY'", 100)} AS marks
      FROM public.${table}
      WHERE year_id = '${yearId}' AND udise_sch_code LIKE '22%'
    ) s
    GROUP BY ${dims}`;
}

// Every 2025-26 student matched by PEN to their 2026-27 record. Hash join, no
// sorts: duplicate PENs are rare (~0.1%) and are counted as they are. A student
// missing from 2026-27 is "pending" if the students table still holds an older
// record for them (progression not done yet), else "not found".
const TRANSITION_SQL = `
  SELECT fblk, fcls, fst, tblk, tcls, g, cat, outcome, move, count(*)::int AS n
  FROM (
    SELECT
      left(a.sch, 6) AS fblk, a.cls AS fcls, a.st AS fst,
      left(b.sch, 6) AS tblk, b.cls AS tcls,
      coalesce(a.g, b.g) AS g, coalesce(a.cat, b.cat) AS cat,
      CASE
        WHEN a.pen IS NULL THEN 'new'
        WHEN b.pen IS NULL THEN CASE WHEN p.pen IS NOT NULL THEN 'pending' ELSE 'not_found' END
        WHEN b.st = '5' OR b.cls = '13' THEN 'completed'
        WHEN a.cls = 'X' OR b.cls = 'X' THEN 'other'
        WHEN b.cls::int > a.cls::int THEN 'promoted'
        WHEN b.cls::int = a.cls::int THEN 'repeated'
        ELSE 'other'
      END AS outcome,
      CASE
        WHEN a.pen IS NULL OR b.pen IS NULL THEN 'na'
        WHEN a.sch = b.sch THEN 'same_school'
        WHEN left(a.sch, 6) = left(b.sch, 6) THEN 'same_block'
        WHEN left(a.sch, 4) = left(b.sch, 4) THEN 'same_district'
        ELSE 'other_district'
      END AS move
    FROM (
      SELECT student_pen AS pen, udise_sch_code AS sch, ${CLS} AS cls, ${GEN} AS g, ${CAT} AS cat, ${STA} AS st
      FROM public.student_2526
      WHERE year_id = '12' AND udise_sch_code LIKE '22%' AND coalesce(student_pen, '') <> ''
    ) a
    FULL JOIN (
      SELECT student_pen AS pen, udise_sch_code AS sch, ${CLS} AS cls, ${GEN} AS g, ${CAT} AS cat, ${STA} AS st
      FROM public.students
      WHERE year_id = '13' AND udise_sch_code LIKE '22%' AND coalesce(student_pen, '') <> ''
    ) b ON a.pen = b.pen
    LEFT JOIN (
      SELECT DISTINCT student_pen AS pen FROM public.students
      WHERE year_id < '13' AND coalesce(student_pen, '') <> ''
    ) p ON b.pen IS NULL AND p.pen = a.pen
  ) j
  GROUP BY fblk, fcls, fst, tblk, tcls, g, cat, outcome, move`;

// Session settings for the staging connection: aggregate in memory, never
// sort the big tables, and cap temp files so a query can never fill the
// server's disk (it fails instead).
async function prepareSession(client) {
  await client.query("SET work_mem = '512MB'");
  await client.query('SET hash_mem_multiplier = 4');
  await client.query('SET max_parallel_workers_per_gather = 0');
  await client.query('SET enable_sort = off');
  try {
    await client.query("SET temp_file_limit = '1GB'");
  } catch (e) {
    // a non-superuser may not change it; the server default then applies
  }
}

const LOCAL_DDL = `
  CREATE TABLE IF NOT EXISTS sd_si_meta (
    id SERIAL PRIMARY KEY,
    status TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ,
    duration_ms INT,
    info JSONB,
    error TEXT
  );
  CREATE TABLE IF NOT EXISTS sd_si_cube (
    year TEXT, district_cd TEXT, block_cd TEXT, class TEXT, gender TEXT, category TEXT, status TEXT,
    ${METRIC_COLS.map((c) => `${c} BIGINT`).join(', ')}
  );
  CREATE TABLE IF NOT EXISTS sd_si_school (
    year TEXT, udise_code TEXT, district_cd TEXT, block_cd TEXT,
    ${METRIC_COLS.map((c) => `${c} BIGINT`).join(', ')}
  );
  CREATE TABLE IF NOT EXISTS sd_si_transition (
    from_block TEXT, from_class TEXT, from_status TEXT, to_block TEXT, to_class TEXT,
    gender TEXT, category TEXT, outcome TEXT, move TEXT, n INT
  );
  CREATE TABLE IF NOT EXISTS sd_si_flow (from_district TEXT, to_district TEXT, n INT);
  CREATE TABLE IF NOT EXISTS sd_si_geo (level TEXT, code TEXT, parent TEXT, name TEXT);
  CREATE TABLE IF NOT EXISTS sd_si_school_info (
    udise_code TEXT PRIMARY KEY, school_name TEXT, management TEXT, category TEXT, location TEXT
  );
  CREATE INDEX IF NOT EXISTS sd_si_cube_idx ON sd_si_cube (year, district_cd, block_cd);
  CREATE INDEX IF NOT EXISTS sd_si_school_idx ON sd_si_school (year, district_cd, block_cd);
  CREATE INDEX IF NOT EXISTS sd_si_tr_idx ON sd_si_transition (from_block, to_block);
`;

async function ensureLocalTables(client = pool) {
  await client.query(LOCAL_DDL);
}

// Insert rows (array of plain objects) in batches through json_populate_recordset.
async function insertRows(client, table, rows) {
  for (let i = 0; i < rows.length; i += 5000) {
    const chunk = rows.slice(i, i + 5000);
    await client.query(
      `INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table}, $1::json)`,
      [JSON.stringify(chunk)],
    );
  }
}

const pick = (r) => Object.fromEntries(METRIC_COLS.map((c) => [c, Number(r[c]) || 0]));

/**
 * Run the full build. `log` receives progress lines. Returns the meta info.
 * Heavy: four full scans on the staging server, typically several minutes.
 */
async function buildSnapshot({ log = console.log } = {}) {
  if (!udisePool) throw new Error('UDISE_DB_* is not configured');
  const t0 = Date.now();
  const info = { years: {} };
  const out = { cube: [], school: [], transition: [], flow: [], geo: [], schoolInfo: [] };

  const src = await udisePool.connect();
  try {
    await prepareSession(src);
    // names
    const geo = await src.query(`
      SELECT 'district' AS level, district_cd AS code, state_cd AS parent, district_name AS name
        FROM udise_districts WHERE state_cd = '22'
      UNION ALL
      SELECT 'block', block_cd, district_cd, block_name FROM udise_blocks WHERE state_cd = '22'`);
    out.geo = geo.rows;

    const schools = await src.query(`
      SELECT DISTINCT ON (udise_code) udise_code, school_name, school_management AS management,
             school_category AS category, location_type AS location
      FROM schools WHERE udise_code LIKE '22%'
      ORDER BY udise_code, updated_at DESC NULLS LAST`);
    out.schoolInfo = schools.rows;
    log(`[SI] names: ${geo.rowCount} districts/blocks, ${schools.rowCount} schools`);

    for (const y of YEARS) {
      const t = Date.now();
      const cube = await src.query(yearSql(y, 'cube'));
      for (const row of cube.rows) {
        out.cube.push({
          year: y.key, district_cd: row.blk.slice(0, 4), block_cd: row.blk, class: row.cls, gender: row.g,
          category: row.cat, status: row.st, ...pick(row),
        });
      }
      const sch = await src.query(yearSql(y, 'school'));
      for (const row of sch.rows) {
        out.school.push({ year: y.key, udise_code: row.sch, district_cd: row.blk.slice(0, 4), block_cd: row.blk, ...pick(row) });
      }
      const other = await src.query(
        `SELECT year_id, count(*)::int AS n FROM public.${y.table} WHERE year_id <> $1 GROUP BY 1 ORDER BY 1`,
        [y.yearId],
      );
      info.years[y.key] = { table: y.table, yearId: y.yearId, ms: Date.now() - t, otherYearRows: other.rows };
      log(`[SI] ${y.key}: ${cube.rowCount} cube rows, ${sch.rowCount} schools in ${Date.now() - t} ms`);
    }

    const t = Date.now();
    const tr = await src.query(TRANSITION_SQL);
    const flows = new Map();
    for (const row of tr.rows) {
      out.transition.push({
        from_block: row.fblk, from_class: row.fcls, from_status: row.fst,
        to_block: row.tblk, to_class: row.tcls, gender: row.g, category: row.cat,
        outcome: row.outcome, move: row.move, n: row.n,
      });
      if (row.fblk && row.tblk) {
        const k = `${row.fblk.slice(0, 4)}>${row.tblk.slice(0, 4)}`;
        flows.set(k, (flows.get(k) || 0) + row.n);
      }
    }
    for (const [k, n] of flows) {
      const [from_district, to_district] = k.split('>');
      out.flow.push({ from_district, to_district, n });
    }
    info.transitionMs = Date.now() - t;
    log(`[SI] transitions: ${tr.rowCount} grouped rows in ${Date.now() - t} ms`);
  } finally {
    src.release();
  }

  // Replace the local snapshot in one transaction so readers never see half of it.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await ensureLocalTables(client);
    await client.query('TRUNCATE sd_si_cube, sd_si_school, sd_si_transition, sd_si_flow, sd_si_geo, sd_si_school_info');
    await insertRows(client, 'sd_si_cube', out.cube);
    await insertRows(client, 'sd_si_school', out.school);
    await insertRows(client, 'sd_si_transition', out.transition);
    await insertRows(client, 'sd_si_flow', out.flow);
    await insertRows(client, 'sd_si_geo', out.geo);
    await insertRows(client, 'sd_si_school_info', out.schoolInfo);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }

  info.rows = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]));
  info.durationMs = Date.now() - t0;
  return info;
}

module.exports = { buildSnapshot, ensureLocalTables, prepareSession, YEARS, METRIC_COLS, yearSql, TRANSITION_SQL };
