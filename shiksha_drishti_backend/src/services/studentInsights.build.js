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
 * district_cd / block_cd are empty in the source. The block is the first 6
 * digits of the school's UDISE code; the district comes from udise_blocks,
 * because schools in the newer districts (MCB, GPM, Sakti, Sarangarh, KCG,
 * MMC) still carry their old district's code prefix.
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

// Bump when the local tables change: an older snapshot is then rebuilt.
const SCHEMA_VERSION = 3;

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
  // previous-year marks (examMarksPY, % of 100) in six bands; 0 / blank = not recorded
  mb1: 'marks > 0 AND marks < 33',
  mb2: 'marks >= 33 AND marks < 45',
  mb3: 'marks >= 45 AND marks < 60',
  mb4: 'marks >= 60 AND marks < 75',
  mb5: 'marks >= 75 AND marks < 90',
  mb6: 'marks >= 90',
  // why marks are missing: 999 = new admission (no exam last year),
  // 0 = not entered (most are marked "pass"), anything else non-numeric = blank
  m999: "e->>'examMarksPY' ~ '^999(\\.0+)?$'",
  mzero: "e->>'examMarksPY' ~ '^0+(\\.0+)?$'",
  mblank: "coalesce(e->>'examMarksPY', '') !~ '^[0-9]+(\\.[0-9]+)?$'",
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

// Kept narrow so the hash join fits in memory (no temp files): marks as real,
// block instead of school, and "not found" also covers the ~0.1% whose
// progression is pending.
// Marks progress: every active 2025-26 student with their 2024-25 marks
// (examMarksPY in the 2025-26 register) and, when found in 2026-27, their
// 2025-26 marks (examMarksPY in the 2026-27 register). Bands as in METRICS.
const BAND = (x) => `CASE WHEN ${x} IS NULL OR ${x} <= 0 THEN 0 WHEN ${x} < 33 THEN 1 WHEN ${x} < 45 THEN 2
  WHEN ${x} < 60 THEN 3 WHEN ${x} < 75 THEN 4 WHEN ${x} < 90 THEN 5 ELSE 6 END`;
const MARKS = (t) => `(${numExpr(`${t}.extra->>'examMarksPY'`, 100)})::real`;
const MARKS_SQL = `
  SELECT fblk, fcls, g, cat, aband, bband, outcome,
    count(*)::int AS n,
    count(am)::int AS a_cnt, coalesce(sum(am), 0)::numeric(14,1) AS a_sum,
    count(bm)::int AS b_cnt, coalesce(sum(bm), 0)::numeric(14,1) AS b_sum,
    count(*) FILTER (WHERE am > 0 AND bm > 0)::int AS both_cnt,
    coalesce(sum(bm - am) FILTER (WHERE am > 0 AND bm > 0), 0)::numeric(14,1) AS delta_sum,
    count(*) FILTER (WHERE am > 0 AND bm > 0 AND bm - am >= 3)::int AS improved,
    count(*) FILTER (WHERE am > 0 AND bm > 0 AND bm - am <= -3)::int AS declined,
    count(*) FILTER (WHERE am > 0 AND bm > 0 AND bm - am >= 10)::int AS big_gain,
    count(*) FILTER (WHERE am > 0 AND bm > 0 AND bm - am <= -10)::int AS big_drop
  FROM (
    SELECT a.blk AS fblk, a.cls AS fcls, a.g, a.cat,
      CASE WHEN a.am > 0 THEN a.am END AS am,
      CASE WHEN b.bm > 0 THEN b.bm END AS bm,
      ${BAND('a.am')} AS aband,
      ${BAND('b.bm')} AS bband,
      CASE
        WHEN b.pen IS NULL THEN 'not_found'
        WHEN b.st = '5' OR b.cls = '13' THEN 'completed'
        WHEN a.cls = 'X' OR b.cls = 'X' THEN 'other'
        WHEN b.cls::int > a.cls::int THEN 'promoted'
        WHEN b.cls::int = a.cls::int THEN 'repeated'
        ELSE 'other'
      END AS outcome
    FROM (
      SELECT x.student_pen AS pen, left(x.udise_sch_code, 6) AS blk, ${CLS.replace(/class/g, 'x.class')} AS cls,
             ${GEN.replace(/gender/g, 'x.gender')} AS g, ${CAT.replace(/social_category/g, 'x.social_category')} AS cat,
             ${MARKS('x')} AS am
      FROM public.student_2526 x
      WHERE x.year_id = '12' AND x.udise_sch_code LIKE '22%' AND x.enrollment_status = '1'
        AND coalesce(x.student_pen, '') <> ''
      OFFSET 0 -- fence: compute the small columns here, so the big extra jsonb never enters the hash
    ) a
    LEFT JOIN (
      SELECT y.student_pen AS pen, ${CLS.replace(/class/g, 'y.class')} AS cls, ${STA.replace(/enrollment_status/g, 'y.enrollment_status')} AS st,
             ${MARKS('y')} AS bm
      FROM public.students y
      WHERE y.year_id = '13' AND y.udise_sch_code LIKE '22%' AND coalesce(y.student_pen, '') <> ''
      OFFSET 0
    ) b ON b.pen = a.pen
  ) j
  GROUP BY fblk, fcls, g, cat, aband, bband, outcome`;
const MARKS_COLS = ['n', 'a_cnt', 'a_sum', 'b_cnt', 'b_sum', 'both_cnt', 'delta_sum', 'improved', 'declined', 'big_gain', 'big_drop'];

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
    from_district TEXT, to_district TEXT, from_block TEXT, from_class TEXT, from_status TEXT, to_block TEXT, to_class TEXT,
    gender TEXT, category TEXT, outcome TEXT, move TEXT, n INT
  );
  CREATE TABLE IF NOT EXISTS sd_si_flow (from_district TEXT, to_district TEXT, n INT);
  CREATE TABLE IF NOT EXISTS sd_si_marks (
    from_district TEXT, from_block TEXT, from_class TEXT, gender TEXT, category TEXT, aband INT, bband INT, outcome TEXT,
    ${MARKS_COLS.map((c) => `${c} NUMERIC`).join(', ')}
  );
  CREATE TABLE IF NOT EXISTS sd_si_geo (level TEXT, code TEXT, parent TEXT, name TEXT);
  CREATE TABLE IF NOT EXISTS sd_si_school_info (
    udise_code TEXT PRIMARY KEY, school_name TEXT, management TEXT, category TEXT, location TEXT
  );
  CREATE INDEX IF NOT EXISTS sd_si_cube_idx ON sd_si_cube (year, district_cd, block_cd);
  CREATE INDEX IF NOT EXISTS sd_si_school_idx ON sd_si_school (year, district_cd, block_cd);
  CREATE INDEX IF NOT EXISTS sd_si_tr_idx ON sd_si_transition (from_block, to_block);
  CREATE INDEX IF NOT EXISTS sd_si_marks_idx ON sd_si_marks (from_block);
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
  const out = { cube: [], school: [], transition: [], flow: [], geo: [], schoolInfo: [], marks: [] };

  const src = await udisePool.connect();
  // A dropped connection to the staging server emits 'error' on the client;
  // without a listener that would crash the whole API process.
  let srcErr = null;
  src.on('error', (e) => { srcErr = e; log(`[SI] staging connection error: ${e.message}`); });
  try {
    await prepareSession(src);
    // names
    const geo = await src.query(`
      SELECT 'district' AS level, district_cd AS code, state_cd AS parent, district_name AS name
        FROM udise_districts WHERE state_cd = '22'
      UNION ALL
      SELECT 'block', block_cd, district_cd, block_name FROM udise_blocks WHERE state_cd = '22'`);
    out.geo = geo.rows;
    const blockDistrict = Object.fromEntries(geo.rows.filter((g) => g.level === 'block').map((g) => [g.code, g.parent]));
    const distOf = (blk) => (blk ? blockDistrict[blk] || blk.slice(0, 4) : null);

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
          year: y.key, district_cd: distOf(row.blk), block_cd: row.blk, class: row.cls, gender: row.g,
          category: row.cat, status: row.st, ...pick(row),
        });
      }
      const sch = await src.query(yearSql(y, 'school'));
      for (const row of sch.rows) {
        out.school.push({ year: y.key, udise_code: row.sch, district_cd: distOf(row.blk), block_cd: row.blk, ...pick(row) });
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
      const fd = distOf(row.fblk);
      const td = distOf(row.tblk);
      // the SQL compared code prefixes; re-check district moves with the real districts
      let { move } = row;
      if (move === 'same_district' || move === 'other_district') move = fd === td ? 'same_district' : 'other_district';
      out.transition.push({
        from_block: row.fblk, from_district: fd, from_class: row.fcls, from_status: row.fst,
        to_block: row.tblk, to_district: td, to_class: row.tcls, gender: row.g, category: row.cat,
        outcome: row.outcome, move, n: row.n,
      });
      if (fd && td && move !== 'na') {
        const k = `${fd}>${td}`;
        flows.set(k, (flows.get(k) || 0) + row.n);
      }
    }
    for (const [k, n] of flows) {
      const [from_district, to_district] = k.split('>');
      out.flow.push({ from_district, to_district, n });
    }
    info.transitionMs = Date.now() - t;
    log(`[SI] transitions: ${tr.rowCount} grouped rows in ${Date.now() - t} ms`);

    const tm = Date.now();
    const mk = await src.query(MARKS_SQL);
    for (const row of mk.rows) {
      out.marks.push({
        from_block: row.fblk, from_district: distOf(row.fblk), from_class: row.fcls, gender: row.g, category: row.cat,
        aband: row.aband, bband: row.bband, outcome: row.outcome,
        ...Object.fromEntries(MARKS_COLS.map((c) => [c, Number(row[c]) || 0])),
      });
    }
    info.marksMs = Date.now() - tm;
    log(`[SI] marks progress: ${mk.rowCount} grouped rows in ${Date.now() - tm} ms`);
  } catch (e) {
    srcErr = srcErr || e;
    throw e;
  } finally {
    // a broken connection is closed instead of going back to the pool
    src.release(srcErr || undefined);
  }

  // Replace the local snapshot in one transaction so readers never see half of it.
  const client = await pool.connect();
  let clientErr = null;
  client.on('error', (e) => { clientErr = e; log(`[SI] local DB connection error: ${e.message}`); });
  try {
    await client.query('BEGIN');
    await client.query('DROP TABLE IF EXISTS sd_si_cube, sd_si_school, sd_si_transition, sd_si_flow, sd_si_geo, sd_si_school_info, sd_si_marks');
    await ensureLocalTables(client);
    await insertRows(client, 'sd_si_cube', out.cube);
    await insertRows(client, 'sd_si_school', out.school);
    await insertRows(client, 'sd_si_transition', out.transition);
    await insertRows(client, 'sd_si_flow', out.flow);
    await insertRows(client, 'sd_si_geo', out.geo);
    await insertRows(client, 'sd_si_school_info', out.schoolInfo);
    await insertRows(client, 'sd_si_marks', out.marks);
    await client.query('COMMIT');
  } catch (e) {
    clientErr = clientErr || e;
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release(clientErr || undefined);
  }

  info.rows = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]));
  info.durationMs = Date.now() - t0;
  info.schemaVersion = SCHEMA_VERSION;
  return info;
}

module.exports = {
  buildSnapshot, ensureLocalTables, prepareSession, YEARS, METRIC_COLS, SCHEMA_VERSION, yearSql, TRANSITION_SQL, MARKS_SQL,
};
