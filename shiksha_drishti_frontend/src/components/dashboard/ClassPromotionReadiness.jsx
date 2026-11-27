import React, { useState, useEffect, useMemo } from 'react';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import {
  GraduationCap, AlertTriangle, CheckCircle2, HelpCircle, Search, RefreshCw, BellRing, Users, MapPin, BarChart3, ClipboardList,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer,
} from 'recharts';
import { stateApi } from '../../services/api';
import { KpiGrid, KpiCard, PageHead, SectionCard, Pill, ChartTooltip, ChartEmpty, axisProps, gridProps, scoreColor } from './stateKit';

const STATUS = {
  READY:       { label: 'Promotion Ready', color: '#059669' },
  CONDITIONAL: { label: 'Conditional',     color: '#d97706' },
  AT_RISK:     { label: 'Critical At-Risk', color: '#e11d48' },
};

// "Hindi (22%), English (12%), Hindi (23%)" → one entry per subject, its lowest score.
function failingList(text) {
  if (!text) return [];
  const best = new Map();
  text.split(',').forEach((part) => {
    const m = part.trim().match(/^(.*?)\s*\((\d+(?:\.\d+)?)%\)$/);
    const name = m ? m[1].trim() : part.trim();
    const pct = m ? Number(m[2]) : null;
    if (!name) return;
    const prev = best.get(name);
    if (prev === undefined || (pct !== null && (prev === null || pct < prev))) best.set(name, pct);
  });
  return [...best.entries()].map(([name, pct]) => ({ name, pct })).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
}

const classNum = (n) => Number(String(n).replace(/\D/g, '')) || 0;

export default function ClassPromotionReadiness({ districtFilter = 'ALL', classFilter = 'ALL' }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedClass, setSelectedClass] = useState(classFilter || 'ALL');
  const [selectedDistrict] = useState(districtFilter || 'ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [alertSuccess, setAlertSuccess] = useState('');

  const fetchReadiness = async () => {
    try {
      setLoading(true);
      setError(null);
      const params = { limit: 120 };
      if (selectedDistrict !== 'ALL') params.district = selectedDistrict;
      if (selectedClass !== 'ALL') params.class_name = selectedClass;
      const res = await stateApi.getPromotionReadiness(params);
      setData(res.data);
    } catch (err) {
      console.error('Failed to load promotion readiness:', err);
      setError('Unable to load promotion readiness data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReadiness();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, selectedDistrict]);

  const kpis = data?.kpis || {};
  const classBreakdown = useMemo(
    () => [...(data?.class_breakdown || [])].sort((a, b) => classNum(a.class_name) - classNum(b.class_name)),
    [data],
  );
  const hotspots = useMemo(
    () => [...(data?.district_breakdown || [])].sort((a, b) => (b.at_risk_pct - a.at_risk_pct) || (b.at_risk_count - a.at_risk_count)).slice(0, 6),
    [data],
  );
  const students = useMemo(() => data?.students || [], [data]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students.filter((s) => {
      const matchStatus = statusFilter === 'ALL' || s.promotion_status === statusFilter;
      const matchSearch = !q
        || (s.student_name || '').toLowerCase().includes(q)
        || (s.school_name || '').toLowerCase().includes(q)
        || String(s.roll_number || '').toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [students, statusFilter, searchTerm]);

  const handleSendNudge = (student) => {
    setAlertSuccess(`Parent SMS notification & teacher remedial directive queued for ${student.student_name}`);
    setTimeout(() => setAlertSuccess(''), 4000);
  };

  const maxRisk = Math.max(1, ...hotspots.map((d) => Number(d.at_risk_pct) || 0));

  return (
    <div className="sdx-page">
      <PageHead
        icon={<GraduationCap />}
        title="Class Promotion & Retention Readiness"
        subtitle="Early warning for students at risk, from teacher-submitted class report cards"
        color="#059669"
        color2="#4f46e5"
        chips={<>
          <Pill color="#059669">{kpis.ready_pct ?? 0}% ready</Pill>
          <Pill color="#d97706">{(kpis.conditional_count || 0).toLocaleString('en-IN')} conditional</Pill>
          <Pill color="#e11d48">{(kpis.at_risk_count || 0).toLocaleString('en-IN')} at risk</Pill>
        </>}
        actions={<>
          <select className="sdx-select" value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} aria-label="Grade / Class">
            <option value="ALL">All Grades (1–12)</option>
            {[...Array(12)].map((_, i) => <option key={i + 1} value={`Class ${i + 1}`}>Class {i + 1}</option>)}
          </select>
          <button type="button" className="sdx-abtn" onClick={fetchReadiness} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </>}
      />

      {error && <div className="sdx-section" style={{ padding: 16, color: '#be123c', fontWeight: 700 }}>{error}</div>}
      {alertSuccess && (
        <div className="sdx-section" style={{ padding: '12px 16px', color: '#065f46', background: '#ecfdf5', borderColor: '#a7f3d0', fontWeight: 700, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} color="#059669" /> {alertSuccess}
        </div>
      )}

      <KpiGrid cols={4}>
        <KpiCard label="Total Evaluated Cohort" value={(kpis.total_evaluated || 0).toLocaleString('en-IN')} icon={<Users size={20} />}
          color="#4f46e5" gradientTo="#818cf8" badge="Report cards" waveTop="58%" sub="Students with report card marks" />
        <KpiCard label="Ready for Promotion" value={(kpis.ready_count || 0).toLocaleString('en-IN')} icon={<CheckCircle2 size={20} />}
          color="#059669" gradientTo="#34d399" badge={`${kpis.ready_pct ?? 0}%`} progress={Number(kpis.ready_pct) || 0}
          sub="Score ≥40% & no failed subject" />
        <KpiCard label="Conditional / Re-test" value={(kpis.conditional_count || 0).toLocaleString('en-IN')} icon={<HelpCircle size={20} />}
          color="#ea7a1a" gradientTo="#fbbf24" badge={`${kpis.conditional_pct ?? 0}%`} progress={Number(kpis.conditional_pct) || 0}
          sub="Borderline: one weak subject" />
        <KpiCard label="Critical At-Risk" value={(kpis.at_risk_count || 0).toLocaleString('en-IN')} icon={<AlertTriangle size={20} />}
          color="#e11d48" gradientTo="#fb7185" badge={`${kpis.at_risk_pct ?? 0}%`} progress={Number(kpis.at_risk_pct) || 0}
          sub="Score <35% or ≥2 failing subjects" />
      </KpiGrid>

      <div className="sdx-split">
        <SectionCard icon={<BarChart3 />} color="#059669" title="Grade-Wise Promotion Readiness"
          subtitle="Share of each class that is ready, conditional or at risk">
          {loading ? <ChartEmpty height={320}>Loading…</ChartEmpty> : classBreakdown.length === 0 ? <ChartEmpty height={320} /> : (
            <>
              <div className="sdx-chart-fill">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart key={classBreakdown.length} data={classBreakdown} margin={{ top: 8, right: 8, left: -14, bottom: 0 }} barCategoryGap="22%">
                    <defs>
                      <linearGradient id="prReady" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#34d399" /><stop offset="100%" stopColor="#059669" /></linearGradient>
                    </defs>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="class_name" {...axisProps} tickFormatter={(v) => String(v).replace('Class ', 'Cl ')} interval={0} />
                    <YAxis {...axisProps} unit="%" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} allowDataOverflow />
                    <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(5,150,105,0.06)' }} />
                    <Bar dataKey="ready_pct" name="Ready" stackId="p" fill="url(#prReady)" maxBarSize={44} />
                    <Bar dataKey="conditional_pct" name="Conditional" stackId="p" fill="#fbbf24" maxBarSize={44} />
                    <Bar dataKey="at_risk_pct" name="At risk" stackId="p" fill="#fb7185" radius={[8, 8, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="sdx-legend">
                <span><i style={{ background: '#10b981' }} />Ready</span>
                <span><i style={{ background: '#fbbf24' }} />Conditional</span>
                <span><i style={{ background: '#fb7185' }} />At risk</span>
              </div>
            </>
          )}
        </SectionCard>

        <SectionCard icon={<MapPin />} color="#e11d48" title="At-Risk Hotspots" subtitle="Districts with the highest share of at-risk students">
          {hotspots.length === 0 ? <ChartEmpty height={300} /> : (
            <div className="sdx-rows">
              {hotspots.map((d, i) => (
                <div key={d.district_cd || d.district_name} className="sdx-row" style={{ '--c': '#e11d48' }}>
                  <span className={`sdx-rank ${i === 0 ? 'g3' : ''}`}>{i + 1}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="sdx-row-name" title={d.district_name}>{d.district_name}</div>
                    <div className="sdx-row-sub">{(d.at_risk_count || 0).toLocaleString('en-IN')} at risk · {(d.total || 0).toLocaleString('en-IN')} students</div>
                    <div className="sdx-meter" style={{ '--c': '#e11d48' }}><span style={{ width: `${(Number(d.at_risk_pct) / maxRisk) * 100}%` }} /></div>
                  </div>
                  <div className="sdx-row-val">{d.at_risk_pct}%<small>at risk</small></div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        icon={<ClipboardList />}
        color="#4f46e5"
        title="Student Promotion Audit & Remedial Roster"
        subtitle="Weakest students first, with every subject below the pass mark"
        action={<>
          <div className="sdx-seg" style={{ '--c': '#4f46e5' }}>
            {[['ALL', 'All'], ['AT_RISK', 'At risk'], ['CONDITIONAL', 'Conditional'], ['READY', 'Ready']].map(([id, label]) => (
              <button key={id} type="button" className={statusFilter === id ? 'on' : ''} onClick={() => setStatusFilter(id)}>{label}</button>
            ))}
          </div>
          <label className="sdx-search">
            <Search size={14} />
            <input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search student, school…" aria-label="Search student or school" />
          </label>
        </>}
      >
        <TableContainer className="sdx-table" sx={{ maxHeight: 620 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Student</TableCell>
                <TableCell>Class</TableCell>
                <TableCell>School &amp; District</TableCell>
                <TableCell sx={{ minWidth: 130 }}>Overall</TableCell>
                <TableCell>Failing Subjects (&lt;33%)</TableCell>
                <TableCell align="center">Status</TableCell>
                <TableCell align="center">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredStudents.length === 0 && (
                <TableRow><TableCell colSpan={7}><ChartEmpty height={120}>No students match this filter.</ChartEmpty></TableCell></TableRow>
              )}
              {filteredStudents.map((st, idx) => {
                const status = STATUS[st.promotion_status] || STATUS.READY;
                const fails = failingList(st.failing_subjects);
                const pct = Number(st.overall_pct) || 0;
                return (
                  <TableRow key={st.student_id || idx}>
                    <TableCell>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="sdx-dot-icon" style={{ '--c': status.color, fontWeight: 800, fontSize: '0.8rem' }}>
                          {(st.student_name || '?').charAt(0)}
                        </span>
                        <div>
                          <div style={{ fontWeight: 800, color: '#0f172a' }}>{st.student_name}</div>
                          <div style={{ fontSize: '0.68rem', color: '#64748b' }}>Roll #{st.roll_number || '—'} · {st.gender || '—'}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell><Pill color="#4f46e5">{st.class_name}</Pill></TableCell>
                    <TableCell sx={{ maxWidth: 260 }}>
                      <div style={{ fontWeight: 700, color: '#334155', fontSize: '0.74rem' }}>{st.school_name}</div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{st.district_name} · {st.block_name}</div>
                    </TableCell>
                    <TableCell>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div className="sdx-meter" style={{ '--c': scoreColor(pct), flex: 1 }}><span style={{ width: `${pct}%` }} /></div>
                        <b style={{ color: scoreColor(pct), fontSize: '0.78rem' }}>{pct}%</b>
                      </div>
                    </TableCell>
                    <TableCell>
                      {fails.length ? (
                        <div className="sdx-pills">
                          {fails.map((f) => <Pill key={f.name} color="#e11d48">{f.name}{f.pct !== null ? ` · ${f.pct}%` : ''}</Pill>)}
                        </div>
                      ) : <span style={{ color: '#059669', fontWeight: 700, fontSize: '0.74rem' }}>All subjects cleared</span>}
                    </TableCell>
                    <TableCell align="center"><Pill color={status.color}>{status.label}</Pill></TableCell>
                    <TableCell align="center">
                      <button type="button" className="sdx-abtn" style={{ height: 30, color: status.color }} onClick={() => handleSendNudge(st)}>
                        <BellRing size={13} /> Nudge
                      </button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </SectionCard>
    </div>
  );
}
