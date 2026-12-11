/**
 * One student's full UDISE+ record, for the school login's student profile.
 *
 *   search(udise, q, year)          active students of one school by name / PEN / admission no.
 *   detail(udise, id, year, opts)   one register row (must belong to the school), plus the
 *                                   same student's row in the other register (by PEN) to
 *                                   build a three-session timeline of class, school and marks.
 *
 * Codes are labelled only where the register data confirms their meaning:
 * Yes/No fields use 1 = Yes, 2 = No, 9 = not applicable; examResultPy 1 = passed /
 * promoted (their average is ~72%), 0 = new admission (all have marks 999);
 * enrStatusPy 1 = same school last year (99% found there), 2 = another school.
 * Other codes are shown as "Other (code n)" rather than guessed.
 * Contact details (parents' names, phone, address) are returned only when
 * opts.contact is true (the school's own login).
 */
const pool = require('../config/db');
const { udiseLivePool } = require('../config/udiseDb');
const { REGISTERS, ReportError, parseMarks, classLabel } = require('./schoolMarks.service');

const GENDER = { 1: 'Boy', 2: 'Girl', 3: 'Transgender' };
const CATEGORY = { 1: 'General', 2: 'SC', 3: 'ST', 4: 'OBC' };
const MINORITY = { 1: 'Muslim', 2: 'Christian', 3: 'Sikh', 4: 'Buddhist', 5: 'Parsi', 6: 'Jain', 7: 'Not a minority' };
const ENROL = { 1: 'Studying' };
const TABLE_OF = { '2026-27': { table: 'students', yearId: '13' }, '2025-26': { table: 'student_2526', yearId: '12' } };

const COLS = `id::text AS id, udise_sch_code AS udise, student_pen AS pen, student_name AS name, gender, date_of_birth AS dob,
  social_category AS cat, class AS cls, section AS sec, enrollment_status AS status, admission_no, student_code_state,
  father_name, mother_name, guardian_name, mobile1, mobile2, address, pin_code, extra`;

const clean = (v) => {
  const s = String(v ?? '').trim();
  return s && s !== 'null' && s !== '0' ? s : null;
};
const yn = (v) => ({ 1: 'Yes', 2: 'No', 9: 'Not applicable' }[String(v ?? '')] || null);
const num = (v, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? n : null;
};
const clsName = (c) => (/^-?\d+$/.test(String(c ?? '')) && Number(c) >= -3 && Number(c) <= 12 ? classLabel(c) : null);

function marksOf(raw) {
  const p = parseMarks(raw);
  if (p.marks != null) return { marks: Math.round(p.marks * 10) / 10, note: null };
  return { marks: null, note: { new: 'New admission (999)', zero: 'Not entered (0)', blank: 'Not recorded' }[p.code] };
}
function resultOf(v) {
  const s = String(v ?? '');
  if (s === '1') return 'Passed / promoted';
  if (s === '0') return 'No exam (new admission)';
  return s ? `Other (UDISE code ${s})` : null;
}
function prevStatusOf(v) {
  const s = String(v ?? '');
  if (s === '1') return 'Same school';
  if (s === '2') return 'Another school';
  return s ? `Other (UDISE code ${s})` : null;
}
function ageOn(dob, on = new Date()) {
  if (!dob) return null;
  const d = new Date(dob);
  let a = on.getFullYear() - d.getFullYear();
  if (on.getMonth() < d.getMonth() || (on.getMonth() === d.getMonth() && on.getDate() < d.getDate())) a -= 1;
  return a >= 0 && a < 40 ? a : null;
}

function check(udise, year) {
  if (!udiseLivePool) throw new ReportError(503, 'The UDISE student register is not connected on this server.');
  if (!REGISTERS[year]) throw new ReportError(400, 'Unknown year');
  if (!/^\d{11}$/.test(String(udise || ''))) throw new ReportError(400, 'A valid 11-digit school UDISE code is required');
}

async function search(udise, q, year = '2026-27') {
  check(udise, year);
  const term = String(q || '').trim();
  if (term.length < 2) return { students: [] };
  const t = TABLE_OF[year];
  const { rows } = await udiseLivePool.query(
    `SELECT id::text AS id, student_name AS name, student_pen AS pen, class AS cls, section AS sec, gender
     FROM public.${t.table}
     WHERE udise_sch_code = $1 AND year_id = $2 AND enrollment_status = '1'
       AND (student_name ILIKE $3 OR student_pen = $4 OR admission_no = $4)
     ORDER BY student_name
     LIMIT 25`,
    [udise, t.yearId, `%${term.replace(/[%_\\]/g, '\\$&')}%`, term]
  );
  return {
    students: rows.map((r) => ({
      id: r.id, name: (r.name || '').trim(), pen: r.pen, cls: r.cls, sec: r.sec,
      classLabel: clsName(r.cls) || r.cls, gender: GENDER[r.gender] || null,
    })),
  };
}

async function otherRegisterRow(pen, table, yearId, preferUdise) {
  if (!pen) return null;
  const { rows } = await udiseLivePool.query(
    `SELECT ${COLS} FROM public.${table} WHERE student_pen = $1 AND year_id = $2`,
    [pen, yearId]
  );
  return rows.find((r) => r.udise === preferUdise && r.status === '1') || rows.find((r) => r.status === '1') || rows[0] || null;
}

async function schoolNames(codes) {
  const list = [...new Set(codes.filter((c) => /^\d{11}$/.test(String(c || ''))))];
  if (!list.length) return {};
  const { rows } = await pool.query(
    'SELECT udise_code::text AS udise, school_name, block_name, district_name FROM sd_schools WHERE udise_code = ANY($1::bigint[])',
    [list]
  );
  return Object.fromEntries(rows.map((r) => [r.udise, r]));
}

async function detail(udise, id, year = '2026-27', { contact = false } = {}) {
  check(udise, year);
  if (!/^\d+$/.test(String(id || ''))) throw new ReportError(400, 'Invalid student');
  const t = TABLE_OF[year];
  const { rows } = await udiseLivePool.query(
    `SELECT ${COLS} FROM public.${t.table} WHERE id = $1 AND udise_sch_code = $2 AND year_id = $3`,
    [id, udise, t.yearId]
  );
  const row = rows[0];
  if (!row) throw new ReportError(404, 'Student not found in this school');

  // The same student in the other register, by PEN.
  const r27 = year === '2026-27' ? row : await otherRegisterRow(row.pen, 'students', '13', udise);
  const r26 = year === '2025-26' ? row : await otherRegisterRow(row.pen, 'student_2526', '12', udise);
  const e27 = r27?.extra || {};
  const e26 = r26?.extra || {};

  // Timeline by session studied. Register Y holds that year's class and
  // school, and the previous session's marks, attendance and result.
  const timeline = [];
  if (r27) {
    timeline.push({ session: '2026-27', udise: r27.udise, cls: clsName(r27.cls), sec: clean(r27.sec), marks: null, note: 'Current session', attendance: null, result: null });
  }
  const s2526School = r26?.udise || (r27 && String(e27.enrStatusPy) === '1' ? r27.udise : null);
  if (r26 || r27) {
    const m = r27 ? marksOf(e27.examMarksPY) : { marks: null, note: null };
    timeline.push({
      session: '2025-26',
      udise: s2526School,
      cls: clsName(r26?.cls) || clsName(e27.classPY),
      sec: clean(r26?.sec),
      marks: m.marks,
      note: r27 ? m.note : 'Marks come with the 2026-27 register',
      attendance: r27 ? num(e27.attendencePy, 366) : null,
      result: r27 ? resultOf(e27.examResultPy) : null,
    });
  }
  if (r26) {
    const m = marksOf(e26.examMarksPY);
    timeline.push({
      session: '2024-25',
      udise: String(e26.enrStatusPy) === '1' ? r26.udise : null,
      cls: clsName(e26.classPY),
      sec: null,
      marks: m.marks,
      note: m.note,
      attendance: num(e26.attendencePy, 366),
      result: resultOf(e26.examResultPy),
    });
  }
  const names = await schoolNames(timeline.map((x) => x.udise));
  for (const x of timeline) {
    const sch = names[String(x.udise)];
    x.school = sch ? sch.school_name : null;
    x.place = sch ? `${sch.block_name}, ${sch.district_name}` : null;
    x.sameSchool = x.udise != null && String(x.udise) === String(udise);
  }

  const e = row.extra || {};
  const welfare = [
    ['BPL family', 'बीपीएल परिवार', yn(e.isBplYn)],
    ['Antyodaya (AAY) card', 'अंत्योदय कार्ड', yn(e.aayBplYn)],
    ['EWS', 'आर्थिक रूप से कमज़ोर', yn(e.ewsYn)],
    ['Central scholarship', 'केंद्रीय छात्रवृत्ति', yn(e.centrlSchlrshpYn)],
    ['State scholarship', 'राज्य छात्रवृत्ति', yn(e.stateSchlrshpYn)],
    ['Other scholarship', 'अन्य छात्रवृत्ति', yn(e.otherSchlrshpYn)],
    ['Scholarship amount', 'छात्रवृत्ति राशि', num(e.schlrshpAmount, 10000000) ? `₹${Number(e.schlrshpAmount).toLocaleString('en-IN')}` : null],
    ['Was out of school (mainstreamed)', 'स्कूल से बाहर था', yn(e.ooscYn)],
  ].filter(([, , v]) => v);
  const activities = [
    ['Gifted / talented', 'प्रतिभाशाली', yn(e.isGiftedChild)],
    ['Olympiad / NLC', 'ओलंपियाड', yn(e.olympdsNlc)],
    ['NCC / NSS / Scouts', 'एनसीसी / एनएसएस', yn(e.nccNssYn)],
    ['Extra-curricular activity', 'अन्य गतिविधियाँ', yn(e.isEcActivity)],
    ['Can use a digital device', 'डिजिटल डिवाइस चला सकता है', yn(e.digitalDeviceCapableYn)],
  ].filter(([, , v]) => v);

  const height = num(e.studentHeightCM, 250);
  const weight = num(e.studentWeightKG, 200);

  return {
    id: row.id,
    year,
    profile: {
      name: (row.name || '').trim(),
      pen: row.pen || null,
      stateCode: clean(row.student_code_state),
      admissionNo: clean(row.admission_no),
      rollNo: clean(e.rollNo),
      gender: GENDER[row.gender] || null,
      dob: row.dob ? new Date(row.dob).toISOString().slice(0, 10) : null,
      age: ageOn(row.dob),
      category: CATEGORY[row.cat] || null,
      minority: MINORITY[e.minorityId] || null,
      cls: row.cls,
      classLabel: clsName(row.cls) || row.cls,
      sec: clean(row.sec),
      status: ENROL[row.status] || null,
      admissionDate: e.admnStartDate ? String(e.admnStartDate).slice(0, 10) : null,
      lastYear: prevStatusOf(e.enrStatusPy),
      repeater: clsName(e.classPY) != null && String(e.classPY) === String(row.cls),
    },
    timeline,
    health: {
      heightCm: height,
      weightKg: weight,
      bmi: height && weight ? Math.round((weight / ((height / 100) ** 2)) * 10) / 10 : null,
      cwsn: yn(e.cwsnYn),
      impairmentPercent: num(e.impairmentPercent, 100),
    },
    ids: {
      apaar: { 1: 'Yes', 2: 'No', 9: 'Not available' }[String(e.apaarIDStatus ?? '')] || null,
      aadhaarGiven: yn(e.isUUIDProvided),
      aadhaarVerified: yn(e.isUUIDVerified),
    },
    welfare: welfare.map(([label, hi, value]) => ({ label, hi, value })),
    activities: activities.map(([label, hi, value]) => ({ label, hi, value })),
    family: contact ? {
      father: clean(row.father_name),
      mother: clean(row.mother_name),
      guardian: clean(row.guardian_name),
      mobile: [clean(row.mobile1), clean(row.mobile2)].filter(Boolean).filter((m, i, a) => a.indexOf(m) === i),
      address: clean(row.address),
      pin: clean(row.pin_code),
    } : null,
    source: `UDISE+ student register ${year} (live)`,
  };
}

module.exports = { search, detail };
