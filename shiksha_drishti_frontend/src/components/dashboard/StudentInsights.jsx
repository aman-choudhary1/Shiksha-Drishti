// Student Insights: two academic years of the UDISE+ student register
// (2025-26 and 2026-27) for the State Administrator. One tab per year with an
// in-depth profile, and a comparison tab that follows every 2025-26 student
// into 2026-27 (promoted, repeated, moved, pending, not found).
// Data comes from a pre-built snapshot (see backend studentInsights.service).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import {
  Users, UserRound, Accessibility, UserPlus, Repeat, Clock, IdCard, ShieldCheck, RefreshCw,
  GraduationCap, School, MapPin, TrendingUp, TrendingDown, ArrowRight, Layers, BarChart3,
  Activity, AlertTriangle, ArrowLeftRight, Sparkles, Database, Smartphone, Search,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer,
  PieChart, Pie, Cell, ComposedChart, Line, LabelList,
} from 'recharts';
import { stateApi } from '../../services/api';
import {
  KpiGrid, KpiCard, PageHead, SectionCard, Pill, ChartTooltip, ChartEmpty, CHART_COLORS, axisProps, gridProps,
} from './stateKit';
import './StudentInsights.css';

const Y1 = '2025-26';
const Y2 = '2026-27';
const C1 = '#8b5cf6'; // 2025-26
const C2 = '#0ea5e9'; // 2026-27
const GIRL = '#ec4899';
const BOY = '#4f46e5';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const lakh = (n) => {
  const v = Number(n || 0);
  if (Math.abs(v) >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`;
  if (Math.abs(v) >= 1e5) return `${(v / 1e5).toFixed(2)} L`;
  return fmt(v);
};
const title = (s) => String(s || '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const signed = (v, unit = '') => `${v > 0 ? '+' : ''}${typeof v === 'number' ? v.toLocaleString('en-IN', { maximumFractionDigits: 1 }) : v}${unit}`;

/* +/- chip. goodUp: is a rise good news? */
function Delta({ value, unit = '%', goodUp = true, small = false }) {
  const v = Number(value) || 0;
  if (Math.abs(v) < 0.05) return <span className={`si-delta flat ${small ? 'sm' : ''}`}>0{unit}</span>;
  const good = goodUp ? v > 0 : v < 0;
  return (
    <span className={`si-delta ${good ? 'good' : 'bad'} ${small ? 'sm' : ''}`}>
      {v > 0 ? <TrendingUp size={small ? 11 : 13} /> : <TrendingDown size={small ? 11 : 13} />}
      {signed(Math.round(v * 10) / 10, unit)}
    </span>
  );
}

function Meter({ pct, color = '#4f46e5' }) {
  return <div className="sdx-meter" style={{ '--c': color }}><span style={{ width: `${Math.max(0, Math.min(100, pct || 0))}%` }} /></div>;
}

function Legend({ items }) {
  return <div className="sdx-legend">{items.map(([label, color]) => <span key={label}><i style={{ background: color }} />{label}</span>)}</div>;
}

/* label / big value / caption, used inside cards */
function Stat({ label, value, sub, color = '#0f172a' }) {
  return (
    <div className="si-stat">
      <div className="si-stat-label">{label}</div>
      <div className="si-stat-value" style={{ color }}>{value}</div>
      {sub && <div className="si-stat-sub">{sub}</div>}
    </div>
  );
}

/* ───────────────────────────── Year tab ───────────────────────────── */
function YearView({ data, onDrill }) {
  const k = data.kpis;
  const [sortKey, setSortKey] = useState('active');
  const [q, setQ] = useState('');
  const geo = useMemo(() => {
    const rows = (data.geo || []).filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase()));
    return [...rows].sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0));
  }, [data.geo, sortKey, q]);
  const unit = data.geoLevel === 'block' ? 'Block' : 'District';
  const maxActive = Math.max(1, ...(data.geo || []).map((g) => g.active));

  const readiness = [
    ['PEN generated', k.penPct, '#4f46e5'],
    ['Aadhaar verified', k.aadhaarPct, '#0ea5e9'],
    ['APAAR ID created', k.apaarPct, '#8b5cf6'],
    ['Valid mobile number', k.mobilePct, '#10b981'],
    ['Digital device at home', k.digitalPct, '#f59e0b'],
    ['Scholarship (state / central)', k.scholarshipPct, '#ec4899'],
  ];
  const inclusion = [
    ['BPL families', k.bpl, k.bplPct, '#f59e0b'],
    ['EWS', k.ews, k.ewsPct, '#14b8a6'],
    ['CWSN (special needs)', k.cwsn, k.cwsnPct, '#8b5cf6'],
    ['Gifted children', k.gifted, k.active ? (k.gifted / k.active) * 100 : 0, '#ec4899'],
  ];
  const levelColors = ['#f59e0b', '#4f46e5', '#0ea5e9', '#10b981', '#ec4899'];
  const levelTotal = data.levels.reduce((a, l) => a + l.active, 0);

  return (
    <div className="sdx-page">
      <KpiGrid cols={4}>
        <KpiCard label="Active Students" value={lakh(k.active)} icon={<Users size={20} />} color="#4f46e5" gradientTo="#818cf8"
          badge={data.year} waveTop="55%" sub={`${fmt(k.total)} records incl. other statuses`} />
        <KpiCard label="Girls" value={`${k.girlsPct}%`} icon={<UserRound size={20} />} color="#db2777" gradientTo="#f472b6"
          badge={`GPI ${k.gpi}`} progress={k.girlsPct} sub={`${fmt(k.girls)} girls · ${fmt(k.boys)} boys`} />
        <KpiCard label="New Admissions" value={fmt(k.newAdm)} icon={<UserPlus size={20} />} color="#059669" gradientTo="#34d399"
          badge={`${k.newAdmPct}%`} progress={k.newAdmPct} sub="No class recorded in the previous year" />
        <KpiCard label="CWSN Students" value={fmt(k.cwsn)} icon={<Accessibility size={20} />} color="#7c3aed" gradientTo="#a78bfa"
          badge={`${k.cwsnPct}%`} progress={k.cwsnPct * 10} sub="Children with special needs" />
        <KpiCard label="Repeaters" value={fmt(k.repeater)} icon={<Repeat size={20} />} color="#ea580c" gradientTo="#fbbf24"
          badge={`${k.repeaterPct}%`} progress={k.repeaterPct * 5} sub="Same class as the previous year" />
        <KpiCard label="Over-age (2+ yrs)" value={`${k.overagePct}%`} icon={<Clock size={20} />} color="#e11d48" gradientTo="#fb7185"
          badge={fmt(k.overage)} progress={k.overagePct} sub="Older than the age for their class" />
        <KpiCard label="APAAR ID" value={`${k.apaarPct}%`} icon={<IdCard size={20} />} color="#0284c7" gradientTo="#38bdf8"
          badge={fmt(k.apaar)} progress={k.apaarPct} sub="One Nation One Student ID" />
        <KpiCard label="Aadhaar Verified" value={`${k.aadhaarPct}%`} icon={<ShieldCheck size={20} />} color="#0d9488" gradientTo="#2dd4bf"
          badge={fmt(k.aadhaar)} progress={k.aadhaarPct} sub="UUID verified with UIDAI" />
      </KpiGrid>

      <div className="sdx-split">
        <SectionCard icon={<BarChart3 size={18} />} title="Class-wise Enrolment" subtitle="Active students in each class, girls and boys" color="#4f46e5">
          {data.classes.length ? (
            <>
              <ResponsiveContainer width="100%" height={330}>
                <BarChart key={data.classes.length} data={data.classes.filter((c) => c.active > 0)} margin={{ top: 10, right: 8, left: 4, bottom: 0 }} barCategoryGap="22%">
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} interval={0} angle={-35} textAnchor="end" height={64} tickFormatter={(v) => v.replace('Class ', '').replace('Balvatika ', 'BV')} />
                  <YAxis {...axisProps} tickFormatter={lakh} width={56} />
                  <RTooltip content={<ChartTooltip unit="" />} cursor={{ fill: 'rgba(79,70,229,0.06)' }} />
                  <Bar dataKey="boys" name="Boys (students)" stackId="g" fill={BOY} />
                  <Bar dataKey="girls" name="Girls (students)" stackId="g" fill={GIRL} radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
              <Legend items={[['Boys', BOY], ['Girls', GIRL]]} />
            </>
          ) : <ChartEmpty />}
        </SectionCard>

        <SectionCard icon={<Layers size={18} />} title="Stage-wise Share" subtitle="Where the students are, by school stage" color="#0ea5e9">
          <div className="si-donut">
            <ResponsiveContainer width="100%" height={210}>
              <PieChart key={levelTotal}>
                <Pie data={data.levels} dataKey="active" nameKey="label" innerRadius={62} outerRadius={92} paddingAngle={2} stroke="none">
                  {data.levels.map((l, i) => <Cell key={l.key} fill={levelColors[i]} />)}
                </Pie>
                <RTooltip content={<ChartTooltip unit="" />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="si-donut-center"><b>{lakh(levelTotal)}</b><span>students</span></div>
          </div>
          <div className="sdx-rows">
            {data.levels.map((l, i) => (
              <div key={l.key} className="sdx-row" style={{ '--c': levelColors[i] }}>
                <span className="si-swatch" style={{ background: levelColors[i] }} />
                <div style={{ minWidth: 0 }}>
                  <div className="sdx-row-name">{l.label}</div>
                  <div className="sdx-row-sub">{l.girlsPct}% girls</div>
                </div>
                <div className="sdx-row-val">{lakh(l.active)}<small>{levelTotal ? Math.round((l.active / levelTotal) * 1000) / 10 : 0}%</small></div>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      <div className="sdx-split even">
        <SectionCard icon={<Activity size={18} />} title="Risk by Class" subtitle="Repeaters and over-age students as % of each class" color="#e11d48">
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart key={data.classes.length} data={data.classes.filter((c) => /^\d+$/.test(c.class) && Number(c.class) <= 12)} margin={{ top: 10, right: 10, left: -8, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="class" {...axisProps} />
              <YAxis {...axisProps} unit="%" />
              <RTooltip content={<ChartTooltip />} />
              <Bar dataKey="overagePct" name="Over-age" fill="#fda4af" radius={[6, 6, 0, 0]} maxBarSize={26} />
              <Line type="monotone" dataKey="repeaterPct" name="Repeaters" stroke="#ea580c" strokeWidth={2.5} dot={{ r: 3.5 }} />
            </ComposedChart>
          </ResponsiveContainer>
          <Legend items={[['Over-age %', '#fda4af'], ['Repeaters %', '#ea580c']]} />
        </SectionCard>

        <SectionCard icon={<Users size={18} />} title="Social Category" subtitle="Active students by category, with the girls' share" color="#8b5cf6">
          <div className="sdx-rows">
            {data.category.filter((c) => c.key !== '0').map((c, i) => {
              const share = k.active ? (c.active / k.active) * 100 : 0;
              const col = CHART_COLORS[(i + 1) % CHART_COLORS.length];
              return (
                <div key={c.key} className="sdx-row" style={{ '--c': col }}>
                  <span className="sdx-dot-icon" style={{ '--c': col }}><Users /></span>
                  <div style={{ minWidth: 0 }}>
                    <div className="sdx-row-name">{c.label}</div>
                    <div className="sdx-row-sub">{fmt(c.girls)} girls · {fmt(c.boys)} boys · {c.active ? Math.round((c.girls / c.active) * 1000) / 10 : 0}% girls</div>
                    <Meter pct={share} color={col} />
                  </div>
                  <div className="sdx-row-val">{lakh(c.active)}<small>{Math.round(share * 10) / 10}%</small></div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      </div>

      <div className="sdx-split even">
        <SectionCard icon={<Database size={18} />} title="Identity & Digital Readiness" subtitle="Share of active students with each record in place" color="#0ea5e9">
          <div className="si-meters">
            {readiness.map(([label, v, c]) => (
              <div key={label} className="si-meter-row">
                <span>{label}</span>
                <Meter pct={v} color={c} />
                <b style={{ color: c }}>{v}%</b>
              </div>
            ))}
          </div>
        </SectionCard>
        <SectionCard icon={<Sparkles size={18} />} title="Inclusion & Last Year's Outcomes" subtitle="Equity groups now, and how these students did in the previous year" color="#10b981">
          <div className="si-stat-grid">
            {inclusion.map(([label, n, p, c]) => <Stat key={label} label={label} value={fmt(n)} sub={`${Math.round(p * 10) / 10}% of active`} color={c} />)}
            <Stat label="Avg attendance last year" value={`${k.avgAttendance} days`} sub="Where recorded" color="#4f46e5" />
            <Stat label="Avg marks last year" value={`${k.avgMarks}%`} sub="Where recorded" color="#0ea5e9" />
            <Stat label="Passed last year" value={`${k.prevPassPct}%`} sub="Of students with a result" color="#059669" />
            <Stat label="Medium of instruction" value={`${k.moiHindiPct}% Hindi`} sub={`${k.moiEnglishPct}% English`} color="#ea580c" />
          </div>
        </SectionCard>
      </div>

      {data.geo?.length > 0 && (
        <SectionCard
          icon={<MapPin size={18} />}
          title={`${unit}-wise Profile`}
          subtitle={`Every ${unit.toLowerCase()} side by side. ${data.geoLevel === 'district' ? 'Click a district to see its blocks.' : 'Click a block to focus on it.'}`}
          color="#4f46e5"
          action={(
            <div className="si-actions">
              <label className="sdx-search"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${unit.toLowerCase()}`} /></label>
              <select className="sdx-select" value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
                <option value="active">Sort: students</option>
                <option value="girlsPct">Sort: girls %</option>
                <option value="overagePct">Sort: over-age %</option>
                <option value="repeaterPct">Sort: repeaters %</option>
                <option value="apaarPct">Sort: APAAR %</option>
                <option value="aadhaarPct">Sort: Aadhaar %</option>
                <option value="cwsn">Sort: CWSN</option>
              </select>
            </div>
          )}
        >
          <TableContainer className="sdx-table" sx={{ maxHeight: 560 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {['#', unit, 'Active students', 'Schools', 'Girls %', 'CWSN', 'Repeaters %', 'Over-age %', 'APAAR %', 'Aadhaar %', 'Avg attendance'].map((h) => <TableCell key={h}>{h}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {geo.map((g, i) => (
                  <TableRow key={g.code} hover sx={{ cursor: 'pointer' }} onClick={() => onDrill(g.code)}>
                    <TableCell><span className={`sdx-rank ${i < 3 ? `g${i + 1}` : ''}`}>{i + 1}</span></TableCell>
                    <TableCell sx={{ fontWeight: 800, color: '#0f172a', minWidth: 170 }}>{title(g.name)}</TableCell>
                    <TableCell sx={{ minWidth: 150 }}>
                      <b>{fmt(g.active)}</b>
                      <Meter pct={(g.active / maxActive) * 100} color="#4f46e5" />
                    </TableCell>
                    <TableCell>{fmt(g.schools)}</TableCell>
                    <TableCell>{g.girlsPct}%</TableCell>
                    <TableCell>{fmt(g.cwsn)}</TableCell>
                    <TableCell><Pill color={g.repeaterPct > k.repeaterPct ? '#ea580c' : '#059669'}>{g.repeaterPct}%</Pill></TableCell>
                    <TableCell><Pill color={g.overagePct > k.overagePct ? '#e11d48' : '#059669'}>{g.overagePct}%</Pill></TableCell>
                    <TableCell>{g.apaarPct}%</TableCell>
                    <TableCell>{g.aadhaarPct}%</TableCell>
                    <TableCell>{g.avgAttendance ? `${g.avgAttendance} d` : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </SectionCard>
      )}

      <div className="sdx-split">
        <SectionCard icon={<School size={18} />} title="School Size" subtitle={`${fmt(data.schools.schools)} schools with active students · ${data.schools.avgPerSchool} students per school on average`} color="#f59e0b">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart key={data.schools.schools} data={data.schools.buckets} margin={{ top: 22, right: 10, left: -4, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={fmt} />
              <RTooltip content={<ChartTooltip unit="" />} cursor={{ fill: 'rgba(245,158,11,0.08)' }} />
              <Bar dataKey="schools" name="Schools" radius={[8, 8, 0, 0]} maxBarSize={60}>
                {data.schools.buckets.map((b, i) => <Cell key={b.label} fill={i === 0 ? '#fb7185' : CHART_COLORS[i % CHART_COLORS.length]} />)}
                <LabelList dataKey="schools" position="top" formatter={fmt} style={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="si-note">Schools with 20 or fewer students: <b>{fmt(data.schools.buckets[0]?.schools)}</b></div>
        </SectionCard>
        <SectionCard icon={<GraduationCap size={18} />} title="Management & Location" subtitle="Students by school management and rural / urban" color="#14b8a6">
          <div className="sdx-rows">
            {[...data.schools.management.slice(0, 5), ...data.schools.location].map((m, i) => {
              const tot = data.schools.buckets.reduce((a, b) => a + b.students, 0) || 1;
              const col = CHART_COLORS[(i + 2) % CHART_COLORS.length];
              return (
                <div key={`${i}-${m.label}`} className="sdx-row" style={{ '--c': col }}>
                  <span className="si-swatch" style={{ background: col }} />
                  <div style={{ minWidth: 0 }}>
                    <div className="sdx-row-name">{m.label}</div>
                    <div className="sdx-row-sub">{fmt(m.schools)} schools</div>
                    <Meter pct={(m.students / tot) * 100} color={col} />
                  </div>
                  <div className="sdx-row-val">{lakh(m.students)}<small>{Math.round((m.students / tot) * 1000) / 10}%</small></div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      </div>

      <SectionCard icon={<Activity size={18} />} title="Enrolment Status" subtitle="All records in the register, by status code" color="#64748b">
        <div className="si-status">
          {data.statuses.map((st) => (
            <div key={st.code} className="si-status-item">
              <b>{fmt(st.n)}</b>
              <span>{st.label}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

/* ─────────────────────────── Comparison tab ─────────────────────────── */
const OUTCOME_COLORS = {
  promoted: '#10b981', repeated: '#f59e0b', completed: '#4f46e5', pending: '#94a3b8', not_found: '#e11d48', other: '#cbd5e1',
};

function CompareView({ data, onDrill }) {
  const a = data.kpis[Y1];
  const b = data.kpis[Y2];
  const change = b.active - a.active;
  const changePct = a.active ? (change / a.active) * 100 : 0;
  const f = Object.fromEntries(data.funnel.map((x) => [x.key, x]));
  const retained = (f.promoted?.n || 0) + (f.repeated?.n || 0) + (f.completed?.n || 0);
  const movedDistrict = data.movement.find((m) => m.key === 'other_district');
  const [geoSort, setGeoSort] = useState('changePct');
  const unit = data.geoLevel === 'block' ? 'Block' : 'District';

  const indicators = [
    ['Active students', a.active, b.active, 'n', true],
    ['Girls %', a.girlsPct, b.girlsPct, '%', true],
    ['Gender parity index', a.gpi, b.gpi, 'x', true],
    ['CWSN students', a.cwsn, b.cwsn, 'n', true],
    ['New admissions', a.newAdm, b.newAdm, 'n', true],
    ['Repeaters %', a.repeaterPct, b.repeaterPct, '%', false],
    ['Over-age %', a.overagePct, b.overagePct, '%', false],
    ['APAAR ID %', a.apaarPct, b.apaarPct, '%', true],
    ['Aadhaar verified %', a.aadhaarPct, b.aadhaarPct, '%', true],
    ['Valid mobile %', a.mobilePct, b.mobilePct, '%', true],
    ['Digital device %', a.digitalPct, b.digitalPct, '%', true],
    ['Scholarship %', a.scholarshipPct, b.scholarshipPct, '%', true],
    ['Passed previous year %', a.prevPassPct, b.prevPassPct, '%', true],
    ['Avg attendance (days)', a.avgAttendance, b.avgAttendance, 'd', true],
  ];

  const geo = useMemo(() => {
    const dir = ['changePct', 'change', 'retainedPct'].includes(geoSort) ? 1 : -1;
    return [...(data.geo || [])].sort((x, y) => dir * ((x[geoSort] || 0) - (y[geoSort] || 0)));
  }, [data.geo, geoSort]);

  const transitions = data.classTransitions.map((c) => ({
    ...c,
    label: c.label.replace('Class ', '').replace('Balvatika ', 'BV'),
  }));

  return (
    <div className="sdx-page">
      <KpiGrid cols={4}>
        <KpiCard label="Active Students" value={lakh(b.active)} icon={<Users size={20} />} color={change >= 0 ? '#059669' : '#e11d48'}
          gradientTo={change >= 0 ? '#34d399' : '#fb7185'} badge={signed(Math.round(changePct * 10) / 10, '%')} waveTop="55%"
          sub={`${Y1}: ${lakh(a.active)} → ${Y2}: ${lakh(b.active)}`} />
        <KpiCard label="Cohort Retained" value={`${data.cohort ? Math.round((retained / data.cohort) * 1000) / 10 : 0}%`} icon={<ShieldCheck size={20} />}
          color="#4f46e5" gradientTo="#818cf8" badge={lakh(retained)} progress={data.cohort ? (retained / data.cohort) * 100 : 0}
          sub="Promoted, repeated or completed class 12" />
        <KpiCard label="Not Found in 2026-27" value={fmt(f.not_found?.n)} icon={<AlertTriangle size={20} />} color="#e11d48" gradientTo="#fb7185"
          badge={`${f.not_found?.pct || 0}%`} progress={(f.not_found?.pct || 0) * 5} sub="Possible drop-outs: no record anywhere" />
        <KpiCard label="Progression Pending" value={fmt(f.pending?.n)} icon={<Clock size={20} />} color="#64748b" gradientTo="#94a3b8"
          badge={`${f.pending?.pct || 0}%`} progress={(f.pending?.pct || 0) * 5} sub="Record still in an older year" />
        <KpiCard label="Promoted" value={`${f.promoted?.pct || 0}%`} icon={<TrendingUp size={20} />} color="#059669" gradientTo="#34d399"
          badge={lakh(f.promoted?.n)} progress={f.promoted?.pct} sub="Moved up at least one class" />
        <KpiCard label="Repeated Class" value={`${f.repeated?.pct || 0}%`} icon={<Repeat size={20} />} color="#ea580c" gradientTo="#fbbf24"
          badge={fmt(f.repeated?.n)} progress={(f.repeated?.pct || 0) * 5} sub="Same class in both years" />
        <KpiCard label="New Entrants" value={lakh(data.newTotal)} icon={<UserPlus size={20} />} color="#0284c7" gradientTo="#38bdf8"
          badge={Y2} waveTop="60%" sub={`Not in the ${Y1} register`} />
        <KpiCard label="Moved District" value={fmt(movedDistrict?.n)} icon={<ArrowLeftRight size={20} />} color="#7c3aed" gradientTo="#a78bfa"
          badge={`${movedDistrict?.pct || 0}%`} progress={(movedDistrict?.pct || 0) * 10} sub="Now studying in another district" />
      </KpiGrid>

      <div className="sdx-split">
        <SectionCard icon={<GraduationCap size={18} />} title={`Where did the ${Y1} students go?`} subtitle={`${fmt(data.cohort)} active students of ${Y1}, followed into ${Y2} by PEN`} color="#4f46e5">
          <div className="si-flowbar">
            {data.funnel.filter((x) => x.n > 0).map((x) => (
              <span key={x.key} style={{ flexGrow: x.n, background: OUTCOME_COLORS[x.key] }} title={`${x.label}: ${fmt(x.n)} (${x.pct}%)`} />
            ))}
          </div>
          <div className="sdx-rows" style={{ marginTop: 14 }}>
            {data.funnel.filter((x) => x.n > 0).map((x) => (
              <div key={x.key} className="sdx-row" style={{ '--c': OUTCOME_COLORS[x.key] }}>
                <span className="si-swatch" style={{ background: OUTCOME_COLORS[x.key] }} />
                <div style={{ minWidth: 0 }}>
                  <div className="sdx-row-name">{x.label}</div>
                  <Meter pct={x.pct} color={OUTCOME_COLORS[x.key]} />
                </div>
                <div className="sdx-row-val">{x.pct}%<small>{fmt(x.n)}</small></div>
              </div>
            ))}
          </div>
        </SectionCard>
        <SectionCard icon={<ArrowLeftRight size={18} />} title="School Movement" subtitle={`Of the students found in ${Y2}`} color="#7c3aed">
          <div className="sdx-rows">
            {data.movement.map((m, i) => {
              const col = ['#10b981', '#0ea5e9', '#f59e0b', '#7c3aed'][i];
              return (
                <div key={m.key} className="sdx-row" style={{ '--c': col }}>
                  <span className="sdx-dot-icon" style={{ '--c': col }}>{i === 0 ? <School /> : <ArrowRight />}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="sdx-row-name">{m.label}</div>
                    <Meter pct={m.pct} color={col} />
                  </div>
                  <div className="sdx-row-val">{m.pct}%<small>{fmt(m.n)}</small></div>
                </div>
              );
            })}
          </div>
          <div className="si-note">Changing school at class 5→6 or 8→9 is usually a normal move to the next school stage.</div>
        </SectionCard>
      </div>

      <SectionCard icon={<Activity size={18} />} title="Class-wise Progression" subtitle={`What happened to each ${Y1} class in ${Y2} (share of the class)`} color="#10b981">
        <ResponsiveContainer width="100%" height={340}>
          <BarChart key={transitions.length} data={transitions} margin={{ top: 10, right: 10, left: -8, bottom: 0 }} barCategoryGap="18%">
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} interval={0} />
            <YAxis {...axisProps} unit="%" domain={[0, 100]} allowDataOverflow ticks={[0, 25, 50, 75, 100]} />
            <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(16,185,129,0.06)' }} />
            <Bar dataKey="promotedPct" name="Promoted" stackId="t" fill={OUTCOME_COLORS.promoted} />
            <Bar dataKey="completedPct" name="Completed 12th" stackId="t" fill={OUTCOME_COLORS.completed} />
            <Bar dataKey="repeatedPct" name="Repeated" stackId="t" fill={OUTCOME_COLORS.repeated} />
            <Bar dataKey="pendingPct" name="Pending" stackId="t" fill={OUTCOME_COLORS.pending} />
            <Bar dataKey="notFoundPct" name="Not found" stackId="t" fill={OUTCOME_COLORS.not_found} radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <Legend items={[['Promoted', OUTCOME_COLORS.promoted], ['Completed 12th', OUTCOME_COLORS.completed], ['Repeated', OUTCOME_COLORS.repeated], ['Pending', OUTCOME_COLORS.pending], ['Not found', OUTCOME_COLORS.not_found]]} />
        <div className="si-chips">
          {[...data.classTransitions].sort((x, y) => y.notFoundPct - x.notFoundPct).slice(0, 4).map((c) => (
            <Pill key={c.class} color="#e11d48">{c.label}: {c.notFoundPct}% not found ({fmt(c.notFound)})</Pill>
          ))}
        </div>
      </SectionCard>

      <div className="sdx-split even">
        <SectionCard icon={<BarChart3 size={18} />} title="Enrolment by Class, Both Years" subtitle="Active students per class" color="#8b5cf6">
          <ResponsiveContainer width="100%" height={320}>
            <BarChart key={data.classes.length} data={data.classes.filter((c) => c.class !== '13')} margin={{ top: 10, right: 8, left: 4, bottom: 0 }} barCategoryGap="20%">
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} interval={0} angle={-35} textAnchor="end" height={64} tickFormatter={(v) => v.replace('Class ', '').replace('Balvatika ', 'BV')} />
              <YAxis {...axisProps} tickFormatter={lakh} width={56} />
              <RTooltip content={<ChartTooltip unit="" />} cursor={{ fill: 'rgba(139,92,246,0.06)' }} />
              <Bar dataKey="y1" name={`${Y1} students`} fill={C1} radius={[6, 6, 0, 0]} />
              <Bar dataKey="y2" name={`${Y2} students`} fill={C2} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <Legend items={[[Y1, C1], [Y2, C2]]} />
        </SectionCard>
        <SectionCard icon={<Sparkles size={18} />} title="What Changed" subtitle={`Key indicators, ${Y1} → ${Y2}`} color="#0ea5e9">
          <TableContainer className="sdx-table" sx={{ maxHeight: 360 }}>
            <Table size="small" stickyHeader>
              <TableHead><TableRow>{['Indicator', Y1, Y2, 'Change'].map((h) => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
              <TableBody>
                {indicators.map(([label, v1, v2, kind, goodUp]) => {
                  const show = (v) => (kind === 'n' ? fmt(v) : kind === '%' ? `${v}%` : kind === 'd' ? `${v} d` : v);
                  const delta = kind === 'n' ? (v1 ? ((v2 - v1) / v1) * 100 : 0) : Math.round((v2 - v1) * 100) / 100;
                  return (
                    <TableRow key={label}>
                      <TableCell sx={{ fontWeight: 700 }}>{label}</TableCell>
                      <TableCell>{show(v1)}</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>{show(v2)}</TableCell>
                      <TableCell><Delta value={delta} unit={kind === 'n' ? '%' : kind === '%' ? ' pts' : ''} goodUp={goodUp} small /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </SectionCard>
      </div>

      <div className="sdx-split even">
        <SectionCard icon={<UserRound size={18} />} title="Retention by Gender" subtitle={`${Y1} students who are still in school, and who are not found`} color="#db2777">
          <EquityRows rows={data.byGender} />
        </SectionCard>
        <SectionCard icon={<Users size={18} />} title="Retention by Social Category" subtitle="Same view for each category" color="#7c3aed">
          <EquityRows rows={data.byCategory} />
        </SectionCard>
      </div>

      {geo.length > 0 && (
        <SectionCard
          icon={<MapPin size={18} />}
          title={`${unit}-wise Growth & Decline`}
          subtitle={`Change in active students and what happened to each ${unit.toLowerCase()}'s ${Y1} students. Worst first.`}
          color="#e11d48"
          action={(
            <select className="sdx-select" value={geoSort} onChange={(e) => setGeoSort(e.target.value)}>
              <option value="changePct">Sort: biggest decline %</option>
              <option value="change">Sort: biggest decline (students)</option>
              <option value="notFoundPct">Sort: most not found %</option>
              <option value="pendingPct">Sort: most pending %</option>
              <option value="repeatedPct">Sort: most repeaters %</option>
              <option value="retainedPct">Sort: lowest retention %</option>
            </select>
          )}
        >
          <TableContainer className="sdx-table" sx={{ maxHeight: 600 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {[unit, Y1, Y2, 'Change', 'Retained', 'Not found', 'Pending', 'Repeated', 'New entrants', 'Moved in', 'Moved out'].map((h) => <TableCell key={h}>{h}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {geo.map((g) => (
                  <TableRow key={g.code} hover sx={{ cursor: 'pointer' }} onClick={() => onDrill(g.code)}>
                    <TableCell sx={{ fontWeight: 800, color: '#0f172a', minWidth: 170 }}>{title(g.name)}</TableCell>
                    <TableCell>{fmt(g.y1)}</TableCell>
                    <TableCell sx={{ fontWeight: 800 }}>{fmt(g.y2)}</TableCell>
                    <TableCell><Delta value={g.changePct} goodUp small /><div className="si-sub">{signed(g.change)}</div></TableCell>
                    <TableCell sx={{ minWidth: 110 }}><b>{g.retainedPct}%</b><Meter pct={g.retainedPct} color="#10b981" /></TableCell>
                    <TableCell><Pill color={g.notFoundPct > (f.not_found?.pct || 0) ? '#e11d48' : '#64748b'}>{g.notFoundPct}%</Pill></TableCell>
                    <TableCell>{g.pendingPct}%</TableCell>
                    <TableCell>{g.repeatedPct}%</TableCell>
                    <TableCell>{fmt(g.fresh)}</TableCell>
                    <TableCell>{fmt(g.movedIn)}</TableCell>
                    <TableCell>{fmt(g.movedOut)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </SectionCard>
      )}

      <div className="sdx-split even">
        <SectionCard icon={<TrendingDown size={18} />} title="Schools Losing Students" subtitle="Biggest falls in active students (schools with 30+ students last year)" color="#e11d48">
          <div className="si-stat-grid three">
            <Stat label="Fell by 20%+" value={fmt(data.schools.declined20)} color="#e11d48" />
            <Stat label="No students now" value={fmt(data.schools.emptied)} sub={`had students in ${Y1} (merged / closed?)`} color="#be123c" />
            <Stat label="Compared" value={fmt(data.schools.compared)} sub="schools in both years" color="#475569" />
          </div>
          <SchoolList rows={data.schools.topDecline} color="#e11d48" />
        </SectionCard>
        <SectionCard icon={<TrendingUp size={18} />} title="Schools Gaining Students" subtitle="Biggest rises in active students" color="#059669">
          <div className="si-stat-grid three">
            <Stat label="Grew by 20%+" value={fmt(data.schools.grew20)} color="#059669" />
            <Stat label="New in register" value={fmt(data.schools.opened)} sub={`no students in ${Y1}`} color="#0284c7" />
            <Stat label="New entrants" value={lakh(data.newTotal)} sub="students" color="#4f46e5" />
          </div>
          <SchoolList rows={data.schools.topGrowth} color="#059669" />
        </SectionCard>
      </div>

      <div className="sdx-split even">
        <SectionCard icon={<UserPlus size={18} />} title={`New Entrants in ${Y2}`} subtitle="Students with no record in the previous year's register, by class" color="#0284c7">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart key={data.newByClass.length} data={data.newByClass.filter((x) => x.class !== '13').map((x) => ({ ...x, label: x.label.replace('Class ', '').replace('Balvatika ', 'BV') }))} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} interval={0} />
              <YAxis {...axisProps} tickFormatter={lakh} width={52} />
              <RTooltip content={<ChartTooltip unit="" />} cursor={{ fill: 'rgba(2,132,199,0.06)' }} />
              <Bar dataKey="fresh" name="New entrants (students)" fill="#38bdf8" radius={[6, 6, 0, 0]} />
              <Bar dataKey="movedIn" name="Came from another school (students)" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <Legend items={[['New entrants', '#38bdf8'], ['Came from another school', '#8b5cf6']]} />
        </SectionCard>
        <SectionCard icon={<ArrowLeftRight size={18} />} title="Biggest Movements Between Districts" subtitle="Students who studied in one district and now study in another" color="#7c3aed">
          {data.flows.length ? (
            <div className="sdx-rows">
              {data.flows.slice(0, 10).map((x, i) => (
                <div key={`${x.from}-${x.to}`} className="sdx-row" style={{ '--c': '#7c3aed' }}>
                  <span className={`sdx-rank ${i < 3 ? `g${i + 1}` : ''}`}>{i + 1}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="sdx-row-name">{title(x.from)} <ArrowRight size={13} style={{ verticalAlign: -2 }} /> {title(x.to)}</div>
                    <Meter pct={(x.n / data.flows[0].n) * 100} color="#7c3aed" />
                  </div>
                  <div className="sdx-row-val">{fmt(x.n)}<small>students</small></div>
                </div>
              ))}
            </div>
          ) : <ChartEmpty height={200}>No movement between districts for this selection.</ChartEmpty>}
        </SectionCard>
      </div>

      <SectionCard icon={<Users size={18} />} title="Social Category, Both Years" subtitle="Active students per category" color="#14b8a6">
        <div className="si-cat-grid">
          {data.category.filter((c) => c.key !== '0').map((c, i) => (
            <div key={c.key} className="si-cat" style={{ '--c': CHART_COLORS[(i + 1) % CHART_COLORS.length] }}>
              <span>{c.label}</span>
              <b>{lakh(c.y2)}</b>
              <small>{Y1}: {lakh(c.y1)}</small>
              <Delta value={c.changePct} small />
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

function EquityRows({ rows }) {
  return (
    <div className="sdx-rows">
      {rows.filter((r) => r.n > 100).map((r, i) => {
        const col = CHART_COLORS[i % CHART_COLORS.length];
        return (
          <div key={r.key} className="sdx-row" style={{ '--c': col }}>
            <span className="si-swatch" style={{ background: col }} />
            <div style={{ minWidth: 0 }}>
              <div className="sdx-row-name">{r.label}</div>
              <div className="sdx-row-sub">{fmt(r.n)} students · {r.notFoundPct}% not found · {r.pendingPct}% pending · {r.repeatedPct}% repeated</div>
              <Meter pct={r.retainedPct} color="#10b981" />
            </div>
            <div className="sdx-row-val">{r.retainedPct}%<small>retained</small></div>
          </div>
        );
      })}
    </div>
  );
}

function SchoolList({ rows, color }) {
  if (!rows.length) return <ChartEmpty height={160}>No schools for this selection.</ChartEmpty>;
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.change)));
  return (
    <div className="sdx-rows" style={{ marginTop: 12, maxHeight: 420, overflow: 'auto', paddingRight: 4 }}>
      {rows.map((r) => (
        <div key={r.udise} className="sdx-row" style={{ '--c': color }}>
          <span className="sdx-dot-icon" style={{ '--c': color }}><School /></span>
          <div style={{ minWidth: 0 }}>
            <div className="sdx-row-name" title={r.name}>{title(r.name)}</div>
            <div className="sdx-row-sub">{r.udise} · {title(r.block)} · {fmt(r.y1)} → {fmt(r.y2)}</div>
            <Meter pct={(Math.abs(r.change) / max) * 100} color={color} />
          </div>
          <div className="sdx-row-val">{signed(r.change)}<small>{signed(r.changePct, '%')}</small></div>
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────────── Page ─────────────────────────────── */
/* ───────────────────────────── Marks tab ───────────────────────────── */
// examMarksPY = the previous year's exam %, so the 2025-26 register gives the
// 2024-25 exam and the 2026-27 register gives the 2025-26 exam.
const M1 = '#a78bfa'; // 2024-25 exam
const M2 = '#4f46e5'; // 2025-26 exam
const heat = (p) => `rgba(79, 70, 229, ${Math.min(0.85, 0.06 + (p / 100) * 1.1)})`;

function MarksView({ data, onDrill }) {
  const [E1, E2] = data.examYears;
  const a = data.years[data.registers[0]];
  const b = data.years[data.registers[1]];
  const p = data.progress;
  const [geoSort, setGeoSort] = useState('avg2');
  const [schoolTab, setSchoolTab] = useState('improved');
  const unit = data.geoLevel === 'block' ? 'Block' : 'District';

  const bandRows = data.bands.map((band, i) => ({
    label: band.short, name: band.label, color: band.color,
    y1: a.bands[i]?.pct || 0, y2: b.bands[i]?.pct || 0, n2: b.bands[i]?.n || 0,
  }));
  const classRows = data.classes.map((c) => ({
    ...c, short: c.label.replace('Class ', '').replace('Balvatika ', 'BV'),
    improvedPct: c.progress?.improvedPct || 0, declinedPct: c.progress?.declinedPct || 0,
    steadyPct: c.progress?.steadyPct || 0, avgChange: c.progress?.avgChange || 0,
  }));
  const geo = useMemo(() => {
    const asc = ['below33Pct2', 'declinedPct'].includes(geoSort) ? -1 : 1;
    return [...data.geo].sort((x, y) => asc * ((y[geoSort] || 0) - (x[geoSort] || 0)));
  }, [data.geo, geoSort]);
  const maxAvg = Math.max(1, ...data.geo.map((g) => g.avg2));
  const schoolRows = { improved: data.schools.topImproved, declined: data.schools.topDeclined, lowest: data.schools.lowest }[schoolTab];
  const avgDelta = Math.round((b.avg - a.avg) * 10) / 10;

  return (
    <div className="sdx-page">
      <div className="si-banner">
        <Sparkles size={18} />
        <div>
          <b>Marks are each student's previous-year exam result (examMarksPY).</b>
          <div>{data.registers[0]} register → {E1} exam · {data.registers[1]} register → {E2} exam. Students are matched by PEN, so the same child's two results can be compared.</div>
        </div>
      </div>

      <KpiGrid cols={4}>
        <KpiCard label={`Average Marks ${E2}`} value={`${b.avg}%`} icon={<BarChart3 size={20} />} color="#4f46e5" gradientTo="#818cf8"
          badge={`${signed(avgDelta)} pts vs ${E1}`} progress={b.avg} sub={`${E1}: ${a.avg}%`} />
        <KpiCard label="Scored 75% +" value={`${b.above75Pct}%`} icon={<GraduationCap size={20} />} color="#059669" gradientTo="#34d399"
          badge={`${b.above90Pct}% got 90+`} progress={b.above75Pct} sub={`${E1}: ${a.above75Pct}%`} />
        <KpiCard label="Below 33%" value={fmt(b.below33)} icon={<AlertTriangle size={20} />} color="#e11d48" gradientTo="#fb7185"
          badge={`${b.below33Pct}%`} progress={b.below33Pct * 5} sub={`${E1}: ${fmt(a.below33)} (${a.below33Pct}%)`} />
        <KpiCard label="Students with Marks" value={lakh(b.withMarks)} icon={<Users size={20} />} color="#0284c7" gradientTo="#38bdf8"
          badge={`${b.coveragePct}%`} progress={b.coveragePct} sub="Of active students in the register" />
        <KpiCard label="Improved (+3 pts)" value={`${p.improvedPct}%`} icon={<TrendingUp size={20} />} color="#059669" gradientTo="#34d399"
          badge={lakh(p.improved)} progress={p.improvedPct} sub={`Same students, ${E1} → ${E2}`} />
        <KpiCard label="Declined (−3 pts)" value={`${p.declinedPct}%`} icon={<TrendingDown size={20} />} color="#ea580c" gradientTo="#fbbf24"
          badge={lakh(p.declined)} progress={p.declinedPct} sub={`Average change ${signed(p.avgChange)} pts`} />
        <KpiCard label="Big Jump (+10 pts)" value={fmt(p.bigGain)} icon={<Sparkles size={20} />} color="#7c3aed" gradientTo="#a78bfa"
          badge={`${p.bigGainPct}%`} progress={p.bigGainPct * 2} sub="Rose by 10 points or more" />
        <KpiCard label="Big Fall (−10 pts)" value={fmt(p.bigDrop)} icon={<Activity size={20} />} color="#be123c" gradientTo="#fb7185"
          badge={`${p.bigDropPct}%`} progress={p.bigDropPct * 2} sub="Fell by 10 points or more" />
      </KpiGrid>

      <div className="sdx-split">
        <SectionCard icon={<BarChart3 size={18} />} title="Marks Distribution" subtitle={`Share of students in each marks band, ${E1} vs ${E2}`} color="#4f46e5">
          <ResponsiveContainer width="100%" height={320}>
            <BarChart key={bandRows.length} data={bandRows} margin={{ top: 24, right: 10, left: -6, bottom: 0 }} barCategoryGap="22%">
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} unit="%" />
              <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(79,70,229,0.06)' }} />
              <Bar dataKey="y1" name={`${E1} exam`} fill={M1} radius={[6, 6, 0, 0]} />
              <Bar dataKey="y2" name={`${E2} exam`} radius={[6, 6, 0, 0]}>
                {bandRows.map((r) => <Cell key={r.label} fill={r.color} />)}
                <LabelList dataKey="y2" position="top" formatter={(v) => `${v}%`} style={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <Legend items={[[`${E1} exam`, M1], [`${E2} exam (band colour)`, M2]]} />
        </SectionCard>

        <SectionCard icon={<TrendingUp size={18} />} title="Same Students, Two Exams" subtitle={`${fmt(p.compared)} students with marks in both years`} color="#059669">
          <div className="si-flowbar" style={{ height: 34 }}>
            <span style={{ flexGrow: p.improved, background: '#10b981' }} title={`Improved: ${p.improvedPct}%`} />
            <span style={{ flexGrow: p.steady, background: '#cbd5e1' }} title={`Steady: ${p.steadyPct}%`} />
            <span style={{ flexGrow: p.declined, background: '#f97316' }} title={`Declined: ${p.declinedPct}%`} />
          </div>
          <div className="si-stat-grid" style={{ marginTop: 14 }}>
            <Stat label="Improved 3+ pts" value={`${p.improvedPct}%`} sub={fmt(p.improved)} color="#059669" />
            <Stat label="Within ±3 pts" value={`${p.steadyPct}%`} sub={fmt(p.steady)} color="#64748b" />
            <Stat label="Declined 3+ pts" value={`${p.declinedPct}%`} sub={fmt(p.declined)} color="#ea580c" />
            <Stat label="Average change" value={`${signed(p.avgChange)} pts`} sub={`${p.avgBefore}% → ${p.avgAfter}%`} color={p.avgChange >= 0 ? '#059669' : '#e11d48'} />
          </div>
          <div className="si-note">
            Of the <b>{fmt(data.lowPerformers.n)}</b> students below 33% in {E1}, <b>{data.lowPerformers.crossedPct}%</b> crossed 33% in {E2};
            {' '}<b>{data.lowPerformers.stayedPct}%</b> stayed below.
          </div>
        </SectionCard>
      </div>

      <SectionCard icon={<Database size={18} />} title="Marks Data Coverage" subtitle="How every active student's examMarksPY was treated. Only valid marks are used in the averages and bands." color="#64748b">
        <div className="si-quality">
          {[[E1, a], [E2, b]].map(([ey, y]) => (
            <div key={ey} className="si-quality-col">
              <div className="si-quality-head">{ey} exam <span>· {fmt(y.active)} active students</span></div>
              {(y.quality || []).filter((q) => q.key === 'valid' || q.n > 0).map((q) => {
                const col = { valid: '#059669', new: '#0ea5e9', zero: '#f59e0b', blank: '#94a3b8', other: '#e11d48' }[q.key];
                return (
                  <div key={q.key} className="si-meter-row">
                    <span>{q.label}</span>
                    <Meter pct={q.pct} color={col} />
                    <b style={{ color: col }}>{fmt(q.n)}<small> · {q.pct}%</small></b>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard icon={<Layers size={18} />} title="How Students Moved Between Marks Bands" subtitle={`Each row: students in that band in ${E1}. Cells: where they were in ${E2} (% of the row)`} color="#7c3aed">
        <div className="si-matrix-wrap">
          <table className="si-matrix">
            <thead>
              <tr>
                <th>{E1} ↓ / {E2} →</th>
                {data.bands.map((bd) => <th key={bd.key}><i style={{ background: bd.color }} />{bd.short}</th>)}
                <th>Students</th>
              </tr>
            </thead>
            <tbody>
              {data.matrix.map((row) => (
                <tr key={row.fromKey}>
                  <th><i style={{ background: data.bands[row.fromKey - 1].color }} />{row.from}</th>
                  {row.cells.map((c) => (
                    <td key={c.toKey} className={c.toKey === row.fromKey ? 'same' : ''} style={{ background: heat(c.pct), color: c.pct > 45 ? '#fff' : '#1e1b4b' }} title={`${fmt(c.n)} students`}>
                      {c.pct}%
                    </td>
                  ))}
                  <td className="total">{fmt(row.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Legend items={[['Diagonal = stayed in the same band', '#c7d2fe'], ['Right of diagonal = moved up', '#10b981'], ['Left = moved down', '#f97316']]} />
      </SectionCard>

      <div className="sdx-split even">
        <SectionCard icon={<GraduationCap size={18} />} title="Average Marks by Class" subtitle={`By the class the student is in now (marks are from the year before) · line = % below 33 in ${E2}`} color="#4f46e5">
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart key={classRows.length} data={classRows} margin={{ top: 10, right: 6, left: -6, bottom: 0 }} barCategoryGap="20%">
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="short" {...axisProps} interval={0} />
              <YAxis {...axisProps} unit="%" domain={[0, 100]} />
              <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(79,70,229,0.06)' }} />
              <Bar dataKey="avg1" name={`Avg ${E1}`} fill={M1} radius={[5, 5, 0, 0]} />
              <Bar dataKey="avg2" name={`Avg ${E2}`} fill={M2} radius={[5, 5, 0, 0]} />
              <Line type="monotone" dataKey="below33Pct2" name={`Below 33% (${E2})`} stroke="#e11d48" strokeWidth={2.5} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
          <Legend items={[[`Avg ${E1}`, M1], [`Avg ${E2}`, M2], ['Below 33%', '#e11d48']]} />
        </SectionCard>
        <SectionCard icon={<TrendingUp size={18} />} title="Progress by Class" subtitle="Share of each class that improved, held steady or declined" color="#059669">
          <ResponsiveContainer width="100%" height={320}>
            <BarChart key={classRows.length} data={classRows} margin={{ top: 10, right: 6, left: -6, bottom: 0 }} barCategoryGap="20%">
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="short" {...axisProps} interval={0} />
              <YAxis {...axisProps} unit="%" domain={[0, 100]} allowDataOverflow ticks={[0, 25, 50, 75, 100]} />
              <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(16,185,129,0.06)' }} />
              <Bar dataKey="improvedPct" name="Improved" stackId="p" fill="#10b981" />
              <Bar dataKey="steadyPct" name="Steady" stackId="p" fill="#cbd5e1" />
              <Bar dataKey="declinedPct" name="Declined" stackId="p" fill="#f97316" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <Legend items={[['Improved 3+', '#10b981'], ['Steady', '#cbd5e1'], ['Declined 3+', '#f97316']]} />
        </SectionCard>
      </div>

      <div className="sdx-split">
        <SectionCard icon={<AlertTriangle size={18} />} title="Low Marks and What Happened Next" subtitle={`By ${E1} marks band: share of students who repeated a class or were not found in ${data.registers[1]}`} color="#e11d48">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart key={data.outcomesByBand.length} data={data.outcomesByBand} margin={{ top: 22, right: 10, left: -6, bottom: 0 }} barCategoryGap="24%">
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="band" {...axisProps} tickFormatter={(v) => v.replace(' and above', '+')} />
              <YAxis {...axisProps} unit="%" />
              <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(225,29,72,0.05)' }} />
              <Bar dataKey="repeatedPct" name="Repeated class" fill="#f59e0b" radius={[6, 6, 0, 0]}>
                <LabelList dataKey="repeatedPct" position="top" formatter={(v) => `${v}%`} style={{ fontSize: 10.5, fontWeight: 800, fill: '#92400e' }} />
              </Bar>
              <Bar dataKey="notFoundPct" name="Not found" fill="#e11d48" radius={[6, 6, 0, 0]}>
                <LabelList dataKey="notFoundPct" position="top" formatter={(v) => `${v}%`} style={{ fontSize: 10.5, fontWeight: 800, fill: '#9f1239' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <Legend items={[['Repeated class', '#f59e0b'], ['Not found (possible drop-out)', '#e11d48']]} />
        </SectionCard>
        <SectionCard icon={<Users size={18} />} title="Girls, Boys & Categories" subtitle={`Average marks ${E1} → ${E2}, and share who improved`} color="#db2777">
          <div className="sdx-rows">
            {[...data.byGender, ...data.byCategory].map((r, i) => {
              const col = i < data.byGender.length ? (r.key === '2' ? GIRL : BOY) : CHART_COLORS[(i + 3) % CHART_COLORS.length];
              return (
                <div key={`${i}-${r.key}`} className="sdx-row" style={{ '--c': col }}>
                  <span className="si-swatch" style={{ background: col }} />
                  <div style={{ minWidth: 0 }}>
                    <div className="sdx-row-name">{r.label} <span className="si-sub" style={{ display: 'inline' }}>· {r.avg1}% → {r.avg2}%</span></div>
                    <div className="sdx-row-sub">{r.progress?.improvedPct || 0}% improved · {r.below33Pct2}% below 33 · {r.above75Pct2}% scored 75+</div>
                    <Meter pct={r.avg2} color={col} />
                  </div>
                  <div className="sdx-row-val">{r.avg2}%<small><Delta value={r.avg2 - r.avg1} unit=" pts" small /></small></div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      </div>

      {geo.length > 0 && (
        <SectionCard
          icon={<MapPin size={18} />}
          title={`${unit}-wise Marks`}
          subtitle={`Average marks in both exams and how the same students moved. ${data.geoLevel === 'district' ? 'Click a district for its blocks.' : 'Click a block to focus on it.'}`}
          color="#4f46e5"
          action={(
            <select className="sdx-select" value={geoSort} onChange={(e) => setGeoSort(e.target.value)}>
              <option value="avg2">Sort: highest average</option>
              <option value="change">Sort: most improved average</option>
              <option value="improvedPct">Sort: most students improved</option>
              <option value="above75Pct2">Sort: most 75%+</option>
              <option value="below33Pct2">Sort: fewest below 33%</option>
              <option value="declinedPct">Sort: fewest declined</option>
            </select>
          )}
        >
          <TableContainer className="sdx-table" sx={{ maxHeight: 600 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {['#', unit, `Avg ${E1}`, `Avg ${E2}`, 'Change', '75% +', 'Below 33%', 'Improved', 'Declined', 'Students'].map((h) => <TableCell key={h}>{h}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {geo.map((g, i) => (
                  <TableRow key={g.code} hover sx={{ cursor: 'pointer' }} onClick={() => onDrill(g.code)}>
                    <TableCell><span className={`sdx-rank ${i < 3 ? `g${i + 1}` : ''}`}>{i + 1}</span></TableCell>
                    <TableCell sx={{ fontWeight: 800, color: '#0f172a', minWidth: 160 }}>{title(g.name)}</TableCell>
                    <TableCell>{g.avg1}%</TableCell>
                    <TableCell sx={{ minWidth: 130 }}><b>{g.avg2}%</b><Meter pct={(g.avg2 / maxAvg) * 100} color="#4f46e5" /></TableCell>
                    <TableCell><Delta value={g.change} unit=" pts" small /></TableCell>
                    <TableCell><Pill color="#059669">{g.above75Pct2}%</Pill></TableCell>
                    <TableCell><Pill color={g.below33Pct2 > b.below33Pct ? '#e11d48' : '#64748b'}>{g.below33Pct2}%</Pill><div className="si-sub">{fmt(g.below33_2)}</div></TableCell>
                    <TableCell sx={{ color: '#047857', fontWeight: 800 }}>{g.improvedPct}%</TableCell>
                    <TableCell sx={{ color: '#c2410c', fontWeight: 800 }}>{g.declinedPct}%</TableCell>
                    <TableCell>{fmt(g.withMarks2)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </SectionCard>
      )}

      <div className="sdx-split">
        <SectionCard icon={<School size={18} />} title="Schools by Average Marks" subtitle={`${fmt(data.schools.compared)} schools with 30+ students with marks in both exams · ${E2} average`} color="#f59e0b">
          <ResponsiveContainer width="100%" height={270}>
            <BarChart key={data.schools.compared} data={data.schools.bands} margin={{ top: 22, right: 10, left: -4, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={fmt} />
              <RTooltip content={<ChartTooltip unit="" />} cursor={{ fill: 'rgba(245,158,11,0.08)' }} />
              <Bar dataKey="schools" name="Schools" radius={[8, 8, 0, 0]} maxBarSize={60}>
                {data.schools.bands.map((bd, i) => <Cell key={bd.label} fill={['#e11d48', '#f97316', '#f59e0b', '#0ea5e9', '#4f46e5', '#059669'][i]} />)}
                <LabelList dataKey="schools" position="top" formatter={fmt} style={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="si-stat-grid three" style={{ marginTop: 6 }}>
            <Stat label="Average below 40" value={fmt(data.schools.below40)} color="#e11d48" />
            <Stat label="Improved 5+ pts" value={fmt(data.schools.improved5)} color="#059669" />
            <Stat label="Fell 5+ pts" value={fmt(data.schools.declined5)} color="#ea580c" />
          </div>
        </SectionCard>
        <SectionCard
          icon={<Sparkles size={18} />}
          title="School Watch-list"
          subtitle="Average marks, previous exam → latest exam"
          color="#7c3aed"
          action={(
            <div className="sdx-seg">
              {[['improved', 'Most improved', '#059669'], ['declined', 'Most declined', '#ea580c'], ['lowest', 'Lowest', '#e11d48']].map(([k, l, c]) => (
                <button key={k} type="button" className={schoolTab === k ? 'on' : ''} style={{ '--c': c }} onClick={() => setSchoolTab(k)}>{l}</button>
              ))}
            </div>
          )}
        >
          <div className="sdx-rows" style={{ maxHeight: 440, overflow: 'auto', paddingRight: 4 }}>
            {schoolRows.map((r) => {
              const col = schoolTab === 'improved' ? '#059669' : schoolTab === 'declined' ? '#ea580c' : '#e11d48';
              return (
                <div key={r.udise} className="sdx-row" style={{ '--c': col }}>
                  <span className="sdx-dot-icon" style={{ '--c': col }}><School /></span>
                  <div style={{ minWidth: 0 }}>
                    <div className="sdx-row-name" title={r.name}>{title(r.name)}</div>
                    <div className="sdx-row-sub">{r.udise} · {title(r.block)} · {r.management} · {fmt(r.students)} students</div>
                    <Meter pct={r.avg2} color={col} />
                  </div>
                  <div className="sdx-row-val">{r.avg2}%<small>{r.avg1}% → <b style={{ color: col }}>{signed(r.change)}</b></small></div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

const TABS = ['marks', Y1, Y2, 'compare'];

export default function StudentInsights() {
  // the open tab lives in the URL (?tab=2025-26 / 2026-27 / compare) so it can be linked
  const [tab, setTabState] = useState(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    return TABS.includes(t) ? t : 'marks';
  });
  const setTab = (t) => {
    setTabState(t);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', t);
    window.history.replaceState(null, '', url);
  };
  const [status, setStatus] = useState(null);
  const [filters, setFilters] = useState({ districts: [], blocks: [] });
  const [district, setDistrict] = useState('');
  const [block, setBlock] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadStatus = useCallback(async () => {
    try {
      const r = await stateApi.getStudentInsightsStatus();
      setStatus(r.data);
      return r.data;
    } catch {
      setError('Could not reach the Student Insights service.');
      return null;
    }
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  // while a snapshot is being built, check every 15 s
  useEffect(() => {
    if (!status?.building) return undefined;
    const t = setInterval(loadStatus, 15000);
    return () => clearInterval(t);
  }, [status?.building, loadStatus]);

  useEffect(() => {
    if (!status?.ready) return;
    stateApi.getStudentInsightsFilters().then((r) => setFilters(r.data)).catch(() => {});
  }, [status?.ready, status?.builtAt]);

  useEffect(() => {
    if (!status?.ready) return undefined;
    let live = true;
    setLoading(true);
    setError(null);
    const params = { district: district || undefined, block: block || undefined };
    const req = tab === 'compare'
      ? stateApi.getStudentInsightsCompare(params)
      : tab === 'marks'
        ? stateApi.getStudentInsightsMarks(params)
        : stateApi.getStudentInsightsYear({ ...params, year: tab });
    setData(null);
    req.then((r) => { if (live) setData(r.data); })
      .catch(() => { if (live) setError('Unable to load the report.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [tab, district, block, status?.ready, status?.builtAt]);

  const blocks = useMemo(() => filters.blocks.filter((b) => b.district === district), [filters.blocks, district]);

  const drill = (code) => {
    if (code.length === 4) { setDistrict(code); setBlock(''); }
    // a block's district is not its code prefix in the newer districts
    else if (code.length === 6) { setDistrict(filters.blocks.find((b) => b.code === code)?.district || district); setBlock(code); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const refresh = async () => {
    try {
      const r = await stateApi.refreshStudentInsights();
      setStatus(r.data);
    } catch {
      setError('Could not start the refresh.');
    }
  };

  const scopeName = block
    ? title(filters.blocks.find((b) => b.code === block)?.name || block)
    : district ? title(filters.districts.find((d) => d.code === district)?.name || district) : 'Chhattisgarh';
  const builtAt = status?.builtAt ? new Date(status.builtAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : null;

  return (
    <div className="sdx-page si-page">
      <PageHead
        icon={<GraduationCap />}
        title="Student Insights · UDISE+"
        subtitle={`${scopeName}: every student in the ${Y1} and ${Y2} registers, analysed and compared`}
        color="#4f46e5"
        color2="#0ea5e9"
        chips={(
          <>
            <Pill color={C1}>{Y1}</Pill>
            <Pill color={C2}>{Y2}</Pill>
            {builtAt && <Pill color="#059669">Data as of {builtAt}</Pill>}
            {status?.building && <Pill color="#d97706">Refreshing…</Pill>}
          </>
        )}
        actions={(
          <div className="si-actions">
            <select className="sdx-select" value={district} onChange={(e) => { setDistrict(e.target.value); setBlock(''); }} aria-label="District">
              <option value="">All districts</option>
              {filters.districts.map((d) => <option key={d.code} value={d.code}>{title(d.name)}</option>)}
            </select>
            <select className="sdx-select" value={block} onChange={(e) => setBlock(e.target.value)} disabled={!district} aria-label="Block">
              <option value="">All blocks</option>
              {blocks.map((b) => <option key={b.code} value={b.code}>{title(b.name)}</option>)}
            </select>
            <button type="button" className="sdx-abtn" onClick={refresh} disabled={status?.building || !status?.configured} title="Re-read both registers from the UDISE server">
              <RefreshCw size={15} className={status?.building ? 'spin' : ''} /> {status?.building ? 'Refreshing' : 'Refresh data'}
            </button>
          </div>
        )}
      />

      <div className="si-tabs">
        <div className="sdx-seg" role="tablist">
          {[['marks', 'Marks Analysis', '#4f46e5'], [Y1, `${Y1} Register`, C1], [Y2, `${Y2} Register`, C2], ['compare', 'Year-on-Year Comparison', '#e11d48']].map(([key, label, c]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} style={{ '--c': c }} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>
        {(district || block) && (
          <button type="button" className="sdx-abtn" onClick={() => { setDistrict(''); setBlock(''); }}>
            <MapPin size={14} /> Back to state
          </button>
        )}
      </div>

      {error && <div className="si-banner bad"><AlertTriangle size={18} /> {error}</div>}

      {status && !status.configured && (
        <div className="si-banner bad"><AlertTriangle size={18} /> The UDISE database connection is not configured on the server (UDISE_DB_* settings).</div>
      )}

      {status?.configured && !status.ready && (
        <div className="si-banner">
          <RefreshCw size={18} className="spin" />
          <div>
            <b>Preparing the first snapshot of both registers…</b>
            <div>Around 60-80 lakh student records per year are being summarised. This takes a few minutes the first time; the page updates on its own.</div>
            {status.lastError && <div className="si-err">Last attempt failed: {status.lastError.error}</div>}
          </div>
        </div>
      )}

      {status?.ready && loading && !data && <ChartEmpty height={320}>Loading…</ChartEmpty>}

      {status?.ready && data && (
        <div style={{ opacity: loading ? 0.55 : 1, transition: 'opacity .2s' }}>
          {tab === 'marks' && data.matrix ? <MarksView data={data} onDrill={drill} /> : null}
          {tab === 'compare' && data.funnel ? <CompareView data={data} onDrill={drill} /> : null}
          {(tab === Y1 || tab === Y2) && data.kpis && !data.funnel ? <YearView data={data} onDrill={drill} /> : null}
        </div>
      )}

      {status?.info?.years && (
        <div className="si-foot">
          <Database size={13} /> Source: UDISE+ student registers ({Y1}: {status.info.years[Y1]?.table}, year {status.info.years[Y1]?.yearId}; {Y2}: {status.info.years[Y2]?.table}, year {status.info.years[Y2]?.yearId}).
          Students are matched across years by PEN. Older-year records still lying in these tables are left out.
          <Smartphone size={13} style={{ marginLeft: 6 }} /> Refreshed every night.
        </div>
      )}
    </div>
  );
}
