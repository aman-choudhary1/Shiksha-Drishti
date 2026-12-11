/**
 * School Marks Report: one school's real previous-year marks (examMarksPY)
 * from the UDISE+ student register, analysed for its principal.
 *
 *   register 2026-27 (udise_sync.students,     year_id 13) -> 2025-26 exam marks
 *   register 2025-26 (udise_sync.student_2526, year_id 12) -> 2024-25 exam marks
 *
 * Read live from staging: the school's rows come by index (udise_sch_code),
 * and the same students' marks a year earlier by index (student_pen). A
 * school has at most a few thousand students, so the analysis runs in Node.
 * Block / district / state averages come from the Student Insights snapshot
 * (sd_si_cube), so they match the state admin's numbers.
 *
 * examMarksPY is a % of 100. Only values above 0 and up to 100 are marks:
 * 999 = new admission (no exam here last year), 0 = not entered, blank = missing.
 */
const pool = require('../config/db');
const { udiseLivePool } = require('../config/udiseDb');

const REGISTERS = {
  '2026-27': { table: 'students', yearId: '13', exam: '2025-26', prev: '2025-26' },
  '2025-26': { table: 'student_2526', yearId: '12', exam: '2024-25', prev: null },
};
const PREV_TABLE = { '2025-26': { table: 'student_2526', yearId: '12' } };

const CACHE_TTL_MS = 15 * 60 * 1000;
const cache = new Map();

const GENDER = { 1: 'Boys', 2: 'Girls', 3: 'Transgender' };
const CATEGORY = { 1: 'General', 2: 'SC', 3: 'ST', 4: 'OBC' };
const BANDS = [
  { key: 1, label: 'Below 33%', min: 0, max: 33 },
  { key: 2, label: '33–45%', min: 33, max: 45 },
  { key: 3, label: '45–60%', min: 45, max: 60 },
  { key: 4, label: '60–75%', min: 60, max: 75 },
  { key: 5, label: '75–90%', min: 75, max: 90 },
  { key: 6, label: '90% and above', min: 90, max: 101 },
];
const ATTENDANCE = [
  { label: 'Under 100 days', min: 1, max: 100 },
  { label: '100–149 days', min: 100, max: 150 },
  { label: '150–199 days', min: 150, max: 200 },
  { label: '200 days or more', min: 200, max: 367 },
];
// A change smaller than this (in marks) counts as "about the same".
const SAME_BAND = 3;
const BIG_CHANGE = 10;

class ReportError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const r1 = (v) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10) / 10);
const pct = (a, b) => (b ? r1((a / b) * 100) : 0);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function classLabel(c) {
  const n = Number(c);
  if (n < 0) return `Balvatika ${n + 4}`;
  return `Class ${n}`;
}
const classOrder = (c) => Number(c);

// examMarksPY -> { marks } | { code: 'new' | 'zero' | 'blank' }
function parseMarks(raw) {
  const s = String(raw ?? '').trim();
  if (!/^[0-9]+(\.[0-9]+)?$/.test(s)) return { code: 'blank' };
  const v = Number(s);
  if (v === 999) return { code: 'new' };
  if (v === 0) return { code: 'zero' };
  if (v > 100) return { code: 'blank' };
  return { marks: v };
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * The three groups the principal asked for: top 5%, below the average, and
 * everyone in between. Top 5% = the highest-scoring ceil(5%) of students,
 * ties at the cut-off included (always at least one student).
 */
function groupStats(list) {
  const marks = list.map((s) => s.marks).sort((a, b) => a - b);
  const n = marks.length;
  if (!n) return null;
  const avg = mean(marks);
  const topCount = Math.max(1, Math.ceil(n * 0.05));
  const cutoff = marks[n - topCount];
  const groupOf = (m) => (m >= cutoff ? 'top' : m < avg ? 'below' : 'middle');
  const groups = { top: [], middle: [], below: [] };
  for (const m of marks) groups[groupOf(m)].push(m);
  const describe = (xs) => ({
    count: xs.length,
    pct: pct(xs.length, n),
    avg: r1(mean(xs)),
    min: xs.length ? r1(xs[0]) : null,
    max: xs.length ? r1(xs[xs.length - 1]) : null,
  });
  return {
    n,
    avg: r1(avg),
    median: r1(quantile(marks, 0.5)),
    max: r1(marks[n - 1]),
    min: r1(marks[0]),
    cutoff: r1(cutoff),
    below33: marks.filter((m) => m < 33).length,
    above75: marks.filter((m) => m >= 75).length,
    groups: { top: describe(groups.top), middle: describe(groups.middle), below: describe(groups.below) },
    groupOf,
  };
}

async function fetchRegister(udise, reg) {
  const { rows } = await udiseLivePool.query(
    `SELECT id::text AS id, student_pen AS pen, student_name AS name, gender AS g, social_category AS cat,
            class AS cls, section AS sec, extra->>'examMarksPY' AS mk, extra->>'attendencePy' AS att,
            extra->>'classPY' AS cpy, extra->>'cwsnYn' AS cwsn
     FROM public.${reg.table}
     WHERE udise_sch_code = $1 AND year_id = $2 AND enrollment_status = '1'
       AND class ~ '^-?[0-9]+$'`,
    [udise, reg.yearId]
  );
  return rows;
}

// The same students' marks one register earlier, matched by PEN. Most were in
// this same school last year, so that school's rows come first in one index
// scan; only students who joined from elsewhere are then looked up by PEN.
async function fetchPreviousMarks(udise, pens, prevKey) {
  const prev = PREV_TABLE[prevKey];
  if (!prev || !pens.length) return new Map();
  const out = new Map();
  const keep = (rows) => { for (const r of rows) if (r.pen && !out.has(r.pen)) out.set(r.pen, r); };
  const wanted = new Set(pens);
  const same = await udiseLivePool.query(
    `SELECT student_pen AS pen, extra->>'examMarksPY' AS mk
     FROM public.${prev.table}
     WHERE udise_sch_code = $1 AND year_id = $2 AND student_pen IS NOT NULL`,
    [udise, prev.yearId]
  );
  keep(same.rows.filter((r) => wanted.has(r.pen)));
  const rest = pens.filter((p) => !out.has(p));
  if (rest.length) {
    const other = await udiseLivePool.query(
      `SELECT student_pen AS pen, extra->>'examMarksPY' AS mk
       FROM public.${prev.table}
       WHERE student_pen = ANY($1::text[]) AND year_id = $2`,
      [rest, prev.yearId]
    );
    keep(other.rows);
  }
  return out;
}

// School / block / district / state average marks per class, from the snapshot.
async function areaAverages(year, blockCd, districtCd) {
  const { rows } = await pool.query(
    `SELECT class,
            sum(marks_sum) FILTER (WHERE block_cd = $2)::float AS bs, sum(marks_cnt) FILTER (WHERE block_cd = $2)::float AS bc,
            sum(marks_sum) FILTER (WHERE district_cd = $3)::float AS ds, sum(marks_cnt) FILTER (WHERE district_cd = $3)::float AS dc,
            sum(marks_sum)::float AS ss, sum(marks_cnt)::float AS sc
     FROM sd_si_cube
     WHERE year = $1 AND status = '1'
     GROUP BY class`,
    [year, blockCd, districtCd]
  ).catch(() => ({ rows: [] }));
  const byClass = {};
  const tot = { bs: 0, bc: 0, ds: 0, dc: 0, ss: 0, sc: 0 };
  for (const r of rows) {
    byClass[r.class] = {
      block: r.bc ? r1(r.bs / r.bc) : null,
      district: r.dc ? r1(r.ds / r.dc) : null,
      state: r.sc ? r1(r.ss / r.sc) : null,
    };
    for (const k of Object.keys(tot)) tot[k] += Number(r[k]) || 0;
  }
  return {
    byClass,
    overall: {
      block: tot.bc ? r1(tot.bs / tot.bc) : null,
      district: tot.dc ? r1(tot.ds / tot.dc) : null,
      state: tot.sc ? r1(tot.ss / tot.sc) : null,
    },
  };
}

function breakdown(students, keyOf, labels) {
  const by = new Map();
  for (const s of students) {
    const k = keyOf(s);
    if (!labels[k]) continue;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(s);
  }
  return [...by.entries()].map(([k, list]) => {
    const marks = list.map((s) => s.marks);
    return {
      key: k,
      label: labels[k],
      count: list.length,
      avg: r1(mean(marks)),
      below33Pct: pct(marks.filter((m) => m < 33).length, list.length),
      above75Pct: pct(marks.filter((m) => m >= 75).length, list.length),
      topCount: list.filter((s) => s.group === 'top').length,
    };
  }).sort((a, b) => b.count - a.count);
}

async function build(udise, year) {
  const reg = REGISTERS[year];
  const school = (await pool.query(
    `SELECT udise_code, school_name, block_cd, block_name, district_cd, district_name, cluster_name
     FROM sd_schools WHERE udise_code = $1`,
    [udise]
  )).rows[0];
  if (!school) throw new ReportError(404, 'School not found');

  const rows = await fetchRegister(String(udise), reg);
  const prevByPen = reg.prev
    ? await fetchPreviousMarks(String(udise), [...new Set(rows.map((r) => r.pen).filter(Boolean))], reg.prev)
    : new Map();

  const coverage = { total: rows.length, recorded: 0, newAdmission: 0, notEntered: 0, missing: 0 };
  const students = [];
  for (const r of rows) {
    const p = parseMarks(r.mk);
    if (p.code === 'new') coverage.newAdmission += 1;
    else if (p.code === 'zero') coverage.notEntered += 1;
    else if (p.code === 'blank') coverage.missing += 1;
    if (p.marks == null) continue;
    coverage.recorded += 1;
    const prevRow = r.pen ? prevByPen.get(r.pen) : null;
    const prev = prevRow ? parseMarks(prevRow.mk).marks ?? null : null;
    const att = /^[0-9]+$/.test(String(r.att || '')) ? Number(r.att) : null;
    students.push({
      id: r.id,
      pen: r.pen || null,
      name: (r.name || '').trim() || '—',
      cls: String(r.cls),
      sec: r.sec || '',
      g: String(r.g || ''),
      cat: String(r.cat || ''),
      marks: p.marks,
      prev,
      att: att && att <= 366 ? att : null,
      repeater: r.cpy != null && String(r.cpy) === String(r.cls),
      cwsn: r.cwsn === '1',
    });
  }
  coverage.recordedPct = pct(coverage.recorded, coverage.total);

  const overall = groupStats(students);
  const area = await areaAverages(year, school.block_cd, school.district_cd);

  if (overall) for (const s of students) s.group = overall.groupOf(s.marks);

  // Class-wise: groups are relative to each class (its own average and top 5%).
  const classes = [...new Set(students.map((s) => s.cls))].sort((a, b) => classOrder(a) - classOrder(b));
  const byClass = classes.map((c) => {
    const list = students.filter((s) => s.cls === c);
    const g = groupStats(list);
    for (const s of list) s.classGroup = g.groupOf(s.marks);
    const withPrev = list.filter((s) => s.prev != null);
    return {
      cls: c,
      label: classLabel(c),
      count: list.length,
      avg: g.avg,
      median: g.median,
      max: g.max,
      min: g.min,
      cutoff: g.cutoff,
      below33: g.below33,
      groups: g.groups,
      area: area.byClass[c] || null,
      growth: withPrev.length ? r1(mean(withPrev.map((s) => s.marks - s.prev))) : null,
      growthN: withPrev.length,
    };
  });

  const bands = BANDS.map((b) => {
    const count = students.filter((s) => s.marks >= b.min && s.marks < b.max).length;
    return { key: b.key, label: b.label, count, pct: pct(count, students.length) };
  });

  // Same students a year earlier.
  let growth = null;
  if (reg.prev) {
    const matched = students.filter((s) => s.prev != null);
    const diff = matched.map((s) => s.marks - s.prev);
    growth = {
      prevExam: PREV_TABLE[reg.prev] ? REGISTERS[reg.prev].exam : null,
      matched: matched.length,
      prevAvg: r1(mean(matched.map((s) => s.prev))),
      nowAvg: r1(mean(matched.map((s) => s.marks))),
      improved: diff.filter((d) => d >= SAME_BAND).length,
      same: diff.filter((d) => Math.abs(d) < SAME_BAND).length,
      declined: diff.filter((d) => d <= -SAME_BAND).length,
      bigGain: diff.filter((d) => d >= BIG_CHANGE).length,
      bigFall: diff.filter((d) => d <= -BIG_CHANGE).length,
      stuckBelow33: matched.filter((s) => s.marks < 33 && s.prev < 33).length,
      newAdmissionsWithoutPrev: students.length - matched.length,
    };
  }

  const attendance = ATTENDANCE.map((b) => {
    const list = students.filter((s) => s.att != null && s.att >= b.min && s.att < b.max);
    return { label: b.label, count: list.length, avg: r1(mean(list.map((s) => s.marks))) };
  });

  const repeaters = students.filter((s) => s.repeater);
  const others = students.filter((s) => !s.repeater);

  return {
    school: {
      udise: String(school.udise_code),
      name: school.school_name,
      block: school.block_name,
      district: school.district_name,
      cluster: school.cluster_name,
    },
    year,
    exam: reg.exam,
    years: Object.keys(REGISTERS),
    coverage,
    overall: overall && { ...overall, groupOf: undefined },
    benchmark: { school: overall ? overall.avg : null, ...area.overall },
    byClass,
    bands,
    byGender: breakdown(students, (s) => s.g, GENDER),
    byCategory: breakdown(students, (s) => s.cat, CATEGORY),
    attendance,
    repeaters: { count: repeaters.length, avg: r1(mean(repeaters.map((s) => s.marks))), othersAvg: r1(mean(others.map((s) => s.marks))) },
    cwsn: { count: students.filter((s) => s.cwsn).length, avg: r1(mean(students.filter((s) => s.cwsn).map((s) => s.marks))) },
    growth,
    // One row per student with marks, for the lists on the page. Arrays, not
    // objects: a large school has ~6,000 students and the API is not gzipped.
    studentCols: ['name', 'cls', 'sec', 'marks', 'prev', 'group', 'classGroup', 'id'],
    students: students
      .sort((a, b) => b.marks - a.marks)
      .map((s) => [s.name, s.cls, s.sec, r1(s.marks), s.prev == null ? null : r1(s.prev), s.group, s.classGroup, s.id]),
    generatedAt: new Date().toISOString(),
  };
}

async function schoolReport(udise, year = '2026-27') {
  if (!udiseLivePool) throw new ReportError(503, 'The UDISE student register is not connected on this server.');
  if (!REGISTERS[year]) throw new ReportError(400, 'Unknown year');
  if (!/^\d{11}$/.test(String(udise || ''))) throw new ReportError(400, 'A valid 11-digit school UDISE code is required');

  const key = `${udise}|${year}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  const data = await build(String(udise), year);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), data });
  return data;
}

module.exports = { schoolReport, ReportError, REGISTERS, parseMarks, classLabel };
