/**
 * Student Insights: reports served from the local snapshot tables built by
 * studentInsights.build.js, plus the refresh / nightly schedule.
 */
const pool = require('../config/db');
const { udiseConfigured } = require('../config/udiseDb');
const { buildSnapshot, ensureLocalTables, YEARS, SCHEMA_VERSION } = require('./studentInsights.build');

const YEAR_KEYS = YEARS.map((y) => y.key);
const cache = new Map(); // key -> value, cleared on every new snapshot
let building = null; // promise while a build runs

// ── Labels ────────────────────────────────────────────────────────────────
const CLASS_ORDER = ['-3', '-2', '-1', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'];
const CLASS_LABEL = {
  '-3': 'Balvatika 1', '-2': 'Balvatika 2', '-1': 'Balvatika 3', 13: 'Passed out (12th)',
};
const classLabel = (c) => CLASS_LABEL[c] || (/^\d+$/.test(c) ? `Class ${c}` : 'Unknown');
const GENDER = { 1: 'Boys', 2: 'Girls', 3: 'Transgender', 0: 'Not recorded' };
const CATEGORY = { 1: 'General', 2: 'SC', 3: 'ST', 4: 'OBC', 0: 'Not recorded' };
// Codes 2-4 are not documented in the register; they are shown by code.
const STATUS = {
  1: 'Active (studying)', 2: 'Other status (code 2)', 3: 'Other status (code 3)', 4: 'Other status (code 4)',
  5: 'Completed / passed out', 0: 'Not recorded',
};
const MANAGEMENT = {
  1: 'Govt (Dept. of Education)', 2: 'Tribal Development Dept.', 4: 'Govt Aided', 5: 'Private Unaided',
  6: 'Social Welfare Dept.', 11: 'Other State Govt', 94: 'Jawahar Navodaya Vidyalaya', 95: 'Kendriya Vidyalaya',
  97: 'Madrasa (unrecognised)', 98: 'Unrecognised',
};
const LOCATION = { 1: 'Rural', 2: 'Urban' };
const mgmtLabel = (c) => (c ? MANAGEMENT[c] || `Other (code ${c})` : 'Not recorded');
const locLabel = (c) => LOCATION[c] || 'Not recorded';
const LEVELS = [
  { key: 'pre', label: 'Pre-primary (Balvatika)', classes: ['-3', '-2', '-1'] },
  { key: 'pri', label: 'Primary (1-5)', classes: ['1', '2', '3', '4', '5'] },
  { key: 'upr', label: 'Upper primary (6-8)', classes: ['6', '7', '8'] },
  { key: 'sec', label: 'Secondary (9-10)', classes: ['9', '10'] },
  { key: 'hsec', label: 'Higher secondary (11-12)', classes: ['11', '12'] },
];
const OUTCOME_LABEL = {
  promoted: 'Promoted', repeated: 'Repeated same class', completed: 'Completed class 12',
  pending: 'Progression pending', not_found: 'Not found in 2026-27', other: 'Other / data issue',
};
const MOVE_LABEL = {
  same_school: 'Same school', same_block: 'Changed school, same block',
  same_district: 'Changed block, same district', other_district: 'Moved to another district',
};

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const num = (v) => Number(v) || 0;

// ── Filters ───────────────────────────────────────────────────────────────
// district = 4-digit UDISE district code, block = 6-digit block code. A
// block's district is not its code prefix in the newer districts, so with a
// block the filter uses the block alone.
function scope({ district, block }) {
  const d = /^\d{4}$/.test(district || '') ? district : null;
  const b = /^\d{6}$/.test(block || '') ? block : null;
  return { district: b ? null : d, block: b, view: b ? 'block' : d ? 'district' : 'state' };
}

function where(alias, s, params, { districtCol = 'district_cd', blockCol = 'block_cd' } = {}) {
  const parts = [];
  if (s.block) { params.push(s.block); parts.push(`${alias}${blockCol} = $${params.length}`); }
  else if (s.district) { params.push(s.district); parts.push(`${alias}${districtCol} = $${params.length}`); }
  return parts.length ? ` AND ${parts.join(' AND ')}` : '';
}

// ── Snapshot status / build ─────────────────────────────────────────────────
async function latestMeta() {
  await ensureLocalTables();
  const r = await pool.query(`SELECT * FROM sd_si_meta ORDER BY id DESC LIMIT 5`);
  // a snapshot built by an older version of the builder lacks newer tables
  const done = r.rows.find((m) => m.status === 'done' && Number(m.info?.schemaVersion) === SCHEMA_VERSION) || null;
  return { last: r.rows[0] || null, lastDone: done };
}

async function getStatus() {
  const { last, lastDone } = await latestMeta();
  return {
    configured: udiseConfigured,
    building: Boolean(building),
    ready: Boolean(lastDone),
    builtAt: lastDone?.finished_at || null,
    durationMs: lastDone?.duration_ms || null,
    info: lastDone?.info || null,
    lastError: last && last.status === 'failed' ? { at: last.finished_at, error: last.error } : null,
    years: YEAR_KEYS,
  };
}

function startBuild(reason = 'manual') {
  if (building) return building;
  if (!udiseConfigured) return Promise.reject(new Error('UDISE database is not configured'));
  building = (async () => {
    await ensureLocalTables();
    const lock = await pool.connect();
    lock.on('error', (e) => console.warn('[SI] lock connection error:', e.message));
    let metaId = null;
    try {
      // one build at a time, even with several app processes
      const got = await lock.query('SELECT pg_try_advisory_lock(774411) AS ok');
      if (!got.rows[0].ok) throw new Error('Another build is already running');
      const m = await lock.query(`INSERT INTO sd_si_meta (status, info) VALUES ('running', $1) RETURNING id`, [{ reason }]);
      metaId = m.rows[0].id;
      const t0 = Date.now();
      const info = await buildSnapshot({ log: (l) => console.log(l) });
      await lock.query(
        `UPDATE sd_si_meta SET status = 'done', finished_at = now(), duration_ms = $2, info = $3 WHERE id = $1`,
        [metaId, Date.now() - t0, { reason, ...info }],
      );
      cache.clear();
      console.log(`[SI] snapshot ready in ${Date.now() - t0} ms`);
    } catch (e) {
      console.error('[SI] snapshot build failed:', e.message);
      if (metaId) {
        await lock.query(`UPDATE sd_si_meta SET status = 'failed', finished_at = now(), error = $2 WHERE id = $1`, [metaId, e.message]);
      }
      throw e;
    } finally {
      await lock.query('SELECT pg_advisory_unlock(774411)').catch(() => {});
      lock.release();
      building = null;
    }
  })();
  building.catch(() => {});
  return building;
}

/** Build once at start-up if there is no snapshot, then every night at ~02:30 IST. */
function startScheduler() {
  if (!udiseConfigured) {
    console.log('[SI] UDISE_DB_* not set: Student Insights disabled');
    return;
  }
  setTimeout(async () => {
    try {
      const { lastDone } = await latestMeta();
      if (!lastDone) startBuild('initial').catch(() => {});
    } catch (e) {
      console.warn('[SI] start-up check failed:', e.message);
    }
  }, 30 * 1000).unref();

  let lastRunDay = null;
  setInterval(() => {
    const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
    const day = ist.toISOString().slice(0, 10);
    if (ist.getUTCHours() === 2 && ist.getUTCMinutes() >= 30 && lastRunDay !== day) {
      lastRunDay = day;
      startBuild('nightly').catch(() => {});
    }
  }, 10 * 60 * 1000).unref();
}

async function cached(key, fn) {
  const { lastDone } = await latestMeta();
  if (!lastDone) return null;
  const k = `${lastDone.id}:${key}`;
  if (!cache.has(k)) cache.set(k, await fn());
  return cache.get(k);
}

// ── Shared pieces ──────────────────────────────────────────────────────────
async function geoNames() {
  const r = await pool.query(`SELECT level, code, parent, name FROM sd_si_geo`);
  const districts = {};
  const blocks = {};
  for (const g of r.rows) {
    if (g.level === 'district') districts[g.code] = g.name;
    else blocks[g.code] = { name: g.name, district: g.parent };
  }
  return { districts, blocks };
}

const KPI_SQL = `
  sum(n)::bigint AS total,
  sum(active)::bigint AS active,
  sum(active) FILTER (WHERE gender = '2')::bigint AS girls,
  sum(active) FILTER (WHERE gender = '1')::bigint AS boys,
  sum(active) FILTER (WHERE gender = '3')::bigint AS trans,
  sum(cwsn) FILTER (WHERE status = '1')::bigint AS cwsn,
  sum(ews) FILTER (WHERE status = '1')::bigint AS ews,
  sum(bpl) FILTER (WHERE status = '1')::bigint AS bpl,
  sum(new_adm) FILTER (WHERE status = '1')::bigint AS new_adm,
  sum(repeater) FILTER (WHERE status = '1')::bigint AS repeater,
  sum(res_known) FILTER (WHERE status = '1')::bigint AS res_known,
  sum(res_pass) FILTER (WHERE status = '1')::bigint AS res_pass,
  sum(apaar) FILTER (WHERE status = '1')::bigint AS apaar,
  sum(aadhaar) FILTER (WHERE status = '1')::bigint AS aadhaar,
  sum(pen) FILTER (WHERE status = '1')::bigint AS pen,
  sum(mobile) FILTER (WHERE status = '1')::bigint AS mobile,
  sum(digital) FILTER (WHERE status = '1')::bigint AS digital,
  sum(scholarship) FILTER (WHERE status = '1')::bigint AS scholarship,
  sum(gifted) FILTER (WHERE status = '1')::bigint AS gifted,
  sum(oosc) FILTER (WHERE status = '1')::bigint AS oosc,
  sum(moi_hindi) FILTER (WHERE status = '1')::bigint AS moi_hindi,
  sum(moi_english) FILTER (WHERE status = '1')::bigint AS moi_english,
  sum(overage) FILTER (WHERE status = '1')::bigint AS overage,
  sum(att_sum) FILTER (WHERE status = '1')::bigint AS att_sum,
  sum(att_cnt) FILTER (WHERE status = '1')::bigint AS att_cnt,
  sum(marks_sum) FILTER (WHERE status = '1')::bigint AS marks_sum,
  sum(marks_cnt) FILTER (WHERE status = '1')::bigint AS marks_cnt`;

// Raw counts -> the numbers the page shows. Rates are % of active students.
function shapeKpis(r) {
  const k = Object.fromEntries(Object.entries(r).map(([key, v]) => [key, num(v)]));
  const a = k.active;
  return {
    total: k.total,
    active: a,
    girls: k.girls,
    boys: k.boys,
    trans: k.trans,
    girlsPct: pct(k.girls, a),
    gpi: k.boys > 0 ? Math.round((k.girls / k.boys) * 100) / 100 : 0,
    cwsn: k.cwsn, cwsnPct: pct(k.cwsn, a),
    ews: k.ews, ewsPct: pct(k.ews, a),
    bpl: k.bpl, bplPct: pct(k.bpl, a),
    newAdm: k.new_adm, newAdmPct: pct(k.new_adm, a),
    repeater: k.repeater, repeaterPct: pct(k.repeater, a),
    overage: k.overage, overagePct: pct(k.overage, a),
    prevPassPct: pct(k.res_pass, k.res_known),
    apaar: k.apaar, apaarPct: pct(k.apaar, a),
    aadhaar: k.aadhaar, aadhaarPct: pct(k.aadhaar, a),
    pen: k.pen, penPct: pct(k.pen, a),
    mobile: k.mobile, mobilePct: pct(k.mobile, a),
    digital: k.digital, digitalPct: pct(k.digital, a),
    scholarship: k.scholarship, scholarshipPct: pct(k.scholarship, a),
    gifted: k.gifted,
    oosc: k.oosc,
    moiHindiPct: pct(k.moi_hindi, a),
    moiEnglishPct: pct(k.moi_english, a),
    avgAttendance: k.att_cnt ? Math.round(k.att_sum / k.att_cnt) : 0,
    avgMarks: k.marks_cnt ? Math.round((k.marks_sum / k.marks_cnt) * 10) / 10 : 0,
  };
}

async function yearKpis(year, s) {
  const params = [year];
  const r = await pool.query(`SELECT ${KPI_SQL} FROM sd_si_cube WHERE year = $1${where('', s, params)}`, params);
  return shapeKpis(r.rows[0]);
}

// Per district (state view), per block (district view) or the one block.
async function geoTable(year, s, names) {
  const params = [year];
  const unit = s.district ? 'block_cd' : 'district_cd';
  const r = await pool.query(
    `SELECT ${unit} AS code, ${KPI_SQL} FROM sd_si_cube WHERE year = $1${where('', s, params)} GROUP BY 1`,
    params,
  );
  const sp = [year];
  const schools = await pool.query(
    `SELECT ${unit} AS code, count(*) FILTER (WHERE active > 0)::int AS schools
     FROM sd_si_school WHERE year = $1${where('', s, sp)} GROUP BY 1`,
    sp,
  );
  const sch = Object.fromEntries(schools.rows.map((x) => [x.code, x.schools]));
  return r.rows
    .map((row) => ({
      code: row.code,
      name: s.district ? names.blocks[row.code]?.name || row.code : names.districts[row.code] || row.code,
      schools: sch[row.code] || 0,
      ...shapeKpis(row),
    }))
    .filter((x) => x.active > 0 || x.total > 0)
    .sort((x, y) => y.active - x.active);
}

async function classTable(year, s) {
  const params = [year];
  const r = await pool.query(
    `SELECT class,
       sum(active)::bigint AS active,
       sum(active) FILTER (WHERE gender = '2')::bigint AS girls,
       sum(active) FILTER (WHERE gender = '1')::bigint AS boys,
       sum(repeater) FILTER (WHERE status = '1')::bigint AS repeater,
       sum(new_adm) FILTER (WHERE status = '1')::bigint AS new_adm,
       sum(overage) FILTER (WHERE status = '1')::bigint AS overage,
       sum(cwsn) FILTER (WHERE status = '1')::bigint AS cwsn,
       sum(n)::bigint AS total
     FROM sd_si_cube WHERE year = $1${where('', s, params)} GROUP BY class`,
    params,
  );
  const by = Object.fromEntries(r.rows.map((x) => [x.class, x]));
  return CLASS_ORDER.filter((c) => by[c]).map((c) => {
    const x = by[c];
    const active = num(x.active);
    return {
      class: c,
      label: classLabel(c),
      active,
      total: num(x.total),
      girls: num(x.girls),
      boys: num(x.boys),
      girlsPct: pct(num(x.girls), active),
      repeater: num(x.repeater),
      repeaterPct: pct(num(x.repeater), active),
      newAdm: num(x.new_adm),
      overage: num(x.overage),
      overagePct: pct(num(x.overage), active),
      cwsn: num(x.cwsn),
    };
  });
}

async function dimTable(year, s, col, labels) {
  const params = [year];
  const r = await pool.query(
    `SELECT ${col} AS k, gender, sum(active)::bigint AS active
     FROM sd_si_cube WHERE year = $1${where('', s, params)} GROUP BY 1, 2`,
    params,
  );
  const out = {};
  for (const row of r.rows) {
    const o = (out[row.k] ||= { key: row.k, label: labels[row.k] || row.k, active: 0, girls: 0, boys: 0 });
    o.active += num(row.active);
    if (row.gender === '2') o.girls += num(row.active);
    if (row.gender === '1') o.boys += num(row.active);
  }
  return Object.values(out).filter((x) => x.active > 0).sort((a, b) => b.active - a.active);
}

async function statusTable(year, s) {
  const params = [year];
  const r = await pool.query(
    `SELECT status, sum(n)::bigint AS n FROM sd_si_cube WHERE year = $1${where('', s, params)} GROUP BY 1 ORDER BY 1`,
    params,
  );
  return r.rows.map((x) => ({ code: x.status, label: STATUS[x.status] || x.status, n: num(x.n) }));
}

async function schoolStats(year, s) {
  const params = [year];
  const r = await pool.query(
    `SELECT s.active, i.management, i.location
     FROM sd_si_school s LEFT JOIN sd_si_school_info i ON i.udise_code = s.udise_code
     WHERE s.year = $1 AND s.active > 0${where('s.', s, params)}`,
    params,
  );
  const buckets = [
    { label: '1-20', max: 20 }, { label: '21-50', max: 50 }, { label: '51-100', max: 100 },
    { label: '101-300', max: 300 }, { label: '301-700', max: 700 }, { label: '700+', max: Infinity },
  ].map((b) => ({ ...b, schools: 0, students: 0 }));
  const mgmt = {};
  const loc = {};
  let total = 0;
  for (const row of r.rows) {
    const a = num(row.active);
    total += a;
    const b = buckets.find((x) => a <= x.max);
    b.schools += 1;
    b.students += a;
    const m = mgmtLabel(row.management);
    (mgmt[m] ||= { label: m, schools: 0, students: 0 }).schools += 1;
    mgmt[m].students += a;
    const l = locLabel(row.location);
    (loc[l] ||= { label: l, schools: 0, students: 0 }).schools += 1;
    loc[l].students += a;
  }
  return {
    schools: r.rows.length,
    avgPerSchool: r.rows.length ? Math.round(total / r.rows.length) : 0,
    buckets: buckets.map(({ max, ...b }) => b),
    management: Object.values(mgmt).sort((a, b) => b.students - a.students).slice(0, 10),
    location: Object.values(loc).sort((a, b) => b.students - a.students),
  };
}

function levelsFrom(classes) {
  return LEVELS.map((l) => {
    const rows = classes.filter((c) => l.classes.includes(c.class));
    const active = rows.reduce((a, c) => a + c.active, 0);
    const girls = rows.reduce((a, c) => a + c.girls, 0);
    return { key: l.key, label: l.label, active, girls, girlsPct: pct(girls, active) };
  });
}

// ── Year report ────────────────────────────────────────────────────────────
async function yearReport(query) {
  const year = YEAR_KEYS.includes(query.year) ? query.year : YEAR_KEYS[YEAR_KEYS.length - 1];
  const s = scope(query);
  return cached(`year:${year}:${s.district}:${s.block}`, async () => {
    const names = await geoNames();
    const [kpis, classes, category, statuses, geo, schools, marksAll, marksClass] = await Promise.all([
      yearKpis(year, s),
      classTable(year, s),
      dimTable(year, s, 'category', CATEGORY),
      statusTable(year, s),
      s.block ? Promise.resolve([]) : geoTable(year, s, names),
      schoolStats(year, s),
      marksByDim(year, s, "'all'"),
      marksByDim(year, s, 'class'),
    ]);
    const marks = {
      examYear: EXAM_YEAR[year], ...marksAll.all,
      classes: CLASS_ORDER.filter((c) => marksClass[c]?.withMarks).map((c) => ({ class: c, label: classLabel(c), avg: marksClass[c].avg, below33Pct: marksClass[c].below33Pct, above75Pct: marksClass[c].above75Pct })),
    };
    return {
      marks,
      year, scope: scopeInfo(s, names), kpis, classes, levels: levelsFrom(classes), category,
      statuses, geo, geoLevel: s.district ? 'block' : 'district', schools,
    };
  });
}

function scopeInfo(s, names) {
  const district = s.district || (s.block ? names.blocks[s.block]?.district : null) || null;
  return {
    district, districtName: district ? names.districts[district] || district : null,
    block: s.block, blockName: s.block ? names.blocks[s.block]?.name || s.block : null,
  };
}

// ── Comparison report ──────────────────────────────────────────────────────
async function compareReport(query) {
  const s = scope(query);
  const [y1, y2] = YEAR_KEYS;
  return cached(`cmp:${s.district}:${s.block}`, async () => {
    const names = await geoNames();
    const [k1, k2, c1, c2, cat1, cat2] = await Promise.all([
      yearKpis(y1, s), yearKpis(y2, s), classTable(y1, s), classTable(y2, s),
      dimTable(y1, s, 'category', CATEGORY), dimTable(y2, s, 'category', CATEGORY),
    ]);

    // what happened to every student active in 2025-26 (matched by PEN)
    const fp = [];
    const fromWhere = where('', s, fp, { districtCol: 'from_district', blockCol: 'from_block' });
    const from = await pool.query(
      `SELECT from_block, from_district, from_class, gender, category, outcome, move, sum(n)::bigint AS n
       FROM sd_si_transition WHERE from_block IS NOT NULL AND from_status = '1'${fromWhere}
       GROUP BY 1, 2, 3, 4, 5, 6, 7`,
      fp,
    );
    // where every 2026-27 student came from
    const tp = [];
    const toWhere = where('', s, tp, { districtCol: 'to_district', blockCol: 'to_block' });
    const to = await pool.query(
      `SELECT to_block, to_district, to_class, gender, outcome, move, sum(n)::bigint AS n
       FROM sd_si_transition WHERE to_block IS NOT NULL AND outcome NOT IN ('pending', 'not_found')${toWhere}
       GROUP BY 1, 2, 3, 4, 5, 6`,
      tp,
    );

    const fromRows = from.rows.map((r) => ({ ...r, n: num(r.n) }));
    const toRows = to.rows.map((r) => ({ ...r, n: num(r.n) }));
    const cohort = fromRows.reduce((a, r) => a + r.n, 0);

    const outcomeTotals = (rows) => {
      const o = { promoted: 0, repeated: 0, completed: 0, pending: 0, not_found: 0, other: 0 };
      for (const r of rows) o[r.outcome] = (o[r.outcome] || 0) + r.n;
      return o;
    };
    const outcomes = outcomeTotals(fromRows);
    const moves = {};
    for (const r of fromRows) if (r.move !== 'na') moves[r.move] = (moves[r.move] || 0) + r.n;

    const funnel = Object.entries(OUTCOME_LABEL).map(([key, label]) => ({
      key, label, n: outcomes[key] || 0, pct: pct(outcomes[key] || 0, cohort),
    }));
    const movement = Object.entries(MOVE_LABEL).map(([key, label]) => ({
      key, label, n: moves[key] || 0, pct: pct(moves[key] || 0, cohort - (outcomes.pending + outcomes.not_found)),
    }));

    // per class of 2025-26: where did they go
    const classTransitions = CLASS_ORDER.filter((c) => c !== '13').map((c) => {
      const rows = fromRows.filter((r) => r.from_class === c);
      const n = rows.reduce((a, r) => a + r.n, 0);
      const o = outcomeTotals(rows);
      return {
        class: c, label: classLabel(c), n,
        promotedPct: pct(o.promoted, n), repeatedPct: pct(o.repeated, n), completedPct: pct(o.completed, n),
        pendingPct: pct(o.pending, n), notFoundPct: pct(o.not_found, n), otherPct: pct(o.other, n),
        notFound: o.not_found, pending: o.pending,
      };
    }).filter((x) => x.n > 0);

    const byDim = (key, labels) => {
      const g = {};
      for (const r of fromRows) {
        const k = r[key];
        const x = (g[k] ||= { key: k, label: labels[k] || k, n: 0, promoted: 0, repeated: 0, not_found: 0, pending: 0, completed: 0 });
        x.n += r.n;
        if (x[r.outcome] !== undefined) x[r.outcome] += r.n;
      }
      return Object.values(g).filter((x) => x.n > 0).map((x) => ({
        ...x, retainedPct: pct(x.promoted + x.repeated + x.completed, x.n),
        notFoundPct: pct(x.not_found, x.n), pendingPct: pct(x.pending, x.n), repeatedPct: pct(x.repeated, x.n),
      })).sort((a, b) => b.n - a.n);
    };

    // newcomers to 2026-27 by class
    const newByClass = CLASS_ORDER.map((c) => {
      const rows = toRows.filter((r) => r.to_class === c);
      const n = rows.reduce((a, r) => a + r.n, 0);
      const fresh = rows.filter((r) => r.outcome === 'new').reduce((a, r) => a + r.n, 0);
      const movedIn = rows.filter((r) => r.outcome !== 'new' && !['same_school', 'na'].includes(r.move)).reduce((a, r) => a + r.n, 0);
      return { class: c, label: classLabel(c), total: n, fresh, movedIn };
    }).filter((x) => x.total > 0);
    const newTotal = newByClass.reduce((a, x) => a + x.fresh, 0);

    // districts or blocks side by side
    const unitLen = s.district ? 6 : 4;
    const unitName = (code) => (unitLen === 6 ? names.blocks[code]?.name || code : names.districts[code] || code);
    // a move leaves the unit: another district (district view) or another block (block view)
    const crosses = (move) => move === 'other_district' || (unitLen === 6 && move === 'same_district');
    const units = {};
    const unit = (code) => (units[code] ||= {
      code, name: unitName(code), y1: 0, y2: 0, cohort: 0, promoted: 0, repeated: 0, completed: 0,
      pending: 0, not_found: 0, movedOut: 0, fresh: 0, movedIn: 0,
    });
    if (!s.block) {
      for (const [yr, key] of [[y1, 'y1'], [y2, 'y2']]) {
        const p = [yr];
        const r = await pool.query(
          `SELECT ${unitLen === 6 ? 'block_cd' : 'district_cd'} AS code, sum(active)::bigint AS active
           FROM sd_si_cube WHERE year = $1${where('', s, p)} GROUP BY 1`,
          p,
        );
        for (const row of r.rows) unit(row.code)[key] = num(row.active);
      }
      for (const r of fromRows) {
        const u = unit(unitLen === 6 ? r.from_block : r.from_district);
        u.cohort += r.n;
        if (u[r.outcome] !== undefined) u[r.outcome] += r.n;
        if (crosses(r.move)) u.movedOut += r.n;
      }
      for (const r of toRows) {
        const u = unit(unitLen === 6 ? r.to_block : r.to_district);
        if (r.outcome === 'new') u.fresh += r.n;
        else if (crosses(r.move)) u.movedIn += r.n;
      }
    }
    const geo = Object.values(units)
      .filter((u) => u.y1 > 0 || u.y2 > 0)
      .map((u) => ({
        ...u,
        change: u.y2 - u.y1,
        changePct: pct(u.y2 - u.y1, u.y1),
        retainedPct: pct(u.promoted + u.repeated + u.completed, u.cohort),
        notFoundPct: pct(u.not_found, u.cohort),
        pendingPct: pct(u.pending, u.cohort),
        repeatedPct: pct(u.repeated, u.cohort),
      }))
      .sort((a, b) => a.changePct - b.changePct);

    // school movers
    const sp = [y1, y2];
    const schoolRows = await pool.query(
      `SELECT coalesce(a.udise_code, b.udise_code) AS udise_code,
              coalesce(a.active, 0)::int AS y1, coalesce(b.active, 0)::int AS y2,
              coalesce(a.block_cd, b.block_cd) AS block_cd,
              i.school_name, i.management
       FROM (SELECT * FROM sd_si_school WHERE year = $1) a
       FULL JOIN (SELECT * FROM sd_si_school WHERE year = $2) b ON a.udise_code = b.udise_code
       LEFT JOIN sd_si_school_info i ON i.udise_code = coalesce(a.udise_code, b.udise_code)
       WHERE TRUE${where('coalesce(a.', s, sp, { districtCol: 'district_cd, b.district_cd)', blockCol: 'block_cd, b.block_cd)' })}`,
      sp,
    );
    const sch = schoolRows.rows.map((x) => ({
      udise: x.udise_code, name: x.school_name || x.udise_code, management: mgmtLabel(x.management),
      block: names.blocks[x.block_cd]?.name || x.block_cd, y1: x.y1, y2: x.y2,
      change: x.y2 - x.y1, changePct: pct(x.y2 - x.y1, x.y1),
    }));
    const base = sch.filter((x) => x.y1 >= 30);
    const schools = {
      compared: sch.filter((x) => x.y1 > 0 && x.y2 > 0).length,
      declined20: base.filter((x) => x.changePct <= -20).length,
      grew20: base.filter((x) => x.changePct >= 20).length,
      emptied: sch.filter((x) => x.y1 > 0 && x.y2 === 0).length,
      opened: sch.filter((x) => x.y1 === 0 && x.y2 > 0).length,
      topDecline: [...base].sort((a, b) => a.change - b.change).slice(0, 15),
      topGrowth: [...sch].filter((x) => x.y1 >= 10).sort((a, b) => b.change - a.change).slice(0, 15),
    };

    // district-to-district movement
    let flows = [];
    if (!s.block) {
      const r = await pool.query(`SELECT from_district, to_district, n FROM sd_si_flow WHERE from_district <> to_district`);
      flows = r.rows
        .filter((f) => !s.district || f.from_district === s.district || f.to_district === s.district)
        .map((f) => ({
          from: names.districts[f.from_district] || f.from_district,
          to: names.districts[f.to_district] || f.to_district,
          n: num(f.n),
        }))
        .sort((a, b) => b.n - a.n)
        .slice(0, 15);
    }

    const classes = CLASS_ORDER.map((c) => {
      const a = c1.find((x) => x.class === c);
      const b = c2.find((x) => x.class === c);
      if (!a && !b) return null;
      const v1 = a?.active || 0;
      const v2 = b?.active || 0;
      return { class: c, label: classLabel(c), y1: v1, y2: v2, change: v2 - v1, changePct: pct(v2 - v1, v1), girls1: a?.girls || 0, girls2: b?.girls || 0 };
    }).filter(Boolean);

    const catKeys = [...new Set([...cat1, ...cat2].map((x) => x.key))];
    const category = catKeys.map((key) => {
      const a = cat1.find((x) => x.key === key);
      const b = cat2.find((x) => x.key === key);
      return { key, label: CATEGORY[key] || key, y1: a?.active || 0, y2: b?.active || 0, change: (b?.active || 0) - (a?.active || 0), changePct: pct((b?.active || 0) - (a?.active || 0), a?.active || 0) };
    });

    return {
      years: [y1, y2], scope: scopeInfo(s, names),
      kpis: { [y1]: k1, [y2]: k2 },
      cohort, funnel, movement, newTotal,
      classTransitions, byGender: byDim('gender', GENDER), byCategory: byDim('category', CATEGORY),
      newByClass, classes, category, geo, geoLevel: s.district ? 'block' : 'district', schools, flows,
    };
  });
}

// ── Marks report ───────────────────────────────────────────────────────────
// examMarksPY is the previous year's result, so the 2025-26 register holds the
// 2024-25 exam marks and the 2026-27 register holds the 2025-26 exam marks.
const EXAM_YEAR = { [YEAR_KEYS[0]]: '2024-25', [YEAR_KEYS[1]]: '2025-26' };
const BANDS = [
  { key: 1, label: 'Below 33%', short: '<33', color: '#e11d48' },
  { key: 2, label: '33-45%', short: '33-45', color: '#f97316' },
  { key: 3, label: '45-60%', short: '45-60', color: '#f59e0b' },
  { key: 4, label: '60-75%', short: '60-75', color: '#0ea5e9' },
  { key: 5, label: '75-90%', short: '75-90', color: '#4f46e5' },
  { key: 6, label: '90% and above', short: '90+', color: '#059669' },
];
const avg = (sum, cnt) => (num(cnt) > 0 ? Math.round((num(sum) / num(cnt)) * 10) / 10 : 0);

const MARKS_CUBE_SQL = `
  sum(active)::bigint AS active,
  sum(marks_cnt) FILTER (WHERE status = '1')::bigint AS cnt,
  sum(marks_sum) FILTER (WHERE status = '1')::bigint AS sum,
  ${[1, 2, 3, 4, 5, 6].map((b) => `sum(mb${b}) FILTER (WHERE status = '1')::bigint AS b${b}`).join(',\n  ')},
  sum(m999) FILTER (WHERE status = '1')::bigint AS m999,
  sum(mzero) FILTER (WHERE status = '1')::bigint AS mzero,
  sum(mblank) FILTER (WHERE status = '1')::bigint AS mblank`;

function shapeMarksYear(r) {
  const cnt = num(r.cnt);
  const bands = BANDS.map((b) => ({ ...b, n: num(r[`b${b.key}`]), pct: pct(num(r[`b${b.key}`]), cnt) }));
  const active = num(r.active);
  const newAdm = num(r.m999);
  const zero = num(r.mzero);
  const blank = num(r.mblank);
  const other = Math.max(0, active - cnt - newAdm - zero - blank);
  return {
    // how every active student's examMarksPY was treated; only "valid" is analysed
    quality: [
      { key: 'valid', label: 'Valid marks (above 0, up to 100)', n: cnt, pct: pct(cnt, active) },
      { key: 'new', label: '999 · new admission, no exam last year', n: newAdm, pct: pct(newAdm, active) },
      { key: 'zero', label: '0 · marks not entered', n: zero, pct: pct(zero, active) },
      { key: 'blank', label: 'Blank / null', n: blank, pct: pct(blank, active) },
      { key: 'other', label: 'Other invalid (above 100)', n: other, pct: pct(other, active) },
    ],
    active,
    withMarks: cnt,
    coveragePct: pct(cnt, num(r.active)),
    avg: avg(r.sum, cnt),
    bands,
    below33: bands[0].n,
    below33Pct: bands[0].pct,
    above75Pct: Math.round((bands[4].pct + bands[5].pct) * 10) / 10,
    above90Pct: bands[5].pct,
  };
}

async function marksByDim(year, s, dim) {
  const params = [year];
  const r = await pool.query(
    `SELECT ${dim} AS k, ${MARKS_CUBE_SQL} FROM sd_si_cube WHERE year = $1${where('', s, params)} GROUP BY 1`,
    params,
  );
  return Object.fromEntries(r.rows.map((row) => [row.k, shapeMarksYear(row)]));
}

const PROGRESS_SQL = `
  sum(n)::bigint AS n,
  sum(both_cnt)::bigint AS both_cnt, sum(delta_sum) AS delta_sum,
  sum(improved)::bigint AS improved, sum(declined)::bigint AS declined,
  sum(big_gain)::bigint AS big_gain, sum(big_drop)::bigint AS big_drop,
  sum(a_cnt)::bigint AS a_cnt, sum(a_sum) AS a_sum, sum(b_cnt)::bigint AS b_cnt, sum(b_sum) AS b_sum`;

function shapeProgress(r) {
  const both = num(r.both_cnt);
  const improved = num(r.improved);
  const declined = num(r.declined);
  return {
    students: num(r.n),
    compared: both,
    avgChange: both ? Math.round((num(r.delta_sum) / both) * 10) / 10 : 0,
    improved, improvedPct: pct(improved, both),
    declined, declinedPct: pct(declined, both),
    steady: both - improved - declined, steadyPct: pct(both - improved - declined, both),
    bigGain: num(r.big_gain), bigGainPct: pct(num(r.big_gain), both),
    bigDrop: num(r.big_drop), bigDropPct: pct(num(r.big_drop), both),
    avgBefore: avg(r.a_sum, r.a_cnt),
    avgAfter: avg(r.b_sum, r.b_cnt),
  };
}

async function marksReport(query) {
  const s = scope(query);
  const [y1, y2] = YEAR_KEYS;
  return cached(`marks:${s.district}:${s.block}`, async () => {
    const names = await geoNames();
    const mp = [];
    const mWhere = where('', s, mp, { districtCol: 'from_district', blockCol: 'from_block' });
    const q = (sql) => pool.query(sql, mp);

    const [t1, t2, cls1, cls2, gen1, gen2, cat1, cat2, prog, progClass, progGender, progCat, matrix, outcomeRows] = await Promise.all([
      marksByDim(y1, s, "'all'"), marksByDim(y2, s, "'all'"),
      marksByDim(y1, s, 'class'), marksByDim(y2, s, 'class'),
      marksByDim(y1, s, 'gender'), marksByDim(y2, s, 'gender'),
      marksByDim(y1, s, 'category'), marksByDim(y2, s, 'category'),
      q(`SELECT ${PROGRESS_SQL} FROM sd_si_marks WHERE TRUE${mWhere}`),
      q(`SELECT from_class AS k, ${PROGRESS_SQL} FROM sd_si_marks WHERE TRUE${mWhere} GROUP BY 1`),
      q(`SELECT gender AS k, ${PROGRESS_SQL} FROM sd_si_marks WHERE TRUE${mWhere} GROUP BY 1`),
      q(`SELECT category AS k, ${PROGRESS_SQL} FROM sd_si_marks WHERE TRUE${mWhere} GROUP BY 1`),
      q(`SELECT aband, bband, sum(n)::bigint AS n FROM sd_si_marks WHERE aband > 0 AND bband > 0${mWhere} GROUP BY 1, 2`),
      q(`SELECT aband, outcome, sum(n)::bigint AS n FROM sd_si_marks WHERE aband > 0${mWhere} GROUP BY 1, 2`),
    ]);

    const years = {
      [y1]: { register: y1, examYear: EXAM_YEAR[y1], ...t1.all },
      [y2]: { register: y2, examYear: EXAM_YEAR[y2], ...t2.all },
    };
    const progress = shapeProgress(prog.rows[0] || {});

    // by current class (marks are from the class below, or the same class for repeaters)
    const classes = CLASS_ORDER.filter((c) => c !== '13' && (cls1[c]?.withMarks || cls2[c]?.withMarks)).map((c) => {
      const p = progClass.rows.find((r) => r.k === c);
      return {
        class: c, label: classLabel(c),
        avg1: cls1[c]?.avg || 0, avg2: cls2[c]?.avg || 0,
        below33Pct1: cls1[c]?.below33Pct || 0, below33Pct2: cls2[c]?.below33Pct || 0,
        above75Pct2: cls2[c]?.above75Pct || 0,
        withMarks2: cls2[c]?.withMarks || 0,
        bands2: cls2[c]?.bands || [],
        progress: p ? shapeProgress(p) : null,
      };
    });

    const equity = (m1, m2, rows, labels) => Object.keys(labels)
      .filter((k) => k !== '0' && (m1[k]?.withMarks || m2[k]?.withMarks))
      .map((k) => {
        const p = rows.find((r) => r.k === k);
        return {
          key: k, label: labels[k],
          avg1: m1[k]?.avg || 0, avg2: m2[k]?.avg || 0,
          below33Pct2: m2[k]?.below33Pct || 0, above75Pct2: m2[k]?.above75Pct || 0,
          withMarks2: m2[k]?.withMarks || 0,
          progress: p ? shapeProgress(p) : null,
        };
      })
      .filter((x) => x.withMarks2 > 50);

    // band in 2024-25 -> band in 2025-26 (same students)
    const mtx = BANDS.map((from) => {
      const row = matrix.rows.filter((r) => Number(r.aband) === from.key);
      const total = row.reduce((a, r) => a + num(r.n), 0);
      return {
        from: from.label, fromKey: from.key, total,
        cells: BANDS.map((to) => {
          const n = num(row.find((r) => Number(r.bband) === to.key)?.n);
          return { to: to.label, toKey: to.key, n, pct: pct(n, total) };
        }),
      };
    });

    // what happened next year, by 2024-25 marks band
    const outcomesByBand = BANDS.map((b) => {
      const rows = outcomeRows.rows.filter((r) => Number(r.aband) === b.key);
      const n = rows.reduce((a, r) => a + num(r.n), 0);
      const get = (o) => num(rows.find((r) => r.outcome === o)?.n);
      return {
        band: b.label, key: b.key, color: b.color, n,
        promotedPct: pct(get('promoted'), n), repeatedPct: pct(get('repeated'), n),
        completedPct: pct(get('completed'), n), pendingPct: pct(get('pending'), n),
        notFoundPct: pct(get('not_found'), n), notFound: get('not_found'), repeated: get('repeated'),
      };
    });
    const low = mtx[0];
    const lowCrossed = low.cells.filter((c) => c.toKey >= 2).reduce((a, c) => a + c.n, 0);

    // districts or blocks
    const unitLen = s.district ? 6 : 4;
    const unitName = (code) => (unitLen === 6 ? names.blocks[code]?.name || code : names.districts[code] || code);
    let geo = [];
    if (!s.block) {
      const [g1, g2] = await Promise.all([y1, y2].map((yr) => {
        const p = [yr];
        return pool.query(
          `SELECT ${unitLen === 6 ? 'block_cd' : 'district_cd'} AS k, ${MARKS_CUBE_SQL} FROM sd_si_cube WHERE year = $1${where('', s, p)} GROUP BY 1`, p,
        );
      }));
      const gp = await q(`SELECT ${unitLen === 6 ? 'from_block' : 'from_district'} AS k, ${PROGRESS_SQL} FROM sd_si_marks WHERE TRUE${mWhere} GROUP BY 1`);
      const m1 = Object.fromEntries(g1.rows.map((r) => [r.k, shapeMarksYear(r)]));
      const m2 = Object.fromEntries(g2.rows.map((r) => [r.k, shapeMarksYear(r)]));
      const pr = Object.fromEntries(gp.rows.map((r) => [r.k, shapeProgress(r)]));
      geo = [...new Set([...Object.keys(m1), ...Object.keys(m2)])]
        .filter((k) => (m2[k]?.withMarks || 0) > 0 || (m1[k]?.withMarks || 0) > 0)
        .map((k) => ({
          code: k, name: unitName(k),
          avg1: m1[k]?.avg || 0, avg2: m2[k]?.avg || 0,
          change: Math.round(((m2[k]?.avg || 0) - (m1[k]?.avg || 0)) * 10) / 10,
          below33Pct2: m2[k]?.below33Pct || 0, above75Pct2: m2[k]?.above75Pct || 0,
          below33_2: m2[k]?.below33 || 0, withMarks2: m2[k]?.withMarks || 0,
          improvedPct: pr[k]?.improvedPct || 0, declinedPct: pr[k]?.declinedPct || 0, avgChange: pr[k]?.avgChange || 0,
        }))
        .sort((a, b) => b.avg2 - a.avg2);
    }

    // schools: average marks in both exam years (30+ students with marks in each)
    const sp = [y1, y2];
    const sr = await pool.query(
      `SELECT a.udise_code, a.block_cd, a.marks_cnt AS c1, a.marks_sum AS s1, b.marks_cnt AS c2, b.marks_sum AS s2,
              i.school_name, i.management
       FROM (SELECT * FROM sd_si_school WHERE year = $1) a
       JOIN (SELECT * FROM sd_si_school WHERE year = $2) b ON a.udise_code = b.udise_code
       LEFT JOIN sd_si_school_info i ON i.udise_code = a.udise_code
       WHERE a.marks_cnt >= 30 AND b.marks_cnt >= 30${where('a.', s, sp)}`,
      sp,
    );
    const sch = sr.rows.map((x) => {
      const a1 = avg(x.s1, x.c1);
      const a2 = avg(x.s2, x.c2);
      return {
        udise: x.udise_code, name: x.school_name || x.udise_code, management: mgmtLabel(x.management),
        block: names.blocks[x.block_cd]?.name || x.block_cd, students: num(x.c2), avg1: a1, avg2: a2,
        change: Math.round((a2 - a1) * 10) / 10,
      };
    });
    const schoolBands = [
      { label: 'Below 40', max: 40 }, { label: '40-50', max: 50 }, { label: '50-60', max: 60 },
      { label: '60-70', max: 70 }, { label: '70-80', max: 80 }, { label: '80+', max: Infinity },
    ].map((b) => ({ ...b, schools: 0 }));
    for (const x of sch) schoolBands.find((b) => x.avg2 < b.max).schools += 1;
    const schools = {
      compared: sch.length,
      below40: sch.filter((x) => x.avg2 < 40).length,
      improved5: sch.filter((x) => x.change >= 5).length,
      declined5: sch.filter((x) => x.change <= -5).length,
      bands: schoolBands.map(({ max, ...b }) => b),
      topImproved: [...sch].sort((a, b) => b.change - a.change).slice(0, 15),
      topDeclined: [...sch].sort((a, b) => a.change - b.change).slice(0, 15),
      lowest: [...sch].sort((a, b) => a.avg2 - b.avg2).slice(0, 15),
    };

    return {
      registers: [y1, y2], examYears: [EXAM_YEAR[y1], EXAM_YEAR[y2]], scope: scopeInfo(s, names),
      years, progress, classes, bands: BANDS,
      byGender: equity(gen1, gen2, progGender.rows, { 1: 'Boys', 2: 'Girls' }),
      byCategory: equity(cat1, cat2, progCat.rows, CATEGORY),
      matrix: mtx, outcomesByBand,
      lowPerformers: { n: low.total, crossed: lowCrossed, crossedPct: pct(lowCrossed, low.total), stayed: low.cells[0].n, stayedPct: low.cells[0].pct },
      geo, geoLevel: s.district ? 'block' : 'district', schools,
    };
  });
}

async function filters() {
  return cached('filters', async () => {
    const names = await geoNames();
    const r = await pool.query(`SELECT DISTINCT block_cd FROM sd_si_cube`);
    const used = new Set(r.rows.map((x) => x.block_cd));
    const districts = Object.entries(names.districts)
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const blocks = Object.entries(names.blocks)
      .filter(([code]) => used.has(code))
      .map(([code, b]) => ({ code, name: b.name, district: b.district }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { districts, blocks };
  });
}

module.exports = { getStatus, startBuild, startScheduler, yearReport, compareReport, marksReport, filters };
