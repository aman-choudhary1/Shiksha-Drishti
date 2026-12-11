// School Marks Report: the school's real previous-year marks (examMarksPY)
// from the UDISE+ student register, for the principal. Students are split
// into three groups: the top 5%, those below the school average, and those in
// between; then compared with the block, district and state, class by class,
// against the same students' marks a year earlier, and by gender, category
// and attendance. Data: GET /principal/udise-marks (schoolMarks.service.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import {
  Award, Users, AlertTriangle, TrendingUp, TrendingDown, BarChart3, Database, Info, Layers,
  School, Search, Download, CalendarCheck, Scale, Target, ArrowUpRight, Minus, ArrowDownRight,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer, Cell, LabelList,
} from 'recharts';
import { principalApi } from '../../services/api';
import StudentProfile from './StudentProfile';
import { SectionCard, KpiGrid, KpiCard, PageHead, Pill, ChartTooltip, ChartEmpty, axisProps, gridProps } from './stateKit';
import './StudentInsights.css';
import './SchoolMarksReport.css';

const TOP = '#0d7f74';
const MID = '#5fb3a7';
const LOW = '#f97316';
const FAIL = '#d9485f';
const GROUP = {
  top: { label: 'Top 5%', hi: 'सबसे ऊपर के 5%', color: TOP },
  middle: { label: 'Between average and top 5%', hi: 'औसत और टॉप 5% के बीच', color: MID },
  below: { label: 'Below average', hi: 'औसत से नीचे', color: LOW },
};
const BAND_COLORS = { 1: '#d9485f', 2: '#e2733a', 3: '#d49a2a', 4: '#3c9f78', 5: '#0d7f74', 6: '#0b5c55' };
const AREA = { School: '#0d7f74', Block: '#6366f1', District: '#0ea5e9', State: '#f59e0b' };
const ATT_COLORS = ['#e11d48', '#f97316', '#0ea5e9', '#059669'];
const GENDER_HI = { Boys: 'लड़के', Girls: 'लड़कियाँ', Transgender: 'ट्रांसजेंडर' };

const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const num = (v, d = '—') => (v == null ? d : `${v}%`);
const diff = (a, b) => (a == null || b == null ? null : Math.round((a - b) * 10) / 10);
const title = (s) => String(s || '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const classLabel = (c) => (Number(c) < 0 ? `Balvatika ${Number(c) + 4}` : `Class ${c}`);

function Delta({ value, unit = '', goodUp = true }) {
  if (value == null) return <span className="si-delta flat">—</span>;
  if (Math.abs(value) < 0.05) return <span className="si-delta flat">0{unit}</span>;
  const good = goodUp ? value > 0 : value < 0;
  return (
    <span className={`si-delta ${good ? 'good' : 'bad'}`}>
      {value > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {value > 0 ? '+' : ''}{value}{unit}
    </span>
  );
}

function Help({ children }) {
  return (
    <p className="si-help" lang="hi">
      <Info size={14} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Finding({ tone = 'info', icon, children, action }) {
  return (
    <li className={`si-finding ${tone}`} lang="hi">
      <span className="si-finding-icon" aria-hidden="true">{icon}</span>
      <div>
        <p className="si-finding-text">{children}</p>
        {action && <p className="si-finding-action"><b>क्या करें:</b> {action}</p>}
      </div>
    </li>
  );
}

/* One bar split into the three groups. */
function GroupBar({ groups, height = 34, labels = true }) {
  const total = (groups.top.count + groups.middle.count + groups.below.count) || 1;
  return (
    <div className="smr-groupbar" style={{ height }}>
      {['top', 'middle', 'below'].map((k) => {
        const w = (groups[k].count / total) * 100;
        if (!groups[k].count) return null;
        return (
          <span key={k} style={{ width: `${w}%`, background: GROUP[k].color }} title={`${GROUP[k].label}: ${groups[k].count} (${groups[k].pct}%)`}>
            {labels && w >= 9 ? `${groups[k].pct}%` : ''}
          </span>
        );
      })}
    </div>
  );
}

function toCsv(rows) {
  const head = ['Name', 'Class', 'Section', 'Marks %', 'Last year %', 'Change', 'Group (school)', 'Group (class)'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((s) => [
    s.name, classLabel(s.cls), s.sec, s.marks, s.prev ?? '', s.prev == null ? '' : Math.round((s.marks - s.prev) * 10) / 10,
    GROUP[s.group]?.label, GROUP[s.classGroup]?.label,
  ].map(esc).join(','));
  return [head.map(esc).join(','), ...lines].join('\n');
}

const LISTS = [
  ['top', 'Top 5%', TOP],
  ['middle', 'Between', MID],
  ['below', 'Below average', LOW],
  ['fail', 'Below 33%', FAIL],
  ['fall', 'Big fall (10+)', '#be123c'],
  ['all', 'All students', '#475569'],
];

function StudentLists({ data, list, setList, onPick }) {
  const [cls, setCls] = useState('ALL');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(50);

  const rows = useMemo(() => {
    let r = data.students;
    if (list === 'top' || list === 'middle' || list === 'below') r = r.filter((s) => s.group === list);
    if (list === 'fail') r = r.filter((s) => s.marks < 33);
    if (list === 'fall') r = r.filter((s) => s.prev != null && s.marks - s.prev <= -10).sort((a, b) => (a.marks - a.prev) - (b.marks - b.prev));
    if (list === 'below' || list === 'fail') r = [...r].sort((a, b) => a.marks - b.marks);
    if (cls !== 'ALL') r = r.filter((s) => s.cls === cls);
    if (q.trim()) r = r.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()));
    return r;
  }, [data.students, list, cls, q]);

  const download = () => {
    const blob = new Blob([`﻿${toCsv(rows)}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `marks_${data.school.udise}_${data.exam}_${list}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const count = (k) => {
    if (k === 'fail') return data.students.filter((s) => s.marks < 33).length;
    if (k === 'fall') return data.students.filter((s) => s.prev != null && s.marks - s.prev <= -10).length;
    if (k === 'all') return data.students.length;
    return data.students.filter((s) => s.group === k).length;
  };

  return (
    <SectionCard
      icon={<Users size={18} />}
      title="Student lists"
      subtitle="Every student with recorded marks, by group. Download any list as a spreadsheet."
      color={TOP}
      action={<button type="button" className="smr-btn" onClick={download} disabled={!rows.length}><Download size={15} /> Download CSV</button>}
    >
      <div className="smr-listbar">
        <div className="sdx-seg" role="tablist">
          {LISTS.filter(([k]) => k !== 'fall' || data.growth).map(([k, l, c]) => (
            <button key={k} type="button" role="tab" aria-selected={list === k} className={list === k ? 'on' : ''} style={{ '--c': c }}
              onClick={() => { setList(k); setLimit(50); }}>
              {l} <span className="smr-count">{fmt(count(k))}</span>
            </button>
          ))}
        </div>
        <div className="smr-filters">
          <select className="smr-select" value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Class">
            <option value="ALL">All classes</option>
            {data.byClass.map((c) => <option key={c.cls} value={c.cls}>{c.label}</option>)}
          </select>
          <label className="smr-search">
            <Search size={15} aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" aria-label="Search a student by name" />
          </label>
        </div>
      </div>

      {rows.length === 0 ? <ChartEmpty height={120}>No students in this list.</ChartEmpty> : (
        <TableContainer className="smr-table">
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>Student</TableCell>
                <TableCell>Class</TableCell>
                <TableCell align="right">Marks</TableCell>
                {data.growth && <TableCell align="right">Last year</TableCell>}
                {data.growth && <TableCell align="right">Change</TableCell>}
                <TableCell>In the school</TableCell>
                <TableCell>In the class</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.slice(0, limit).map((s, i) => (
                <TableRow key={`${s.name}-${s.cls}-${i}`} hover>
                  <TableCell className="smr-muted">{i + 1}</TableCell>
                  <TableCell className="smr-name"><button type="button" className="smr-namebtn" onClick={() => onPick(s.id)}>{title(s.name)}</button></TableCell>
                  <TableCell>{classLabel(s.cls)}{s.sec ? `-${s.sec}` : ''}</TableCell>
                  <TableCell align="right"><b style={{ color: s.marks < 33 ? FAIL : '#0f172a' }}>{s.marks}%</b></TableCell>
                  {data.growth && <TableCell align="right" className="smr-muted">{s.prev == null ? 'New' : `${s.prev}%`}</TableCell>}
                  {data.growth && <TableCell align="right">{s.prev == null ? '—' : <Delta value={Math.round((s.marks - s.prev) * 10) / 10} />}</TableCell>}
                  <TableCell><span className="smr-tag" style={{ '--c': GROUP[s.group].color }}>{GROUP[s.group].label}</span></TableCell>
                  <TableCell><span className="smr-tag" style={{ '--c': GROUP[s.classGroup].color }}>{GROUP[s.classGroup].label}</span></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {rows.length > limit && (
        <button type="button" className="si-link smr-more" onClick={() => setLimit((l) => l + 100)}>
          Show more ({fmt(rows.length - limit)} left)
        </button>
      )}
    </SectionCard>
  );
}

/* The headline numbers as KPI cards, in the Student Insights style. Group
   cards open the matching student list. */
function Summary({ data, onOpen }) {
  const o = data.overall;
  const g = o.groups;
  const bm = data.benchmark;
  const gr = data.growth;
  const share = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
  const signed = (v) => (v == null ? '' : `${v > 0 ? '+' : ''}${v}`);
  const vsBlock = diff(o.avg, bm.block);
  const areaLine = [bm.district != null && `ज़िला ${bm.district}%`, bm.state != null && `राज्य ${bm.state}%`].filter(Boolean).join(' · ');
  return (
    <KpiGrid cols={4}>
      <KpiCard label="School average" value={`${o.avg}%`} icon={<Target size={20} />} color="#0d7f74" gradientTo="#4cbfb0"
        badge={bm.block != null ? `Block ${bm.block}% (${signed(vsBlock)})` : `${data.exam} exam`} progress={o.avg}
        sub={<span lang="hi">{areaLine || `${fmt(o.n)} बच्चों का औसत`}</span>} />
      <KpiCard label="Top 5% students" value={fmt(g.top.count)} icon={<Award size={20} />} color="#059669" gradientTo="#34d399"
        badge={`${g.top.pct}%`} progress={g.top.pct * 5} onClick={() => onOpen('top')}
        sub={<span lang="hi">{o.cutoff}% या ज़्यादा अंक</span>} />
      <KpiCard label="Between average and top" value={fmt(g.middle.count)} icon={<Users size={20} />} color="#0284c7" gradientTo="#38bdf8"
        badge={`${g.middle.pct}%`} progress={g.middle.pct} onClick={() => onOpen('middle')}
        sub={<span lang="hi">{o.avg}% से {o.cutoff}% के बीच</span>} />
      <KpiCard label="Below school average" value={fmt(g.below.count)} icon={<TrendingDown size={20} />} color="#ea580c" gradientTo="#fbbf24"
        badge={`${g.below.pct}%`} progress={g.below.pct} onClick={() => onOpen('below')}
        sub={<span lang="hi">{o.avg}% से कम, इन्हें मदद चाहिए</span>} />
      <KpiCard label="Scored below 33%" value={fmt(o.below33)} icon={<AlertTriangle size={20} />} color="#e11d48" gradientTo="#fb7185"
        badge={`${share(o.below33, o.n)}%`} progress={share(o.below33, o.n) * 5} onClick={o.below33 ? () => onOpen('fail') : undefined}
        sub={<span lang="hi">फेल होने की कगार पर</span>} />
      <KpiCard label="Marks recorded" value={fmt(data.coverage.recorded)} icon={<Database size={20} />} color="#7c3aed" gradientTo="#a78bfa"
        badge={`${share(data.coverage.recorded, data.coverage.total)}%`} progress={share(data.coverage.recorded, data.coverage.total)}
        sub={<span lang="hi">{fmt(data.coverage.total)} बच्चों में से</span>} />
      {gr && gr.matched ? (
        <>
          <KpiCard label="Marks went up" value={fmt(gr.improved)} icon={<TrendingUp size={20} />} color="#0d9488" gradientTo="#5eead4"
            badge={`${share(gr.improved, gr.matched)}%`} progress={share(gr.improved, gr.matched)}
            sub={<span lang="hi">पिछले साल से 3+ अंक ज़्यादा</span>} />
          <KpiCard label="Marks went down" value={fmt(gr.declined)} icon={<ArrowDownRight size={20} />} color="#be123c" gradientTo="#f97316"
            badge={`${share(gr.declined, gr.matched)}%`} progress={share(gr.declined, gr.matched)} onClick={gr.bigFall ? () => onOpen('fall') : undefined}
            sub={<span lang="hi">पिछले साल से 3+ अंक कम</span>} />
        </>
      ) : (
        <>
          <KpiCard label="Highest marks" value={`${o.max}%`} icon={<Award size={20} />} color="#0d9488" gradientTo="#5eead4"
            badge="Top score" progress={o.max} sub={<span lang="hi">स्कूल में सबसे ज़्यादा अंक</span>} />
          <KpiCard label="Middle student" value={`${o.median}%`} icon={<Scale size={20} />} color="#be123c" gradientTo="#f97316"
            badge="Median" progress={o.median} sub={<span lang="hi">आधे बच्चे इससे ऊपर</span>} />
        </>
      )}
    </KpiGrid>
  );
}

/* Search any active student of the school (with or without marks) and open
   their full record. */
function StudentFinder({ year, udise, onPick }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults(null); return undefined; }
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await principalApi.searchUdiseStudents({ q: term, year, udise: udise || undefined });
        if (my === seq.current) setResults(res.data.students || []);
      } catch {
        if (my === seq.current) setResults([]);
      } finally {
        if (my === seq.current) setBusy(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q, year, udise]);

  return (
    <SectionCard icon={<Search size={18} />} title="Student profile" color="#0ea5e9"
      subtitle="Find any student by name, PEN or admission number to see their full UDISE+ record">
      <div className="smr-finder">
        <label className="smr-finder-box">
          <Search size={18} aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="बच्चे का नाम, PEN या प्रवेश क्रमांक लिखें…" aria-label="Search a student" />
          {busy && <span className="smr-spin" aria-label="Searching" />}
        </label>
        {results && results.length === 0 && !busy && <p className="smr-finder-note" lang="hi">इस नाम / नंबर से कोई बच्चा नहीं मिला।</p>}
        {results && results.length > 0 && (
          <ul className="smr-finder-results">
            {results.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r.id, r.name)}>
                  <span className="smr-finder-av" aria-hidden="true">{String(r.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
                  <span>
                    <span className="smr-finder-name">{title(r.name)}</span>
                    <span className="smr-finder-sub">{r.classLabel}{r.sec ? `-${r.sec}` : ''}{r.pen ? ` · PEN ${r.pen}` : ''}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!results && <p className="smr-finder-note" lang="hi">कम से कम 2 अक्षर लिखें। नीचे की सूची में किसी भी बच्चे के नाम पर क्लिक करके भी पूरी जानकारी देख सकते हैं।</p>}
      </div>
    </SectionCard>
  );
}

function Report({ data, udise }) {
  const [profile, setProfile] = useState(null);
  const standing = useMemo(() => {
    if (!profile) return null;
    const s = data.students.find((x) => x.id === profile.id);
    if (!s) return { name: profile.name };
    const inClass = data.students.filter((x) => x.cls === s.cls);
    const cls = data.byClass.find((c) => c.cls === s.cls);
    return {
      ...s,
      exam: data.exam,
      classRank: 1 + inClass.filter((x) => x.marks > s.marks).length,
      classSize: inClass.length,
      schoolRank: 1 + data.students.filter((x) => x.marks > s.marks).length,
      schoolSize: data.students.length,
      classAvg: cls ? cls.avg : null,
    };
  }, [profile, data]);
  const pick = (id, name) => setProfile({ id: String(id), name });
  const [showAbout, setShowAbout] = useState(false);
  const [list, setList] = useState('below');
  const openList = (k) => {
    setList(k);
    requestAnimationFrame(() => {
      const el = document.getElementById('smr-lists');
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  };
  const [allFindings, setAllFindings] = useState(false);
  const o = data.overall;
  const g = o.groups;
  const bm = data.benchmark;
  const gr = data.growth;
  const vsBlock = diff(bm.school, bm.block);

  const classRows = data.byClass;
  const classChart = classRows.map((c) => ({
    name: c.label.replace('Balvatika ', 'BV ').replace('Class ', ''),
    School: c.avg, Block: c.area?.block ?? null, State: c.area?.state ?? null,
  }));
  const weakest = [...classRows].filter((c) => c.area?.block != null && c.count >= 5)
    .sort((a, b) => (a.avg - a.area.block) - (b.avg - b.area.block))[0];
  const strongest = [...classRows].filter((c) => c.area?.block != null && c.count >= 5)
    .sort((a, b) => (b.avg - b.area.block) - (a.avg - a.area.block))[0];
  const gGirls = data.byGender.find((x) => x.key === '2');
  const gBoys = data.byGender.find((x) => x.key === '1');
  const attKnown = data.attendance.filter((a) => a.count >= 5 && a.avg != null);
  const attLow = attKnown[0];
  const attHigh = attKnown[attKnown.length - 1];

  const benchRows = [
    ['School', 'आपका स्कूल', bm.school],
    ['Block', 'ब्लॉक', bm.block],
    ['District', 'ज़िला', bm.district],
    ['State', 'राज्य', bm.state],
  ].filter(([, , v]) => v != null);
  const benchMax = Math.max(1, ...benchRows.map(([, , v]) => v));

  return (
    <>
      <Summary data={data} onOpen={openList} />
      <StudentFinder year={data.year} udise={udise} onPick={pick} />

      <div className="si-intro" lang="hi">
        <Info size={16} aria-hidden="true" />
        <p>
          ये <b>UDISE+ के असली अंक</b> हैं: आज स्कूल में पढ़ रहे बच्चों के <b>{data.exam} की परीक्षा</b> के कुल प्रतिशत (विषयवार नहीं)।
          {showAbout && (
            <> बच्चों को तीन समूहों में बाँटा गया है: <b>टॉप 5%</b> (जिनके {o.cutoff}% या ज़्यादा अंक), <b>औसत से नीचे</b> (स्कूल औसत {o.avg}% से कम),
              और <b>बीच वाले</b>। 999 (नया दाखिला), 0 (अंक दर्ज नहीं) और खाली अंक गिनती में नहीं लिए गए।</>
          )}
        </p>
        <button type="button" className="si-link" onClick={() => setShowAbout((v) => !v)} aria-expanded={showAbout}>
          {showAbout ? 'कम दिखाएँ' : 'और जानें'}
        </button>
      </div>

      <section className="si-findings">
        <header><h3>मुख्य बातें और क्या करें <span>Key findings</span></h3></header>
        <ul className={`si-findings-list ${allFindings ? 'all' : ''}`}>
          <Finding tone={g.below.pct > 50 ? 'warn' : 'info'} icon={<TrendingDown size={18} />}
            action="इन बच्चों की कक्षावार सूची नीचे है। हर कक्षा में इनके लिए अतिरिक्त अभ्यास और दोहराई (revision) की योजना बनाएँ।">
            <b>{fmt(g.below.count)} बच्चे ({g.below.pct}%)</b> स्कूल औसत {o.avg}% से नीचे हैं। इनका औसत {g.below.avg}% है।
          </Finding>
          {vsBlock != null && (
            <Finding tone={vsBlock < -2 ? 'bad' : vsBlock > 2 ? 'good' : 'info'} icon={<Scale size={18} />}
              action={vsBlock < -2 ? 'ब्लॉक के अच्छे स्कूलों से पढ़ाने के तरीके सीखें और नीचे कक्षावार तालिका में सबसे पीछे वाली कक्षा पर पहले ध्यान दें।' : 'यह स्तर बनाए रखें और कमज़ोर कक्षाओं पर ध्यान दें।'}>
              स्कूल का औसत <b>{o.avg}%</b> है, ब्लॉक का {bm.block}%: यानी स्कूल ब्लॉक से <b>{Math.abs(vsBlock)} अंक {vsBlock < 0 ? 'पीछे' : 'आगे'}</b> है।
            </Finding>
          )}
          {o.below33 > 0 ? (
            <Finding tone="bad" icon={<AlertTriangle size={18} />} action="इन बच्चों के लिए तुरंत उपचारात्मक (remedial) कक्षाएँ शुरू करें और अभिभावकों से बात करें। सूची नीचे 'Below 33%' में है।">
              <b>{fmt(o.below33)} बच्चों</b> के 33% से कम अंक आए।
            </Finding>
          ) : (
            <Finding tone="good" icon={<Award size={18} />}>कोई भी बच्चा <b>33% से नीचे नहीं</b> है।</Finding>
          )}
          {weakest && weakest.avg < weakest.area.block && (
            <Finding tone="warn" icon={<Layers size={18} />} action={`${weakest.label} के शिक्षकों के साथ बैठक करें और इस कक्षा के कमज़ोर बच्चों की सूची देखें।`}>
              सबसे ज़्यादा पीछे <b>{weakest.label}</b> है: औसत {weakest.avg}%, जबकि ब्लॉक में इसी कक्षा का {weakest.area.block}%।
            </Finding>
          )}
          {strongest && strongest.avg > strongest.area.block && strongest !== weakest && (
            <Finding tone="good" icon={<ArrowUpRight size={18} />}>
              <b>{strongest.label}</b> सबसे अच्छा कर रही है: औसत {strongest.avg}%, ब्लॉक {strongest.area.block}%।
            </Finding>
          )}
          {gr && gr.matched > 0 && (
            <Finding tone={gr.declined > gr.improved ? 'warn' : 'good'} icon={gr.declined > gr.improved ? <TrendingDown size={18} /> : <TrendingUp size={18} />}
              action={gr.bigFall > 0 ? `जिन ${fmt(gr.bigFall)} बच्चों के 10 या ज़्यादा अंक गिरे, उनकी सूची 'Big fall' में है। उनसे और उनके अभिभावकों से कारण पूछें।` : undefined}>
              वही {fmt(gr.matched)} बच्चे: पिछले साल औसत {gr.prevAvg}%, इस साल {gr.nowAvg}%। <b>{fmt(gr.improved)} के अंक बढ़े</b>, <b>{fmt(gr.declined)} के घटे</b>।
            </Finding>
          )}
          {gGirls && gBoys && Math.abs(gGirls.avg - gBoys.avg) >= 3 && (
            <Finding tone="info" icon={<Users size={18} />}>
              लड़कियों का औसत {gGirls.avg}% और लड़कों का {gBoys.avg}% है: <b>{gGirls.avg > gBoys.avg ? 'लड़कियाँ' : 'लड़के'} {Math.abs(Math.round((gGirls.avg - gBoys.avg) * 10) / 10)} अंक आगे</b> हैं।
            </Finding>
          )}
          {attLow && attHigh && attLow !== attHigh && attHigh.avg - attLow.avg >= 3 && (
            <Finding tone="info" icon={<CalendarCheck size={18} />} action="कम उपस्थिति वाले बच्चों के घर संपर्क करें; नियमित आना अंकों से सीधा जुड़ा है।">
              {attHigh.label.replace('days or more', 'या ज़्यादा दिन').replace('days', 'दिन')} आने वाले बच्चों का औसत <b>{attHigh.avg}%</b>, जबकि {attLow.label.replace('Under', 'से कम').replace('days', 'दिन')} वालों का <b>{attLow.avg}%</b>।
            </Finding>
          )}
        </ul>
        <button type="button" className="si-link si-findings-more" onClick={() => setAllFindings((v) => !v)} aria-expanded={allFindings}>
          {allFindings ? 'कम दिखाएँ' : 'सभी बातें देखें'}
        </button>
      </section>

      <SectionCard icon={<Target size={18} />} title="Three groups of students" color="#059669"
        subtitle={`Top 5% (${o.cutoff}% or more), between the average and the top, and below the school average of ${o.avg}%`}>
        <GroupBar groups={g} />
        <div className="smr-groups">
          {['top', 'middle', 'below'].map((k) => (
            <div key={k} className="smr-group" style={{ '--c': GROUP[k].color }}>
              <div className="smr-group-head">
                <span>{GROUP[k].label}</span>
                <small lang="hi">{GROUP[k].hi}</small>
              </div>
              <div className="smr-group-value">{fmt(g[k].count)} <small>students ({g[k].pct}%)</small></div>
              <dl>
                <div><dt>Average</dt><dd>{num(g[k].avg)}</dd></div>
                <div><dt>Range</dt><dd>{g[k].count ? `${g[k].min}–${g[k].max}%` : '—'}</dd></div>
              </dl>
              <p lang="hi">
                {k === 'top' && 'इन्हें आगे बढ़ाएँ: ओलंपियाड, छात्रवृत्ति परीक्षाएँ और कक्षा में साथियों की मदद (peer tutor) की ज़िम्मेदारी दें।'}
                {k === 'middle' && 'ये अच्छा कर रहे हैं। थोड़े अतिरिक्त अभ्यास से इनमें से कई टॉप समूह में आ सकते हैं।'}
                {k === 'below' && 'इन्हें सबसे ज़्यादा मदद चाहिए: छोटे समूह में दोबारा पढ़ाएँ और हर महीने प्रगति देखें।'}
              </p>
            </div>
          ))}
        </div>

        <h4 className="smr-subhead">How the marks are spread</h4>
        <ResponsiveContainer width="100%" height={230}>
          <BarChart data={data.bands} margin={{ top: 22, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} allowDecimals={false} />
            <RTooltip content={<ChartTooltip unit=" students" />} cursor={{ fill: 'rgba(13,127,116,0.06)' }} />
            <Bar dataKey="count" name="Students" radius={[6, 6, 0, 0]} maxBarSize={64}>
              {data.bands.map((b) => <Cell key={b.key} fill={BAND_COLORS[b.key]} />)}
              <LabelList dataKey="count" position="top" style={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <Help>हर खंभा बताता है कि कितने बच्चों के अंक उस सीमा में आए। बाईं ओर (लाल/नारंगी) जितने ज़्यादा बच्चे, उतनी ज़्यादा मदद की ज़रूरत।</Help>
      </SectionCard>

      <div className="smr-two">
        <SectionCard icon={<Scale size={18} />} title="School vs block, district and state" color="#6366f1"
          subtitle={`Average marks, ${data.exam} exam`}>
          <div className="smr-bench">
            {benchRows.map(([k, hi, v]) => (
              <div key={k} className="smr-bench-row">
                <span className="smr-bench-label">{k}<small lang="hi">{hi}</small></span>
                <span className="smr-bench-track">
                  <span style={{ width: `${(v / benchMax) * 100}%`, background: AREA[k] }} />
                </span>
                <b>{v}%</b>
              </div>
            ))}
          </div>
          <Help>आपका स्कूल (गहरा हरा) बाकी पट्टियों से छोटा है तो स्कूल का औसत उस क्षेत्र से कम है।</Help>
        </SectionCard>

        <SectionCard icon={<CalendarCheck size={18} />} title="Attendance and marks" color="#0284c7"
          subtitle="Average marks by days attended last year">
          {attKnown.length ? (
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={data.attendance} margin={{ top: 22, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} />
                <YAxis {...axisProps} domain={[0, 100]} />
                <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(13,127,116,0.06)' }} />
                <Bar dataKey="avg" name="Average marks" radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {data.attendance.map((a, i) => <Cell key={a.label} fill={ATT_COLORS[Math.min(i, ATT_COLORS.length - 1)]} />)}
                  <LabelList dataKey="avg" position="top" formatter={(v) => (v == null ? '' : `${v}%`)} style={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <ChartEmpty height={210}>Attendance is not recorded for these students.</ChartEmpty>}
          <Help>पिछले साल कितने दिन स्कूल आए और कितने अंक आए। आमतौर पर ज़्यादा उपस्थिति वाले बच्चों के अंक भी ज़्यादा होते हैं।</Help>
        </SectionCard>
      </div>

      <SectionCard icon={<Layers size={18} />} title="Class-wise benchmark" color="#7c3aed"
        subtitle="Each class split into its own top 5%, middle and below-average groups, and compared with the same class in the block and state">
        <TableContainer className="smr-table">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Class (now)</TableCell>
                <TableCell align="right">Students</TableCell>
                <TableCell align="right">Average</TableCell>
                <TableCell align="right">vs block</TableCell>
                <TableCell align="right">Top 5%</TableCell>
                <TableCell align="right">Between</TableCell>
                <TableCell align="right">Below avg.</TableCell>
                <TableCell align="right">Below 33%</TableCell>
                <TableCell sx={{ width: 90 }}>Split</TableCell>
                {gr && <TableCell align="right">vs last year</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {classRows.map((c) => (
                <TableRow key={c.cls} hover>
                  <TableCell><b>{c.label}</b></TableCell>
                  <TableCell align="right">{fmt(c.count)}</TableCell>
                  <TableCell align="right"><b>{c.avg}%</b><div className="si-sub">block {num(c.area?.block)}, state {num(c.area?.state)}</div></TableCell>
                  <TableCell align="right"><Delta value={diff(c.avg, c.area?.block)} /></TableCell>
                  <TableCell align="right">{fmt(c.groups.top.count)}<div className="si-sub">{c.cutoff}%+</div></TableCell>
                  <TableCell align="right">{fmt(c.groups.middle.count)}</TableCell>
                  <TableCell align="right">{fmt(c.groups.below.count)}<div className="si-sub">under {c.avg}%</div></TableCell>
                  <TableCell align="right" style={{ color: c.below33 ? FAIL : undefined, fontWeight: c.below33 ? 800 : 400 }}>{fmt(c.below33)}</TableCell>
                  <TableCell><GroupBar groups={c.groups} height={14} labels={false} /></TableCell>
                  {gr && <TableCell align="right">{c.growthN ? <Delta value={c.growth} /> : '—'}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <Help>
          "Class (now)" वह कक्षा है जिसमें बच्चा आज पढ़ रहा है; अंक उसकी पिछली कक्षा की {data.exam} की परीक्षा के हैं।
          हर कक्षा के समूह उसी कक्षा के औसत और टॉप 5% से बने हैं।
        </Help>

        <h4 className="smr-subhead">Average marks by class</h4>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={classChart} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="name" {...axisProps} />
            <YAxis {...axisProps} domain={[0, 100]} />
            <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(13,127,116,0.06)' }} />
            {['School', 'Block', 'State'].map((k) => <Bar key={k} dataKey={k} fill={AREA[k]} radius={[5, 5, 0, 0]} maxBarSize={26} />)}
          </BarChart>
        </ResponsiveContainer>
        <div className="sdx-legend">{['School', 'Block', 'State'].map((k) => <span key={k}><i style={{ background: AREA[k] }} />{k}</span>)}</div>
      </SectionCard>

      {gr && gr.matched > 0 && (
        <SectionCard icon={<TrendingUp size={18} />} title="Did the same students do better?" color="#0d9488"
          subtitle={`${fmt(gr.matched)} students found in both years: ${gr.prevExam} exam vs ${data.exam} exam`}>
          <div className="smr-growth">
            <div className="smr-growth-avg">
              <div><small>{gr.prevExam}</small><b>{gr.prevAvg}%</b></div>
              <ArrowUpRight size={22} aria-hidden="true" style={{ transform: gr.nowAvg < gr.prevAvg ? 'rotate(90deg)' : 'none', color: gr.nowAvg < gr.prevAvg ? '#ea580c' : '#059669' }} />
              <div><small>{data.exam}</small><b>{gr.nowAvg}%</b></div>
              <Delta value={diff(gr.nowAvg, gr.prevAvg)} />
            </div>
            <div className="si-move">
              {[
                ['up', 'Marks went up', 'अंक बढ़े (3+)', gr.improved, <ArrowUpRight key="u" size={15} />],
                ['same', 'About the same', 'लगभग वही', gr.same, <Minus key="s" size={15} />],
                ['down', 'Marks went down', 'अंक घटे (3+)', gr.declined, <ArrowDownRight key="d" size={15} />],
              ].map(([k, l, hi, n, icon]) => (
                <div key={k} className="si-move-row">
                  <div className="si-move-label"><b>{icon} {l}</b><span lang="hi">{hi}</span></div>
                  <div className="si-move-bar">
                    <span className={k} style={{ width: `${Math.max(3, (n / gr.matched) * 100)}%` }}>{fmt(n)} ({Math.round((n / gr.matched) * 100)}%)</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="smr-chips">
            <Pill color="#059669">{fmt(gr.bigGain)} rose by 10+ marks</Pill>
            <Pill color="#be123c">{fmt(gr.bigFall)} fell by 10+ marks</Pill>
            {gr.stuckBelow33 > 0 && <Pill color={FAIL}>{fmt(gr.stuckBelow33)} below 33% both years</Pill>}
            {gr.newAdmissionsWithoutPrev > 0 && <Pill color="#64748b">{fmt(gr.newAdmissionsWithoutPrev)} without last year's marks</Pill>}
          </div>
          <Help>हर बच्चे के इस साल के अंकों की तुलना उसी बच्चे के पिछले साल के अंकों से की गई है (PEN से मिलाकर), चाहे वह पिछले साल किसी और स्कूल में रहा हो।</Help>
        </SectionCard>
      )}

      <div className="smr-two">
        {[['Boys and girls', data.byGender, 'लड़के और लड़कियाँ'], ['Social category', data.byCategory, 'सामाजिक वर्ग']].map(([t, rows, hi]) => (
          <SectionCard key={t} icon={<Users size={18} />} title={t} subtitle={hi} color={t === 'Boys and girls' ? '#db2777' : '#ea580c'}>
            <TableContainer className="smr-table">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Group</TableCell>
                    <TableCell align="right">Students</TableCell>
                    <TableCell align="right">Average</TableCell>
                    <TableCell align="right">75%+</TableCell>
                    <TableCell align="right">Below 33%</TableCell>
                    <TableCell align="right">Top 5%</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.key} hover>
                      <TableCell><b>{r.label}</b>{GENDER_HI[r.label] && <div className="si-sub" lang="hi">{GENDER_HI[r.label]}</div>}</TableCell>
                      <TableCell align="right">{fmt(r.count)}</TableCell>
                      <TableCell align="right"><b>{r.avg}%</b><div className="si-sub"><Delta value={diff(r.avg, o.avg)} /></div></TableCell>
                      <TableCell align="right">{r.above75Pct}%</TableCell>
                      <TableCell align="right" style={{ color: r.below33Pct ? FAIL : undefined }}>{r.below33Pct}%</TableCell>
                      <TableCell align="right">{fmt(r.topCount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </SectionCard>
        ))}
      </div>

      <div id="smr-lists" className="smr-anchor"><StudentLists data={data} list={list} setList={setList} onPick={pick} /></div>

      <p className="si-foot">
        <Database size={13} />
        Source: UDISE+ student register {data.year} (live), previous-year marks (examMarksPY). {fmt(data.coverage.total)} active students:
        {' '}{fmt(data.coverage.recorded)} with marks, {fmt(data.coverage.newAdmission)} new admissions (999),
        {' '}{fmt(data.coverage.notEntered)} with marks not entered (0), {fmt(data.coverage.missing)} blank.
        {data.repeaters.count > 0 && ` ${fmt(data.repeaters.count)} students are repeating their class (average ${data.repeaters.avg}%, others ${data.repeaters.othersAvg}%).`}
        {' '}Block, district and state averages come from the Student Insights snapshot.
      </p>
      <StudentProfile id={profile?.id} year={data.year} udise={udise} standing={standing} onClose={() => setProfile(null)} />
    </>
  );
}

export default function SchoolMarksReport({ udise }) {
  const [year, setYear] = useState('2026-27');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await principalApi.getUdiseMarks({ year, udise: udise || undefined });
      const d = res.data;
      // students arrive as arrays in the order of studentCols
      const cols = d.studentCols || [];
      setData({ ...d, students: (d.students || []).map((row) => (Array.isArray(row) ? Object.fromEntries(cols.map((c, i) => [c, row[i]])) : row)) });
    } catch (err) {
      setData(null);
      setError(err.response?.data?.error || 'Could not load the marks report.');
    } finally {
      setLoading(false);
    }
  }, [year, udise]);

  useEffect(() => { load(); }, [load]);

  const examOf = { '2026-27': '2025-26', '2025-26': '2024-25' };

  return (
    <div className="smr">
      <PageHead
        icon={<School />}
        title="UDISE+ Marks Report"
        subtitle={data ? `${title(data.school.name)}, ${title(data.school.block)}, ${title(data.school.district)}` : 'Overall marks of every student in the school'}
        color="#0d7f74"
        color2="#0ea5e9"
        chips={(
          <>
            <Pill color={TOP}>Real UDISE+ data</Pill>
            <Pill color="#0284c7">{examOf[year]} exam</Pill>
            {data?.coverage && <Pill color="#7c3aed">{fmt(data.coverage.total)} students</Pill>}
          </>
        )}
        actions={(
          <div className="sdx-seg" role="tablist" aria-label="Exam year">
            {Object.entries(examOf).map(([reg, exam]) => (
              <button key={reg} type="button" role="tab" aria-selected={year === reg} className={year === reg ? 'on' : ''} style={{ '--c': TOP }}
                onClick={() => setYear(reg)} disabled={loading}>
                {exam} exam
              </button>
            ))}
          </div>
        )}
      />

      {loading && <div className="smr-state"><span className="smr-spin" /> Reading the UDISE+ register…</div>}
      {!loading && error && <div className="smr-state err"><AlertTriangle size={18} /> {error} <button type="button" className="si-link" onClick={load}>Try again</button></div>}
      {!loading && !error && data && !data.overall && (
        <div className="smr-state">
          {data.coverage.total === 0
            ? `UDISE ${data.school.udise} has no students in the UDISE+ register for ${data.year}.`
            : `No marks are recorded for this school's ${fmt(data.coverage.total)} students in the ${data.exam} exam.`}
        </div>
      )}
      {!loading && !error && data?.overall && <Report data={data} udise={udise} />}
    </div>
  );
}
