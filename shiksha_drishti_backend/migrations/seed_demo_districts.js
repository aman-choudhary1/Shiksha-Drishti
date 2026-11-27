/**
 * seed_demo_districts.js
 *
 * Adds a SMALL amount of demo data to every district that has no assessment
 * data yet, so the State dashboard / GIS map shows all 33 districts.
 * Districts that already have real data are NOT touched.
 *
 * Per empty district: 3 schools (different blocks) x 2 classes x ~15 students,
 * 2 demo teachers per school, 2 exams per class (Unit Test 1 + Half Yearly)
 * over 5 subjects, plus question-wise marks where the class has questions.
 * Each district gets its own average (~42-82%) so the map shows a spread.
 *
 * Fully reversible:
 *   - every inserted row id is recorded in sd_demo_seed_rows (batch tag below)
 *   - demo teachers: username "demo.<district_cd>.<n>", random unusable password
 *   - demo exams: notes = 'DEMO_SEED'
 *   Remove with:  node migrations/remove_demo_data.js
 *
 * Runs in ONE transaction: on any error nothing is saved.
 * Usage:  node migrations/seed_demo_districts.js           (dry run: prints the plan)
 *         node migrations/seed_demo_districts.js --apply   (writes)
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');

const BATCH = 'DEMO_SEED_2026_11';
const APPLY = process.argv.includes('--apply');

// Deterministic RNG so a re-run after removal gives the same picture.
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261127);
const randInt = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const FIRST_M = ['Aarav', 'Rohit', 'Aman', 'Vikas', 'Deepak', 'Sanjay', 'Rahul', 'Manish', 'Ankit', 'Kunal', 'Sumit', 'Yash', 'Arjun', 'Nitin', 'Gaurav', 'Harsh', 'Lalit', 'Tarun'];
const FIRST_F = ['Priya', 'Pooja', 'Neha', 'Anjali', 'Kavya', 'Riya', 'Sneha', 'Divya', 'Komal', 'Shalini', 'Payal', 'Muskan', 'Khushi', 'Nandini', 'Sakshi', 'Jyoti', 'Rani', 'Tanya'];
const SURNAMES = ['Sahu', 'Verma', 'Yadav', 'Patel', 'Sharma', 'Netam', 'Markam', 'Dhruw', 'Sinha', 'Nishad', 'Kanwar', 'Mandavi', 'Thakur', 'Dewangan', 'Baghel', 'Tandon', 'Kashyap', 'Painkra'];
const genName = (female) => `${pick(female ? FIRST_F : FIRST_M)} ${pick(SURNAMES)}`;

// Subject difficulty offsets (Maths/English a bit harder, Hindi easier)
const SUBJECT_OFFSET = { Hindi: 5, English: -4, Mathematics: -6, Science: -2, 'Social Science': 2, Sanskrit: 3 };

const EXAMS = [
  { name: 'Unit Test 1', type: 'UNIT', daysAgo: 95 },
  { name: 'Half Yearly Examination', type: 'TERM', daysAgo: 35 },
];

async function main() {
  const client = await pool.connect();
  try {
    // ── Reference data ────────────────────────────────────────────────────
    const { rows: [year] } = await client.query(`SELECT id FROM sd_academic_years WHERE is_active = true ORDER BY id DESC LIMIT 1`);
    if (!year) throw new Error('No active academic year found.');
    const { rows: subjects } = await client.query(
      `SELECT id, name FROM sd_subjects WHERE name IN ('Hindi','English','Mathematics','Science','Social Science') ORDER BY id`);
    const { rows: qRows } = await client.query(
      `SELECT id, class_id, subject_id, max_marks, lo_id FROM sd_questions
       WHERE is_active = true AND academic_year_id = $1 ORDER BY class_id, subject_id, sort_order, id`, [year.id]);
    const questions = {}; // "class:subject" -> [q]
    qRows.forEach((q) => { (questions[`${q.class_id}:${q.subject_id}`] ||= []).push(q); });
    const classesWithQs = [...new Set(qRows.map((q) => Number(q.class_id)))].sort((a, b) => a - b);
    const classPool = classesWithQs.length >= 2 ? classesWithQs : [6, 7, 8];

    const { rows: asTblCols } = await client.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'sd_assessment_subjects'`);
    const hasAssessSubjects = ['assessment_id', 'subject_id'].every((c) => asTblCols.some((r) => r.column_name === c));

    // ── Which districts are empty? ────────────────────────────────────────
    const { rows: districts } = await client.query(`
      SELECT sc.district_cd, MIN(sc.district_name) AS district_name
      FROM sd_schools sc
      GROUP BY sc.district_cd
      HAVING NOT EXISTS (
        SELECT 1 FROM sd_assessments a JOIN sd_schools s2 ON s2.udise_code = a.school_udise
        WHERE s2.district_cd = sc.district_cd)
      ORDER BY sc.district_cd`);

    console.log(`Active year id ${year.id}; subjects: ${subjects.map((s) => s.name).join(', ')}`);
    console.log(`Classes used (have questions): ${classPool.join(', ')}`);
    console.log(`Empty districts to seed: ${districts.length}`);
    if (districts.length === 0) { console.log('Nothing to do.'); return; }

    // Per-district target average, spread across ~42-82%
    const plan = districts.map((d, i) => ({
      ...d,
      base: clamp(Math.round(42 + ((i * 37) % 41) + randInt(-2, 2)), 40, 84),
    }));
    plan.forEach((d) => console.log(`  ${d.district_cd}  ${d.district_name.padEnd(34)} target avg ~${d.base}%`));

    if (!APPLY) {
      console.log('\nDry run only. Re-run with --apply to write this data.');
      return;
    }

    await client.query('BEGIN');

    await client.query(`
      CREATE TABLE IF NOT EXISTS sd_demo_seed_rows (
        tbl        text        NOT NULL,
        row_id     bigint      NOT NULL,
        batch      text        NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows: [{ n: already }] } = await client.query(
      `SELECT COUNT(*)::int AS n FROM sd_demo_seed_rows WHERE batch = $1`, [BATCH]);
    if (already > 0) throw new Error(`Batch ${BATCH} already seeded (${already} rows). Run remove_demo_data.js first.`);

    const track = {}; // tbl -> [ids]
    const remember = (tbl, ids) => { (track[tbl] ||= []).push(...ids); };

    // One random, never-disclosed password for every demo account (not a usable login).
    const passwordHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);

    let nSchools = 0, nStudents = 0, nTeachers = 0, nExams = 0, nMarks = 0, nQMarks = 0;

    for (const d of plan) {
      // 3 schools from 3 different blocks (deterministic choice)
      const { rows: schools } = await client.query(`
        SELECT DISTINCT ON (block_cd) udise_code, block_cd
        FROM sd_schools WHERE district_cd = $1
        ORDER BY block_cd, udise_code
        LIMIT 3`, [d.district_cd]);

      let tNo = 0;
      for (const sc of schools) {
        nSchools++;
        const schoolBase = d.base + randInt(-6, 6);
        // two different classes for this school
        const c1 = pick(classPool);
        let c2 = pick(classPool); let guard = 0;
        while (c2 === c1 && guard++ < 10) c2 = pick(classPool);
        const classIds = c1 === c2 ? [c1] : [c1, c2];

        for (const classId of classIds) {
          // Teacher for this class
          tNo++;
          const female = rnd() > 0.5;
          const tName = genName(female);
          const username = `demo.${d.district_cd}.${String(tNo).padStart(2, '0')}`;
          const { rows: [t] } = await client.query(
            `INSERT INTO sd_users (username, password_hash, full_name, email, role, scope_type, scope_value, primary_udise, is_active)
             VALUES ($1,$2,$3,NULL,'TEACHER','school',$4,$5,true) RETURNING id`,
            [username, passwordHash, tName, String(sc.udise_code), sc.udise_code]);
          remember('sd_users', [t.id]); nTeachers++;
          const { rows: [ta] } = await client.query(
            `INSERT INTO sd_teacher_assignments (user_id, school_udise, class_id, academic_year_id, is_active)
             VALUES ($1,$2,$3,$4,true) RETURNING id`, [t.id, sc.udise_code, classId, year.id]);
          remember('sd_teacher_assignments', [ta.id]);

          // Students (~15), each with an "ability" around the school base
          const count = randInt(13, 17);
          const vals = []; const params = [];
          const ability = [];
          for (let r = 1; r <= count; r++) {
            const f = rnd() > 0.49;
            const o = params.length;
            vals.push(`($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5},$${o + 6},true)`);
            params.push(sc.udise_code, classId, year.id, r, genName(f), f ? 'F' : 'M');
            ability.push(schoolBase + randInt(-16, 16));
          }
          const { rows: studs } = await client.query(
            `INSERT INTO sd_students (school_udise, class_id, academic_year_id, roll_number, student_name, gender, is_active)
             VALUES ${vals.join(',')} RETURNING id`, params);
          remember('sd_students', studs.map((s) => s.id)); nStudents += studs.length;

          // Exams
          for (const ex of EXAMS) {
            const { rows: [a] } = await client.query(
              `INSERT INTO sd_assessments (academic_year_id, school_udise, class_id, assessment_name, assessment_type, status,
                                           total_students, students_entered, created_by, submitted_at, submitted_by, notes,
                                           created_at, updated_at)
               VALUES ($1,$2,$3,$4,$5,'SUBMITTED',$6,$6,$7, NOW() - ($8 || ' days')::interval, $7, 'DEMO_SEED',
                       NOW() - ($9 || ' days')::interval, NOW() - ($8 || ' days')::interval)
               RETURNING id`,
              [year.id, sc.udise_code, classId, ex.name, ex.type, studs.length, t.id, ex.daysAgo - 2, ex.daysAgo]);
            remember('sd_assessments', [a.id]); nExams++;

            if (hasAssessSubjects) {
              for (const sub of subjects) {
                await client.query(
                  `INSERT INTO sd_assessment_subjects (assessment_id, subject_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
                  [a.id, sub.id]);
              }
            }

            // Subject marks: ability + subject offset + exam noise (half-yearly slightly better)
            const examLift = ex.type === 'TERM' ? 2 : 0;
            const mVals = []; const mParams = [];
            studs.forEach((s, i) => {
              for (const sub of subjects) {
                const absent = rnd() < 0.04;
                const marks = absent ? null
                  : clamp(Math.round(ability[i] + (SUBJECT_OFFSET[sub.name] || 0) + examLift + randInt(-8, 8)), 4, 99);
                const o = mParams.length;
                mVals.push(`($${o + 1},$${o + 2},$${o + 3},$${o + 4},100,$${o + 5},'MANUAL',$${o + 6})`);
                mParams.push(a.id, s.id, sub.id, marks, absent, t.id);
              }
            });
            const { rows: mIds } = await client.query(
              `INSERT INTO sd_subject_marks (assessment_id, student_id, subject_id, marks_obtained, max_marks, is_absent, data_source, created_by)
               VALUES ${mVals.join(',')} RETURNING id`, mParams);
            remember('sd_subject_marks', mIds.map((r) => r.id)); nMarks += mIds.length;

            // Question-wise marks for subjects that have questions for this class (up to 6 questions)
            const qVals = []; const qParams = [];
            for (const sub of subjects) {
              const qs = (questions[`${classId}:${sub.id}`] || []).slice(0, 6);
              if (qs.length === 0) continue;
              studs.forEach((s, i) => {
                qs.forEach((q, qi) => {
                  const max = Number(q.max_marks) || 10;
                  // later questions are a little harder, so LO diagnostics show variation
                  const pct = clamp((ability[i] + (SUBJECT_OFFSET[sub.name] || 0) - qi * 3 + randInt(-18, 14)) / 100, 0, 1);
                  const o = qParams.length;
                  qVals.push(`($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5},$${o + 6},$${o + 7},false,$${o + 8})`);
                  qParams.push(a.id, s.id, sub.id, q.id, q.lo_id, Math.round(pct * max), max, t.id);
                });
              });
            }
            if (qVals.length) {
              const { rows: qIds } = await client.query(
                `INSERT INTO sd_question_marks (assessment_id, student_id, subject_id, question_id, lo_id, marks_obtained, max_marks, is_absent, created_by)
                 VALUES ${qVals.join(',')} RETURNING id`, qParams);
              remember('sd_question_marks', qIds.map((r) => r.id)); nQMarks += qIds.length;
            }
          }
        }
      }
      process.stdout.write(`  seeded ${d.district_name}\n`);
    }

    // Record every inserted id for clean removal
    for (const [tbl, ids] of Object.entries(track)) {
      for (let i = 0; i < ids.length; i += 1000) {
        const chunk = ids.slice(i, i + 1000);
        await client.query(
          `INSERT INTO sd_demo_seed_rows (tbl, row_id, batch) SELECT $1, unnest($2::bigint[]), $3`,
          [tbl, chunk, BATCH]);
      }
    }

    await client.query('COMMIT');
    console.log(`\n✓ Demo data committed (batch ${BATCH})`);
    console.log(`  districts ${plan.length} · schools ${nSchools} · teachers ${nTeachers} · students ${nStudents}`);
    console.log(`  exams ${nExams} · subject marks ${nMarks} · question marks ${nQMarks}`);
    console.log('  Remove any time with: node migrations/remove_demo_data.js');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('✗ Seeding failed, nothing was saved:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
