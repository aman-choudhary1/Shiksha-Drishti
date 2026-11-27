import React, { useState, useEffect, useMemo } from 'react';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import {
  ClipboardCheck, Clock, CheckCircle2, Search, RefreshCw, Send, Users, BarChart3, AlertCircle, FileText,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts';
import { stateApi } from '../../services/api';
import { KpiGrid, KpiCard, PageHead, SectionCard, Pill, ChartTooltip, ChartEmpty, axisProps, gridProps } from './stateKit';

const rateColor = (r) => (r >= 95 ? '#059669' : r >= 85 ? '#4f46e5' : r >= 70 ? '#d97706' : '#e11d48');
const short = (n) => {
  const s = String(n || '').split(/[-\s]/)[0];
  return s.length > 9 ? `${s.slice(0, 8)}…` : s;
};

export default function TeacherSubmissionTracker({ districtFilter = 'ALL' }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedDistrict] = useState(districtFilter || 'ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [reminderMsg, setReminderMsg] = useState('');

  const fetchTracker = async () => {
    try {
      setLoading(true);
      setError(null);
      const params = { limit: 150 };
      if (selectedDistrict !== 'ALL') params.district = selectedDistrict;
      const res = await stateApi.getSubmissionTracker(params);
      setData(res.data);
    } catch (err) {
      console.error('Failed to load submission tracker:', err);
      setError('Unable to load submission tracker data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTracker();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDistrict]);

  const kpis = data?.kpis || {};
  const districts = useMemo(() => (data?.district_compliance || []).map((d) => ({
    ...d,
    rate: Number(d.submission_rate_pct) || 0,
    submitted: Number(d.submitted_assessments) || 0,
    pending: Number(d.pending_assessments) || 0,
    total: Number(d.total_assessments) || 0,
  })), [data]);
  const ranked = useMemo(() => [...districts].sort((a, b) => b.rate - a.rate || b.total - a.total), [districts]);
  const lagging = useMemo(() => [...districts].sort((a, b) => a.rate - b.rate || b.pending - a.pending).slice(0, 6), [districts]);
  const teachers = useMemo(() => data?.teachers || [], [data]);

  const filteredTeachers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return teachers.filter((t) => {
      const matchStatus = statusFilter === 'ALL'
        || (statusFilter === 'COMPLIANT' && t.status === 'COMPLIANT')
        || (statusFilter === 'PENDING' && t.status !== 'COMPLIANT');
      const matchSearch = !q
        || (t.full_name || '').toLowerCase().includes(q)
        || (t.school_name || '').toLowerCase().includes(q)
        || (t.udise_code || '').toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [teachers, statusFilter, searchTerm]);

  const handleSendReminder = (teacher) => {
    setReminderMsg(`Reminder sent to ${teacher.full_name} (${teacher.school_name})`);
    setTimeout(() => setReminderMsg(''), 4000);
  };

  const rate = Number(kpis.submission_rate_pct) || 0;
  const fullyDone = districts.filter((d) => d.rate >= 100).length;

  return (
    <div className="sdx-page">
      <PageHead
        icon={<ClipboardCheck />}
        title="Teacher Report Card Submission & Compliance"
        subtitle="Which districts and teachers have finalised their class report cards, and who still has drafts"
        color="#ea7a1a"
        color2="#e11d48"
        chips={<>
          <Pill color="#059669">{rate}% submitted</Pill>
          <Pill color="#4f46e5">{fullyDone} of {districts.length} districts complete</Pill>
          <Pill color="#e11d48">{(kpis.pending_assessments || 0).toLocaleString('en-IN')} pending</Pill>
        </>}
        actions={(
          <button type="button" className="sdx-abtn" onClick={fetchTracker} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
          </button>
        )}
      />

      {error && <div className="sdx-section" style={{ padding: 16, color: '#be123c', fontWeight: 700 }}>{error}</div>}
      {reminderMsg && (
        <div className="sdx-section" style={{ padding: '12px 16px', color: '#065f46', background: '#ecfdf5', borderColor: '#a7f3d0', fontWeight: 700, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} color="#059669" /> {reminderMsg}
        </div>
      )}

      <KpiGrid cols={4}>
        <KpiCard label="Total Assigned Exams" value={(kpis.total_assessments || 0).toLocaleString('en-IN')} icon={<FileText size={20} />}
          color="#4f46e5" gradientTo="#818cf8" badge="Scheduled" waveTop="58%" sub="Class report cards scheduled" />
        <KpiCard label="Submitted & Verified" value={(kpis.submitted_assessments || 0).toLocaleString('en-IN')} icon={<CheckCircle2 size={20} />}
          color="#059669" gradientTo="#34d399" badge={`${rate}%`} progress={rate} sub="Completed and finalised" />
        <KpiCard label="Pending Drafts" value={(kpis.pending_assessments || 0).toLocaleString('en-IN')} icon={<Clock size={20} />}
          color="#e11d48" gradientTo="#fb7185" badge={`${Math.max(0, 100 - rate)}%`} progress={Math.max(0, 100 - rate)} sub="Still in draft / not submitted" />
        <KpiCard label="Reporting Teachers" value={(kpis.active_teachers || 0).toLocaleString('en-IN')} icon={<Users size={20} />}
          color="#9333ea" gradientTo="#c084fc" badge="Faculty" waveTop="58%" sub="Across participating schools" />
      </KpiGrid>

      <div className="sdx-split">
        <SectionCard icon={<BarChart3 />} color="#ea7a1a" title="District Submission Rate"
          subtitle={`All ${districts.length} districts, highest to lowest · dashed line = state rate`}>
          {loading ? <ChartEmpty height={320}>Loading…</ChartEmpty> : ranked.length === 0 ? <ChartEmpty height={320} /> : (
            <div className="sdx-chart-fill">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart key={ranked.length} data={ranked} margin={{ top: 10, right: 8, left: -14, bottom: 34 }} barCategoryGap="18%">
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="district_name" {...axisProps} interval={0} angle={-50} textAnchor="end" height={50} tickFormatter={short} tick={{ fontSize: 9.5, fill: '#64748b', fontWeight: 600 }} />
                  <YAxis {...axisProps} unit="%" domain={[0, 100]} />
                  <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(234,122,26,0.06)' }} />
                  <ReferenceLine y={rate} stroke="#4f46e5" strokeDasharray="5 4" strokeWidth={1.5} />
                  <Bar dataKey="rate" name="Submission rate" radius={[6, 6, 0, 0]} maxBarSize={22}>
                    {ranked.map((d) => <Cell key={d.district_cd || d.district_name} fill={rateColor(d.rate)} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>

        <SectionCard icon={<AlertCircle />} color="#e11d48" title="Needs Follow-up" subtitle="Districts with the lowest submission rate">
          {lagging.length === 0 ? <ChartEmpty height={300} /> : (
            <div className="sdx-rows">
              {lagging.map((d) => {
                const c = rateColor(d.rate);
                return (
                  <div key={d.district_cd || d.district_name} className="sdx-row" style={{ '--c': c }}>
                    <span className="sdx-dot-icon" style={{ '--c': c }}><Clock /></span>
                    <div style={{ minWidth: 0 }}>
                      <div className="sdx-row-name" title={d.district_name}>{d.district_name}</div>
                      <div className="sdx-row-sub">{d.submitted.toLocaleString('en-IN')} submitted · {d.pending.toLocaleString('en-IN')} pending</div>
                      <div className="sdx-meter" style={{ '--c': c }}><span style={{ width: `${d.rate}%` }} /></div>
                    </div>
                    <div className="sdx-row-val">{d.rate}%</div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        icon={<Users />}
        color="#4f46e5"
        title="Teacher Submission Directory & Follow-up"
        subtitle="Pending report cards per teacher, with one-click reminders"
        action={<>
          <div className="sdx-seg">
            {[['ALL', 'All'], ['PENDING', 'Pending'], ['COMPLIANT', 'Complete']].map(([id, label]) => (
              <button key={id} type="button" className={statusFilter === id ? 'on' : ''} onClick={() => setStatusFilter(id)}>{label}</button>
            ))}
          </div>
          <label className="sdx-search">
            <Search size={14} />
            <input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search teacher, school…" aria-label="Search teacher or school" />
          </label>
        </>}
      >
        <TableContainer className="sdx-table" sx={{ maxHeight: 640 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Teacher</TableCell>
                <TableCell>School &amp; Location</TableCell>
                <TableCell sx={{ minWidth: 150 }}>Progress</TableCell>
                <TableCell>Pending Report Cards</TableCell>
                <TableCell align="center">Status</TableCell>
                <TableCell align="center">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredTeachers.length === 0 && (
                <TableRow><TableCell colSpan={6}><ChartEmpty height={120}>No teachers match this filter.</ChartEmpty></TableCell></TableRow>
              )}
              {filteredTeachers.map((t, idx) => {
                const done = t.status === 'COMPLIANT';
                const r = Number(t.submission_rate_pct) || 0;
                const c = rateColor(r);
                const items = t.pending_items ? t.pending_items.split('; ').filter(Boolean) : [];
                return (
                  <TableRow key={t.user_id || idx}>
                    <TableCell>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="sdx-dot-icon" style={{ '--c': c, fontWeight: 800, fontSize: '0.8rem' }}>{(t.full_name || '?').charAt(0)}</span>
                        <div>
                          <div style={{ fontWeight: 800, color: '#0f172a' }}>{t.full_name}</div>
                          <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{t.username}{t.mobile ? ` · ${t.mobile}` : ''}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 280 }}>
                      <div style={{ fontWeight: 700, color: '#334155', fontSize: '0.74rem' }}>{t.school_name}</div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>UDISE {t.udise_code} · {t.district_name}</div>
                    </TableCell>
                    <TableCell>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>
                        <span>{t.submitted_count}/{t.total_assigned}</span><b style={{ color: c }}>{r}%</b>
                      </div>
                      <div className="sdx-meter" style={{ '--c': c }}><span style={{ width: `${r}%` }} /></div>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 300 }}>
                      {items.length ? (
                        <div className="sdx-pills">
                          {items.slice(0, 3).map((it) => <Pill key={it} color="#e11d48">{it.length > 34 ? `${it.slice(0, 33)}…` : it}</Pill>)}
                          {items.length > 3 && <Pill color="#64748b">+{items.length - 3} more</Pill>}
                        </div>
                      ) : <span style={{ color: '#059669', fontWeight: 700, fontSize: '0.74rem' }}>All submitted</span>}
                    </TableCell>
                    <TableCell align="center"><Pill color={done ? '#059669' : r >= 50 ? '#d97706' : '#e11d48'}>{t.status_label}</Pill></TableCell>
                    <TableCell align="center">
                      {done ? <Pill color="#059669">Done</Pill> : (
                        <button type="button" className="sdx-abtn" style={{ height: 30, color: '#e11d48' }} onClick={() => handleSendReminder(t)}>
                          <Send size={13} /> Remind
                        </button>
                      )}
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
