/**
 * Block Marks Report: the UDISE+ previous-year marks (examMarksPY) of every
 * active student in a block, for the block officer.
 *
 * Aggregates only. Nothing here reads a student row: everything comes from
 * the Student Insights snapshot (studentInsights.build.js), which already
 * holds counts and sums per block x class x gender x category (sd_si_cube),
 * per school (sd_si_school) and the same students' marks a year apart
 * (sd_si_marks). A school with fewer than MIN_SHOW students with marks gets
 * no average, so a single child's marks can never be read off the page.
 *
 *   register 2026-27 -> 2025-26 exam marks
 *   register 2025-26 -> 2024-25 exam marks
 */
const pool = require('../config/db');
const { ReportError, classLabel } = require('./schoolMarks.service');

const REGISTERS = {
  '2026-27': { exam: '2025-26', prev: '2025-26', prevExam: '2024-25' },
  '2025-26': { exam: '2024-25', prev: null, prevExam: null },
};
const MIN_SHOW = 5; // fewer students with marks than this: no school average
const MIN_RANK = 20; // schools ranked / flagged only with at least this many
const CACHE_TTL_MS = 15 * 60 * 1000;
const cache = new Map();

const GENDER = { 1: 'Boys', 2: 'Girls', 3: 'Transgender' };
const CATEGORY = { 1: 'General', 2: 'SC', 3: 'ST', 4: 'OBC' };
const MANAGEMENT = {
  1: 'Govt', 2: 'Tribal Dept.', 4: 'Govt Aided', 5: 'Private', 6: 'Social Welfare',
  11: 'Other State Govt', 94: 'JNV', 95: 'KV', 97: 'Madrasa', 98: 'Unrecognised',
};
const LOCATION = { 1: 'Rural', 2: 'Urban' };
const BANDS = [
  { key: 1, label: 'Below 33%' }, { key: 2, label: '33–45%' }, { key: 3, label: '45–60%' },
  { key: 4, label: '60–75%' }, { key: 5, label: '75–90%' }, { key: 6, label: '90% and above' },
];

const n = (v) => Number(v) || 0;
const r1 = (v) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10) / 10);
const pct = (a, b) => (n(b) > 0 ? r1((n(a) / n(b)) * 100) : 0);
const avg = (sum, cnt) => (n(cnt) > 0 ? r1(n(sum) / n(cnt)) : null);
const title = (s) => String(s || '').trim().toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

const CUBE_SQL = `
  sum(active) FILTER (WHERE status = '1')::bigint AS active,
  sum(marks_cnt) FILTER (WHERE status = '1')::bigint AS cnt,
  sum(marks_sum) FILTER (WHERE status = '1')::bigint AS sum,
  ${[1, 2, 3, 4, 5, 6].map((b) => `sum(mb${b}) FILTER (WHERE status = '1')::bigint AS b${b}`).join(',\n  ')},
  sum(m999) FILTER (WHERE status = '1')::bigint AS m999,
  sum(mzero) FILTER (WHERE status = '1')::bigint AS mzero,
  sum(mblank) FILTER (WHERE status = '1')::bigint AS mblank`;

function shape(r = {}) {
  const cnt = n(r.cnt);
  const bands = BANDS.map((b) => ({ ...b, count: n(r[`b${b.key}`]), pct: pct(r[`b${b.key}`], cnt) }));
  return {
    active: n(r.active),
    withMarks: cnt,
    avg: avg(r.sum, cnt),
    below33: bands[0].count,
    below33Pct: bands[0].pct,
    above75: bands[4].count + bands[5].count,
    above75Pct: pct(bands[4].count + bands[5].count, cnt),
    above90Pct: bands[5].pct,
    bands,
    newAdmission: n(r.m999),
    notEntered: n(r.mzero),
    blank: n(r.mblank),
  };
}

// One scope (block / district / state) of the cube, grouped by `dim`.
async function cubeBy(year, scopeSql, scopeParams, dim) {
  const params = [year, ...scopeParams];
  const { rows } = await pool.query(
    `SELECT ${dim} AS k, ${CUBE_SQL} FROM sd_si_cube WHERE year = $1${scopeSql} GROUP BY 1`,
    params,
  );
  return Object.fromEntries(rows.map((r) => [String(r.k), shape(r)]));
}

const PROGRESS_SQL = `
  sum(both_cnt)::bigint AS both_cnt, sum(delta_sum) AS delta_sum,
  sum(improved)::bigint AS improved, sum(declined)::bigint AS declined,
  sum(big_gain)::bigint AS big_gain, sum(big_drop)::bigint AS big_drop,
  sum(a_cnt) FILTER (WHERE aband > 0 AND bband > 0)::bigint AS a_cnt,
  sum(a_sum) FILTER (WHERE aband > 0 AND bband > 0) AS a_sum,
  sum(b_cnt) FILTER (WHERE aband > 0 AND bband > 0)::bigint AS b_cnt,
  sum(b_sum) FILTER (WHERE aband > 0 AND bband > 0) AS b_sum`;

function shapeProgress(r = {}) {
  const both = n(r.both_cnt);
  if (!both) return null;
  const improved = n(r.improved);
  const declined = n(r.declined);
  return {
    compared: both,
    prevAvg: avg(r.a_sum, r.a_cnt),
    nowAvg: avg(r.b_sum, r.b_cnt),
    avgChange: r1(n(r.delta_sum) / both),
    improved, improvedPct: pct(improved, both),
    declined, declinedPct: pct(declined, both),
    steady: both - improved - declined, steadyPct: pct(both - improved - declined, both),
    bigGain: n(r.big_gain), bigDrop: n(r.big_drop),
  };
}

async function progressFor(blockCd) {
  const [all, byGender, matrix] = await Promise.all([
    pool.query(`SELECT ${PROGRESS_SQL} FROM sd_si_marks WHERE from_block = $1`, [blockCd]),
    pool.query(`SELECT gender AS k, ${PROGRESS_SQL} FROM sd_si_marks WHERE from_block = $1 GROUP BY 1`, [blockCd]),
    pool.query(
      `SELECT aband, bband, sum(n)::bigint AS n FROM sd_si_marks
       WHERE from_block = $1 AND aband > 0 AND bband > 0 GROUP BY 1, 2`,
      [blockCd],
    ),
  ]);
  const overall = shapeProgress(all.rows[0]);
  if (!overall) return null;
  // Students below 33% in the earlier exam: where did they land a year later?
  const low = matrix.rows.filter((r) => Number(r.aband) === 1);
  const lowTotal = low.reduce((a, r) => a + n(r.n), 0);
  const lowStayed = n(low.find((r) => Number(r.bband) === 1)?.n);
  // Top band (75%+) earlier: how many kept it?
  const high = matrix.rows.filter((r) => Number(r.aband) >= 5);
  const highTotal = high.reduce((a, r) => a + n(r.n), 0);
  const highKept = high.filter((r) => Number(r.bband) >= 5).reduce((a, r) => a + n(r.n), 0);
  return {
    ...overall,
    byGender: byGender.rows
      .filter((r) => GENDER[r.k] && r.k !== '3')
      .map((r) => ({ key: r.k, label: GENDER[r.k], ...shapeProgress(r) }))
      .filter((r) => r.compared),
    lowStart: lowTotal,
    lowCrossed: lowTotal - lowStayed,
    lowCrossedPct: pct(lowTotal - lowStayed, lowTotal),
    highStart: highTotal,
    highKept,
    highKeptPct: pct(highKept, highTotal),
  };
}

async function schoolRows(year, prevYear, blockCd) {
  const { rows } = await pool.query(
    `SELECT s.udise_code, s.active, s.marks_cnt AS cnt, s.marks_sum AS sum, s.mb1 AS b1, s.mb5 AS b5, s.mb6 AS b6,
            s.m999, s.mzero, s.mblank,
            p.marks_cnt AS pcnt, p.marks_sum AS psum,
            i.school_name, i.management, i.location,
            c.cluster_cd, c.cluster_name
     FROM sd_si_school s
     LEFT JOIN sd_si_school p ON p.udise_code = s.udise_code AND p.year = $3
     LEFT JOIN sd_si_school_info i ON i.udise_code = s.udise_code
     LEFT JOIN LATERAL (
       SELECT cluster_cd::text AS cluster_cd, cluster_name FROM sd_schools WHERE udise_code::text = s.udise_code LIMIT 1
     ) c ON TRUE
     WHERE s.year = $1 AND s.block_cd = $2`,
    [year, blockCd, prevYear || ''],
  );
  return rows.map((r) => {
    const cnt = n(r.cnt);
    const show = cnt >= MIN_SHOW;
    const a = show ? avg(r.sum, cnt) : null;
    const pa = prevYear && n(r.pcnt) >= MIN_SHOW ? avg(r.psum, r.pcnt) : null;
    const active = n(r.active);
    return {
      udise: r.udise_code,
      name: title(r.school_name) || r.udise_code,
      cluster: r.cluster_cd || '',
      clusterName: title(r.cluster_name) || 'Not mapped',
      management: MANAGEMENT[r.management] || (r.management ? `Code ${r.management}` : '—'),
      location: LOCATION[r.location] || '—',
      students: active,
      withMarks: cnt,
      coveragePct: Math.min(100, pct(cnt, active)),
      notEntered: n(r.mzero) + n(r.mblank),
      avg: a,
      below33Pct: show ? pct(r.b1, cnt) : null,
      above75Pct: show ? pct(n(r.b5) + n(r.b6), cnt) : null,
      prevAvg: pa,
      change: a != null && pa != null ? r1(a - pa) : null,
      few: !show,
      // kept for the cluster totals, not sent
      _sum: n(r.sum), _b1: n(r.b1), _b75: n(r.b5) + n(r.b6), _psum: n(r.psum), _pcnt: n(r.pcnt),
    };
  });
}

function clusterRows(schools, hasPrev) {
  const by = new Map();
  for (const s of schools) {
    const k = s.cluster || s.clusterName;
    if (!by.has(k)) by.set(k, { code: s.cluster, name: s.clusterName, list: [] });
    by.get(k).list.push(s);
  }
  return [...by.values()].map(({ code, name, list }) => {
    const t = list.reduce((a, s) => ({
      active: a.active + s.students, cnt: a.cnt + s.withMarks, sum: a.sum + s._sum, b1: a.b1 + s._b1, b75: a.b75 + s._b75,
      psum: a.psum + s._psum, pcnt: a.pcnt + s._pcnt,
    }), { active: 0, cnt: 0, sum: 0, b1: 0, b75: 0, psum: 0, pcnt: 0 });
    const a = avg(t.sum, t.cnt);
    const pa = hasPrev ? avg(t.psum, t.pcnt) : null;
    const ranked = list.filter((s) => s.withMarks >= MIN_RANK && s.avg != null);
    return {
      code, name,
      schools: list.length,
      students: t.active,
      withMarks: t.cnt,
      coveragePct: Math.min(100, pct(t.cnt, t.active)),
      avg: a,
      below33Pct: pct(t.b1, t.cnt),
      above75Pct: pct(t.b75, t.cnt),
      prevAvg: pa,
      change: a != null && pa != null ? r1(a - pa) : null,
      weakSchools: ranked.filter((s) => s.avg < 40).length,
      best: ranked.length ? [...ranked].sort((x, y) => y.avg - x.avg)[0].name : null,
    };
  }).sort((x, y) => (y.avg ?? -1) - (x.avg ?? -1));
}

async function build(blockCd, year) {
  const reg = REGISTERS[year];
  const geo = (await pool.query(
    `SELECT b.name AS block, b.parent AS district_cd, d.name AS district
     FROM sd_si_geo b LEFT JOIN sd_si_geo d ON d.level = 'district' AND d.code = b.parent
     WHERE b.level = 'block' AND b.code = $1`,
    [blockCd],
  ).catch(() => ({ rows: [] }))).rows[0];
  const districtCd = geo?.district_cd || (await pool.query(
    'SELECT district_cd FROM sd_si_cube WHERE block_cd = $1 LIMIT 1', [blockCd],
  )).rows[0]?.district_cd;
  if (!districtCd) throw new ReportError(404, 'This block has no students in the UDISE+ snapshot.');

  const B = [' AND block_cd = $2', [blockCd]];
  const D = [' AND district_cd = $2', [districtCd]];
  const S = ['', []];
  const [bAll, dAll, sAll, bCls, dCls, sCls, bGen, dGen, bCat, dCat, prevAll, schools, progress] = await Promise.all([
    cubeBy(year, ...B, "'all'"), cubeBy(year, ...D, "'all'"), cubeBy(year, ...S, "'all'"),
    cubeBy(year, ...B, 'class'), cubeBy(year, ...D, 'class'), cubeBy(year, ...S, 'class'),
    cubeBy(year, ...B, 'gender'), cubeBy(year, ...D, 'gender'),
    cubeBy(year, ...B, 'category'), cubeBy(year, ...D, 'category'),
    reg.prev ? cubeBy(reg.prev, ...B, "'all'") : Promise.resolve(null),
    schoolRows(year, reg.prev, blockCd),
    reg.prev ? progressFor(blockCd) : Promise.resolve(null),
  ]);

  const block = bAll.all || shape();
  const district = dAll.all || shape();
  const state = sAll.all || shape();
  const prev = prevAll?.all || null;

  const classes = Object.keys(bCls)
    .filter((c) => /^-?\d+$/.test(c) && c !== '13' && bCls[c].withMarks > 0)
    .sort((a, b) => Number(a) - Number(b))
    .map((c) => ({
      cls: c,
      label: classLabel(c),
      withMarks: bCls[c].withMarks,
      avg: bCls[c].avg,
      below33Pct: bCls[c].below33Pct,
      above75Pct: bCls[c].above75Pct,
      district: dCls[c]?.avg ?? null,
      state: sCls[c]?.avg ?? null,
      bands: bCls[c].bands,
    }));

  const equity = (b, d, labels) => Object.keys(labels)
    .filter((k) => b[k]?.withMarks)
    .map((k) => ({
      key: k, label: labels[k], withMarks: b[k].withMarks, avg: b[k].avg,
      below33Pct: b[k].below33Pct, above75Pct: b[k].above75Pct, district: d[k]?.avg ?? null,
    }));

  const ranked = schools.filter((s) => s.withMarks >= MIN_RANK && s.avg != null);
  const clusters = clusterRows(schools, !!reg.prev);
  const schoolBands = [
    { label: 'Below 40%', max: 40 }, { label: '40–50%', max: 50 }, { label: '50–60%', max: 60 },
    { label: '60–70%', max: 70 }, { label: '70–80%', max: 80 }, { label: '80% and above', max: Infinity },
  ].map((b) => ({ label: b.label, max: b.max, schools: 0 }));
  for (const s of ranked) schoolBands.find((b) => s.avg < b.max).schools += 1;

  const pendingSchools = schools.filter((s) => s.students >= 10 && s.coveragePct < 50);

  return {
    block: { code: blockCd, name: title(geo?.block) || blockCd, districtCd, district: title(geo?.district) || districtCd },
    year,
    exam: reg.exam,
    prevExam: reg.prevExam,
    years: Object.keys(REGISTERS),
    minShow: MIN_SHOW,
    minRank: MIN_RANK,
    overall: block,
    prev: prev && { avg: prev.avg, below33Pct: prev.below33Pct, above75Pct: prev.above75Pct, withMarks: prev.withMarks },
    benchmark: {
      block: { avg: block.avg, below33Pct: block.below33Pct, above75Pct: block.above75Pct },
      district: { avg: district.avg, below33Pct: district.below33Pct, above75Pct: district.above75Pct },
      state: { avg: state.avg, below33Pct: state.below33Pct, above75Pct: state.above75Pct },
    },
    classes,
    byGender: equity(bGen, dGen, GENDER),
    byCategory: equity(bCat, dCat, CATEGORY),
    progress,
    clusters,
    schoolSummary: {
      total: schools.length,
      ranked: ranked.length,
      below40: ranked.filter((s) => s.avg < 40).length,
      above70: ranked.filter((s) => s.avg >= 70).length,
      highFail: ranked.filter((s) => s.below33Pct >= 25).length,
      improved5: ranked.filter((s) => s.change != null && s.change >= 5).length,
      declined5: ranked.filter((s) => s.change != null && s.change <= -5).length,
      pending: pendingSchools.length,
      pendingStudents: pendingSchools.reduce((a, s) => a + s.students - s.withMarks, 0),
      bands: schoolBands.map(({ max, ...b }) => b),
    },
    schools: schools
      .map(({ _sum, _b1, _b75, _psum, _pcnt, ...s }) => s)
      .sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1)),
    generatedAt: new Date().toISOString(),
  };
}

async function blockReport(blockCd, year = '2026-27') {
  if (!REGISTERS[year]) throw new ReportError(400, 'Unknown year');
  if (!/^\d{6}$/.test(String(blockCd || ''))) throw new ReportError(400, 'A valid 6-digit block code is required');
  const meta = await pool.query(
    "SELECT id, finished_at FROM sd_si_meta WHERE status = 'done' ORDER BY id DESC LIMIT 1",
  ).catch(() => ({ rows: [] }));
  if (!meta.rows[0]) throw new ReportError(503, 'The UDISE+ snapshot has not been built yet. Ask the state admin to refresh Student Insights.');

  const key = `${meta.rows[0].id}|${blockCd}|${year}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  const data = { ...(await build(String(blockCd), year)), snapshotAt: meta.rows[0].finished_at };
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), data });
  return data;
}

module.exports = { blockReport };
