// One student's full UDISE+ record in a side panel, for the school login:
// standing in the class and school, a three-session timeline of class,
// school and marks, identity, family and contact, health, schemes and
// activities. Data: GET /principal/udise-students/:id (schoolStudent.service.js).
import { useEffect, useState } from 'react';
import { Drawer } from '@mui/material';
import {
  X, Phone, MapPin, IdCard, HeartPulse, HandCoins, Sparkles, Users, School, TrendingUp, TrendingDown,
  CalendarCheck, Award, AlertTriangle, ArrowRight,
} from 'lucide-react';
import { principalApi } from '../../services/api';
import './StudentProfile.css';

const GROUP = {
  top: { label: 'Top 5%', hi: 'टॉप 5%', color: '#059669' },
  middle: { label: 'Between', hi: 'बीच वाले', color: '#0284c7' },
  below: { label: 'Below average', hi: 'औसत से नीचे', color: '#ea580c' },
};
const title = (s) => String(s || '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const fmtDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null);
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function Field({ label, hi, value, wide }) {
  return (
    <div className={`sp-field ${wide ? 'wide' : ''}`}>
      <dt>{label}{hi && <small lang="hi">{hi}</small>}</dt>
      <dd>{value ?? <span className="sp-none">—</span>}</dd>
    </div>
  );
}

function Card({ icon, title: t, hi, color, children }) {
  return (
    <section className="sp-card" style={{ '--c': color }}>
      <header>
        <span className="sp-card-icon" aria-hidden="true">{icon}</span>
        <h4>{t}<small lang="hi">{hi}</small></h4>
      </header>
      {children}
    </section>
  );
}

function YesNo({ value }) {
  const tone = value === 'Yes' ? 'yes' : value === 'No' ? 'no' : 'na';
  return <span className={`sp-yn ${tone}`}>{value}</span>;
}

function Standing({ s }) {
  if (!s) {
    return (
      <div className="sp-standing empty" lang="hi">
        इस बच्चे के पिछली परीक्षा के अंक दर्ज नहीं हैं, इसलिए कक्षा में स्थान नहीं निकाला जा सका।
      </div>
    );
  }
  const g = GROUP[s.classGroup] || GROUP.middle;
  const vsClass = Math.round((s.marks - s.classAvg) * 10) / 10;
  const change = s.prev != null ? Math.round((s.marks - s.prev) * 10) / 10 : null;
  return (
    <div className="sp-standing">
      <div className="sp-score" style={{ '--c': s.marks < 33 ? '#e11d48' : g.color }}>
        <span className="sp-score-ring" style={{ '--p': Math.min(100, s.marks) }}>
          <b>{s.marks}<small>%</small></b>
        </span>
        <span className="sp-score-cap">{s.exam} exam</span>
      </div>
      <ul className="sp-stats">
        <li><span>Rank in class</span><b>{s.classRank} <small>of {s.classSize}</small></b></li>
        <li><span>Rank in school</span><b>{s.schoolRank} <small>of {s.schoolSize}</small></b></li>
        <li>
          <span>vs class average ({s.classAvg}%)</span>
          <b className={vsClass >= 0 ? 'up' : 'down'}>{vsClass > 0 ? '+' : ''}{vsClass}</b>
        </li>
        <li>
          <span>Change from last year</span>
          {change == null ? <b className="sp-muted">No earlier marks</b> : (
            <b className={change >= 0 ? 'up' : 'down'}>
              {change >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />} {change > 0 ? '+' : ''}{change}
            </b>
          )}
        </li>
      </ul>
      <div className="sp-tags">
        <span className="sp-tag" style={{ '--c': g.color }}>In class: {g.label} <i lang="hi">{g.hi}</i></span>
        {s.group && <span className="sp-tag" style={{ '--c': GROUP[s.group].color }}>In school: {GROUP[s.group].label}</span>}
        {s.marks < 33 && <span className="sp-tag" style={{ '--c': '#e11d48' }}><AlertTriangle size={12} /> Below 33%</span>}
      </div>
    </div>
  );
}

function Timeline({ items }) {
  const ordered = [...items].reverse();
  return (
    <ol className="sp-timeline">
      {ordered.map((x, i) => (
        <li key={x.session} className={x.sameSchool ? '' : 'moved'}>
          <div className="sp-tl-head">
            <span className="sp-tl-year">{x.session}</span>
            {x.cls && <span className="sp-tl-class">{x.cls}{x.sec ? `-${x.sec}` : ''}</span>}
          </div>
          <div className="sp-tl-marks">
            {x.marks != null ? <b style={{ color: x.marks < 33 ? '#e11d48' : '#0d1f1e' }}>{x.marks}%</b> : <span className="sp-muted">{x.note || 'No marks'}</span>}
          </div>
          <div className="sp-tl-meta">
            {x.attendance != null && <span><CalendarCheck size={12} /> {x.attendance} days</span>}
            {x.result && <span><Award size={12} /> {x.result}</span>}
          </div>
          <div className="sp-tl-school">
            <School size={12} aria-hidden="true" />
            {x.school ? (
              <span>{x.sameSchool ? 'This school' : title(x.school)}{!x.sameSchool && x.place ? `, ${title(x.place)}` : ''}</span>
            ) : <span className="sp-muted">School not known</span>}
          </div>
          {i < ordered.length - 1 && <ArrowRight className="sp-tl-arrow" size={16} aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

export default function StudentProfile({ id, year, udise, standing, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    setData(null);
    setError('');
    principalApi.getUdiseStudent(id, { year, udise: udise || undefined })
      .then((res) => { if (live) setData(res.data); })
      .catch((err) => { if (live) setError(err.response?.data?.error || 'Could not load this student.'); });
    return () => { live = false; };
  }, [id, year, udise]);

  const p = data?.profile;
  return (
    <Drawer anchor="right" open={Boolean(id)} onClose={onClose} PaperProps={{ className: 'sp-paper' }}>
      <div className="sp">
        <header className="sp-hero">
          <button type="button" className="sp-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
          <span className="sp-avatar" aria-hidden="true">{initials(p?.name || standing?.name)}</span>
          <div className="sp-hero-text">
            <h3>{title(p?.name || standing?.name) || 'Student'}</h3>
            <p>
              {p ? `${p.classLabel}${p.sec ? `-${p.sec}` : ''}` : ''}
              {p?.pen ? ` · PEN ${p.pen}` : ''}
            </p>
            {p && (
              <div className="sp-chips">
                {p.gender && <span>{p.gender}</span>}
                {p.age != null && <span>{p.age} years</span>}
                {p.category && <span>{p.category}</span>}
                {p.status && <span className="ok">{p.status}</span>}
                {p.repeater && <span className="warn">Repeating the class</span>}
                {p.lastYear === 'Another school' && <span className="info">Joined from another school</span>}
              </div>
            )}
          </div>
        </header>

        <div className="sp-body">
          {error && <div className="sp-state err"><AlertTriangle size={16} /> {error}</div>}
          {!error && !data && <div className="sp-state"><span className="sp-spin" /> Reading the UDISE+ record…</div>}

          {data && (
            <>
              <Card icon={<Award size={16} />} title="Marks and standing" hi="अंक और स्थान" color="#0d7f74">
                <Standing s={standing} />
              </Card>

              {data.timeline.length > 0 && (
                <Card icon={<TrendingUp size={16} />} title="Three years at a glance" hi="तीन साल का सफ़र" color="#0284c7">
                  <Timeline items={data.timeline} />
                </Card>
              )}

              <div className="sp-grid">
                <Card icon={<IdCard size={16} />} title="Identity" hi="पहचान" color="#7c3aed">
                  <dl className="sp-fields">
                    <Field label="PEN" value={p.pen} />
                    <Field label="Admission no." hi="प्रवेश क्रमांक" value={p.admissionNo} />
                    <Field label="Roll no." value={p.rollNo} />
                    <Field label="Date of birth" hi="जन्म तिथि" value={fmtDate(p.dob)} />
                    <Field label="Admitted on" hi="प्रवेश तिथि" value={fmtDate(p.admissionDate)} />
                    <Field label="Last year" hi="पिछले साल" value={p.lastYear} />
                    <Field label="Minority" value={p.minority} />
                    <Field label="APAAR ID" value={data.ids.apaar && <YesNo value={data.ids.apaar} />} />
                    <Field label="Aadhaar given" value={data.ids.aadhaarGiven && <YesNo value={data.ids.aadhaarGiven} />} />
                    <Field label="Aadhaar verified" value={data.ids.aadhaarVerified && <YesNo value={data.ids.aadhaarVerified} />} />
                  </dl>
                </Card>

                <Card icon={<HeartPulse size={16} />} title="Health" hi="स्वास्थ्य" color="#db2777">
                  <dl className="sp-fields">
                    <Field label="Height" hi="लंबाई" value={data.health.heightCm && `${data.health.heightCm} cm`} />
                    <Field label="Weight" hi="वज़न" value={data.health.weightKg && `${data.health.weightKg} kg`} />
                    <Field label="BMI" value={data.health.bmi} />
                    <Field label="Special needs (CWSN)" hi="दिव्यांग" value={data.health.cwsn && <YesNo value={data.health.cwsn} />} />
                    {data.health.impairmentPercent != null && <Field label="Impairment" value={`${data.health.impairmentPercent}%`} />}
                  </dl>
                </Card>
              </div>

              {data.family && (
                <Card icon={<Users size={16} />} title="Family and contact" hi="परिवार और संपर्क" color="#ea580c">
                  <dl className="sp-fields">
                    <Field label="Father" hi="पिता" value={data.family.father && title(data.family.father)} />
                    <Field label="Mother" hi="माता" value={data.family.mother && title(data.family.mother)} />
                    {data.family.guardian && <Field label="Guardian" hi="अभिभावक" value={title(data.family.guardian)} />}
                    <Field label="Mobile" hi="मोबाइल" value={data.family.mobile.length ? (
                      <span className="sp-phones">
                        {data.family.mobile.map((m) => <a key={m} href={`tel:${m}`}><Phone size={12} /> {m}</a>)}
                      </span>
                    ) : null} />
                    <Field wide label="Address" hi="पता" value={data.family.address && (
                      <span className="sp-addr"><MapPin size={12} /> {title(data.family.address)}{data.family.pin ? `, ${data.family.pin}` : ''}</span>
                    )} />
                  </dl>
                </Card>
              )}

              <div className="sp-grid">
                <Card icon={<HandCoins size={16} />} title="Schemes and scholarships" hi="योजनाएँ और छात्रवृत्ति" color="#059669">
                  {data.welfare.length ? (
                    <ul className="sp-list">
                      {data.welfare.map((w) => (
                        <li key={w.label}><span>{w.label}<small lang="hi">{w.hi}</small></span>{['Yes', 'No', 'Not applicable'].includes(w.value) ? <YesNo value={w.value} /> : <b>{w.value}</b>}</li>
                      ))}
                    </ul>
                  ) : <p className="sp-muted">Not recorded.</p>}
                </Card>
                <Card icon={<Sparkles size={16} />} title="Activities" hi="गतिविधियाँ" color="#d97706">
                  {data.activities.length ? (
                    <ul className="sp-list">
                      {data.activities.map((w) => (
                        <li key={w.label}><span>{w.label}<small lang="hi">{w.hi}</small></span><YesNo value={w.value} /></li>
                      ))}
                    </ul>
                  ) : <p className="sp-muted">Not recorded.</p>}
                </Card>
              </div>

              <p className="sp-foot">
                Source: {data.source}.
                {!data.family && ' Contact details are shown only to the school\'s own login.'}
              </p>
            </>
          )}
        </div>
      </div>
    </Drawer>
  );
}
