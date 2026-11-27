import React, { useState, useEffect, useMemo } from 'react';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import {
  TrendingUp, TrendingDown, Minus, Search, Award, AlertTriangle, RefreshCw, BookOpen, LineChart as LineIcon, Layers,
} from 'lucide-react';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer,
} from 'recharts';
import { stateApi } from '../../services/api';
import {
  KpiGrid, KpiCard, PageHead, SectionCard, Pill, ChartTooltip, ChartEmpty,
  CHART_COLORS, axisProps, gridProps, scoreColor,
} from './stateKit';

// Heat cells: finer bands than scoreColor so close scores still differ.
const heatColor = (v) => (v >= 70 ? '#059669' : v >= 65 ? '#4f46e5' : v >= 60 ? '#d97706' : '#e11d48');

const masteryOf = (pct) => (pct >= 75 ? ['Mastery', '#059669'] : pct >= 60 ? ['Proficient', '#4f46e5'] : pct >= 40 ? ['Developing', '#d97706'] : ['Needs Support', '#e11d48']);

export default function SubjectTrendAnalysis({ districtFilter = 'ALL', classFilter = 'ALL' }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedClass, setSelectedClass] = useState(classFilter || 'ALL');
  const [selectedDistrict] = useState(districtFilter || 'ALL');
  const [searchSubject, setSearchSubject] = useState('');
  const [focus, setFocus] = useState(null);

  const fetchTrends = async () => {
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (selectedDistrict !== 'ALL') params.district = selectedDistrict;
      if (selectedClass !== 'ALL') params.class_name = selectedClass;
      const res = await stateApi.getSubjectTrends(params);
      setData(res.data);
    } catch (err) {
      console.error('Failed to load subject trends:', err);
      setError('Unable to load subject trends.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrends();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, selectedDistrict]);

  const subjects = useMemo(() => data?.subjects || [], [data]);
  const kpis = data?.kpis || {};

  const filteredSubjects = useMemo(() => {
    if (!searchSubject.trim()) return subjects;
    const q = searchSubject.toLowerCase();
    return subjects.filter((s) => (s.subject_name || '').toLowerCase().includes(q) || (s.subject_code || '').toLowerCase().includes(q));
  }, [subjects, searchSubject]);

  // First vs latest assessment, and the overall average, per subject.
  const movement = useMemo(() => subjects
    .map((s) => ({
      name: s.subject_name,
      Initial: Number(s.initial_score) || 0,
      Current: Number(s.current_score) || 0,
      Average: Number(s.avg_score_pct) || 0,
      delta: Number(s.delta) || 0,
    }))
    .sort((a, b) => b.Average - a.Average), [subjects]);

  // Score per subject in the biggest assessments (most students), as a heat grid.
  const heat = useMemo(() => {
    const sizes = {};
    subjects.forEach((s) => Object.values(s.terms || {}).forEach((t) => {
      sizes[t.assessment_name] = (sizes[t.assessment_name] || 0) + (Number(t.student_count) || 0);
    }));
    const cols = Object.entries(sizes).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
    return { cols, rows: subjects.map((s) => ({ name: s.subject_name, cells: cols.map((c) => s.terms?.[c]?.avg_score_pct ?? null) })) };
  }, [subjects]);

  const improving = subjects.filter((s) => Number(s.delta) > 0).length;
  const totalWeak = subjects.reduce((a, s) => a + (Number(s.weak_count) || 0), 0);
  const best = subjects.find((s) => s.subject_name === kpis.highest_subject);
  const worst = subjects.find((s) => s.subject_name === kpis.needs_attention);
  const improved = subjects.find((s) => s.subject_name === kpis.most_improved);

  return (
    <div className="sdx-page">
      <PageHead
        icon={<TrendingUp />}
        title="Subject-Wise Trend & Mastery"
        subtitle="How each subject moved from the first to the latest assessment, and where students need support"
        color="#7c3aed"
        color2="#0ea5e9"
        chips={<>
          <Pill color="#7c3aed">{subjects.length} subjects</Pill>
          <Pill color="#059669">{improving} improving</Pill>
          <Pill color="#e11d48">{totalWeak.toLocaleString('en-IN')} weak students</Pill>
        </>}
        actions={<>
          <select className="sdx-select" value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} aria-label="Grade / Class">
            <option value="ALL">All Grades (1–12)</option>
            {[...Array(12)].map((_, i) => <option key={i + 1} value={`Class ${i + 1}`}>Class {i + 1}</option>)}
          </select>
          <button type="button" className="sdx-abtn" onClick={fetchTrends} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </>}
      />

      {error && <div className="sdx-section" style={{ padding: 16, color: '#be123c', fontWeight: 700 }}>{error}</div>}

      <KpiGrid cols={4}>
        <KpiCard label="Top Performing Subject" value={kpis.highest_subject || '—'} icon={<Award size={20} />}
          color="#4f46e5" gradientTo="#818cf8" badge={best ? `${best.avg_score_pct}% avg` : undefined}
          progress={best ? Number(best.avg_score_pct) : undefined} sub="Highest overall proficiency" />
        <KpiCard label="Most Improved Subject" value={kpis.most_improved || '—'} icon={<TrendingUp size={20} />}
          color="#059669" gradientTo="#34d399" badge={improved ? `${improved.delta > 0 ? '+' : ''}${improved.delta}%` : undefined}
          progress={improved ? Number(improved.avg_score_pct) : undefined} sub="Biggest first-to-latest gain" />
        <KpiCard label="Needs Critical Support" value={kpis.needs_attention || '—'} icon={<AlertTriangle size={20} />}
          color="#e11d48" gradientTo="#fb7185" badge={worst ? `${(worst.weak_count || 0).toLocaleString('en-IN')} weak` : undefined}
          progress={worst ? Number(worst.avg_score_pct) : undefined} sub="Priority remedial focus" />
        <KpiCard label="Subjects Tracked" value={String(subjects.length)} icon={<BookOpen size={20} />}
          color="#ea7a1a" gradientTo="#fbbf24" badge={`${improving} up`} waveTop="58%"
          sub="Across all state exam terms" />
      </KpiGrid>

      <div className="sdx-split">
        <SectionCard
          icon={<LineIcon />}
          color="#7c3aed"
          title="Term-over-Term Movement"
          subtitle="First assessment vs latest assessment, with the overall average (line)"
        >
          {loading ? <ChartEmpty height={330}>Loading…</ChartEmpty> : movement.length === 0 ? <ChartEmpty height={330} /> : (
            <>
              <div className="sdx-chart-fill">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart key={movement.length} data={movement} margin={{ top: 12, right: 10, left: -14, bottom: 0 }} barGap={4}>
                    <defs>
                      <linearGradient id="stCur" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#7c3aed" />
                        <stop offset="100%" stopColor="#4f46e5" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="name" {...axisProps} interval={0} />
                    <YAxis {...axisProps} domain={[0, 100]} unit="%" />
                    <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(124,58,237,0.06)' }} />
                    <Bar dataKey="Initial" name="First assessment" fill="#c7d2fe" radius={[8, 8, 0, 0]} maxBarSize={34} />
                    <Bar dataKey="Current" name="Latest assessment" fill="url(#stCur)" radius={[8, 8, 0, 0]} maxBarSize={34} />
                    <Line type="monotone" dataKey="Average" name="Overall average" stroke="#f59e0b" strokeWidth={2.5} strokeDasharray="6 4"
                      dot={{ r: 4, fill: '#fff', stroke: '#f59e0b', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="sdx-legend">
                <span><i style={{ background: '#c7d2fe' }} />First assessment</span>
                <span><i style={{ background: 'linear-gradient(#7c3aed,#4f46e5)' }} />Latest assessment</span>
                <span><i style={{ background: '#f59e0b', height: 3 }} />Overall average</span>
              </div>
            </>
          )}
        </SectionCard>

        <SectionCard icon={<Layers />} color="#0ea5e9" title="Subject Ranking" subtitle="Average score, best to weakest">
          {movement.length === 0 ? <ChartEmpty height={300} /> : (
            <div className="sdx-rows">
              {movement.map((m, i) => {
                const c = scoreColor(m.Average);
                const up = m.delta > 0; const down = m.delta < 0;
                return (
                  <div key={m.name} className="sdx-row" style={{ '--c': c }}>
                    <span className={`sdx-rank ${i === 0 ? 'g1' : i === 1 ? 'g2' : i === 2 ? 'g3' : ''}`}>{i + 1}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="sdx-row-name">{m.name}</div>
                      <div className="sdx-meter" style={{ '--c': c }}><span style={{ width: `${m.Average}%` }} /></div>
                    </div>
                    <div className="sdx-row-val">
                      {m.Average}%
                      <small style={{ color: up ? '#059669' : down ? '#e11d48' : '#94a3b8' }}>
                        {up ? '▲' : down ? '▼' : '•'} {Math.abs(m.delta)}%
                      </small>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>

      {heat.cols.length > 0 && (
        <SectionCard icon={<BookOpen />} color="#059669" title="Score Heatmap — Largest Assessments"
          subtitle="Average % per subject in the six assessments taken by the most students">
          <TableContainer className="sdx-table">
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Subject</TableCell>
                  {heat.cols.map((c) => <TableCell key={c} align="center" title={c}>{c.length > 22 ? `${c.slice(0, 21)}…` : c}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {heat.rows.map((r) => (
                  <TableRow key={r.name}>
                    <TableCell sx={{ fontWeight: 800, color: '#0f172a' }}>{r.name}</TableCell>
                    {r.cells.map((v, i) => {
                      const c = v === null ? '#94a3b8' : heatColor(v);
                      return (
                        <TableCell key={i} align="center">
                          {v === null ? <span style={{ color: '#cbd5e1' }}>—</span> : (
                            <span style={{
                              display: 'inline-block', minWidth: 58, padding: '5px 8px', borderRadius: 9, fontWeight: 800,
                              color: c, background: `color-mix(in srgb, ${c} ${Math.round(8 + (v / 100) * 14)}%, #fff)`,
                            }}>{v}%</span>
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </SectionCard>
      )}

      <SectionCard
        icon={<Award />}
        color="#4f46e5"
        title="Subject Diagnostic Breakdown"
        subtitle="Score trajectory, growth and remedial load per subject"
        action={(
          <label className="sdx-search">
            <Search size={14} />
            <input value={searchSubject} onChange={(e) => setSearchSubject(e.target.value)} placeholder="Search subject…" aria-label="Search subject" />
          </label>
        )}
      >
        <TableContainer className="sdx-table">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Subject</TableCell>
                <TableCell>Code</TableCell>
                <TableCell align="right">First</TableCell>
                <TableCell align="right">Latest</TableCell>
                <TableCell align="center">Change</TableCell>
                <TableCell sx={{ minWidth: 170 }}>Overall Avg</TableCell>
                <TableCell align="right">Weak (&lt;40%)</TableCell>
                <TableCell align="center">Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredSubjects.map((s, idx) => {
                const up = s.delta > 0; const down = s.delta < 0;
                const [label, mc] = masteryOf(Number(s.avg_score_pct));
                const c = CHART_COLORS[idx % CHART_COLORS.length];
                return (
                  <TableRow key={s.subject_name} onMouseEnter={() => setFocus(s.subject_name)} onMouseLeave={() => setFocus(null)}
                    sx={{ background: focus === s.subject_name ? '#f8faff' : undefined }}>
                    <TableCell>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#0f172a' }}>
                        <i style={{ width: 9, height: 9, borderRadius: 3, background: c, display: 'inline-block' }} />
                        {s.subject_name}
                      </span>
                    </TableCell>
                    <TableCell sx={{ color: '#64748b', fontWeight: 600 }}>{s.subject_code || '—'}</TableCell>
                    <TableCell align="right" sx={{ color: '#64748b' }}>{s.initial_score}%</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800, color: '#0f172a' }}>{s.current_score}%</TableCell>
                    <TableCell align="center">
                      <Pill color={up ? '#059669' : down ? '#e11d48' : '#64748b'}>
                        {up ? <TrendingUp size={12} /> : down ? <TrendingDown size={12} /> : <Minus size={12} />}
                        {up ? '+' : ''}{s.delta}%
                      </Pill>
                    </TableCell>
                    <TableCell>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div className="sdx-meter" style={{ '--c': scoreColor(s.avg_score_pct), flex: 1 }}><span style={{ width: `${s.avg_score_pct}%` }} /></div>
                        <b style={{ color: scoreColor(s.avg_score_pct), fontSize: '0.8rem' }}>{s.avg_score_pct}%</b>
                      </div>
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#e11d48', fontWeight: 800 }}>{(s.weak_count || 0).toLocaleString('en-IN')}</TableCell>
                    <TableCell align="center"><Pill color={mc}>{label}</Pill></TableCell>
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
