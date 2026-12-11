// Block Marks Report: the UDISE+ previous-year marks (examMarksPY) of every
// active student in the block, for the block officer. Aggregates only: block,
// cluster, school, class, gender and category averages; no student names or
// rows ever reach this page. Data: GET /block/udise-marks
// (blockMarks.service.js, built on the Student Insights snapshot).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import {
  Award, AlertTriangle, TrendingUp, TrendingDown, Database, Info, Layers, School, Search, Download,
  Scale, Target, ArrowUpRight, ArrowDownRight, Minus, Map as MapIcon, Users, ShieldCheck, ClipboardX, BarChart3,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer, Cell, LabelList,
} from 'recharts';
import { blockApi } from '../../services/api';
import { SectionCard, KpiGrid, KpiCard, PageHead, Pill, ChartTooltip, ChartEmpty, axisProps, gridProps } from './stateKit';
import './StudentInsights.css';
import './SchoolMarksReport.css';
import './BlockMarksReport.css';

const MAIN = '#4f46e5';
const FAIL = '#d9485f';
const AREA = { Block: '#4f46e5', District: '#0ea5e9', State: '#f59e0b' };
const BAND_COLORS = { 1: '#d9485f', 2: '#e2733a', 3: '#d49a2a', 4: '#3c9f78', 5: '#0d7f74', 6: '#0b5c55' };
const SCHOOL_BAND_COLORS = ['#d9485f', '#e2733a', '#d49a2a', '#3c9f78', '#0d7f74', '#0b5c55'];
const GENDER_HI = { Boys: 'लड़के', Girls: 'लड़कियाँ', Transgender: 'ट्रांसजेंडर' };

const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const num = (v, d = '—') => (v == null ? d : `${v}%`);
const diff = (a, b) => (a == null || b == null ? null : Math.round((a - b) * 10) / 10);
const signed = (v) => (v == null ? '' : `${v > 0 ? '+' : ''}${v}`);
const scoreColor = (v) => (v == null ? '#94a3b8' : v >= 75 ? '#0d7f74' : v >= 60 ? '#3c9f78' : v >= 45 ? '#d49a2a' : v >= 40 ? '#e2733a' : FAIL);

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

/* Average as a number with a short bar under it, coloured by level. */
function AvgCell({ value, max = 100 }) {
  if (value == null) return <span className="smr-muted">—</span>;
  return (
    <span className="bmr-avg">
      <b style={{ color: scoreColor(value) }}>{value}%</b>
      <span className="bmr-avg-track" aria-hidden="true"><span style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: scoreColor(value) }} /></span>
    </span>
  );
}

function Summary({ data, onSchools }) {
  const o = data.overall;
  const bm = data.benchmark;
  const ss = data.schoolSummary;
  const pr = data.progress;
  const vsDistrict = diff(o.avg, bm.district.avg);
  const ranked = data.clusters.filter((c) => c.avg != null && c.withMarks >= 50);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  return (
    <KpiGrid cols={4}>
      <KpiCard label="Block average" value={`${o.avg}%`} icon={<Target size={20} />} color="#4f46e5" gradientTo="#818cf8"
        badge={bm.district.avg != null ? `District ${bm.district.avg}% (${signed(vsDistrict)})` : `${data.exam} exam`} progress={o.avg}
        sub={<span lang="hi">राज्य {bm.state.avg}%{data.prev ? ` · पिछली परीक्षा ${data.prev.avg}%` : ''}</span>} />
      <KpiCard label="Students with marks" value={fmt(o.withMarks)} icon={<Database size={20} />} color="#7c3aed" gradientTo="#a78bfa"
        badge={`${Math.round((o.withMarks / (o.active || 1)) * 1000) / 10}%`} progress={(o.withMarks / (o.active || 1)) * 100}
        sub={<span lang="hi">{fmt(o.active)} पढ़ रहे बच्चों में से</span>} />
      <KpiCard label="Scored below 33%" value={fmt(o.below33)} icon={<AlertTriangle size={20} />} color="#e11d48" gradientTo="#fb7185"
        badge={`${o.below33Pct}%`} progress={o.below33Pct * 5}
        sub={<span lang="hi">ज़िले में {bm.district.below33Pct}%</span>} />
      <KpiCard label="Scored 75% or more" value={fmt(o.above75)} icon={<Award size={20} />} color="#059669" gradientTo="#34d399"
        badge={`${o.above75Pct}%`} progress={o.above75Pct}
        sub={<span lang="hi">ज़िले में {bm.district.above75Pct}%</span>} />
      <KpiCard label="Schools below 40% average" value={fmt(ss.below40)} icon={<School size={20} />} color="#ea580c" gradientTo="#fbbf24"
        badge={`of ${fmt(ss.ranked)}`} progress={ss.ranked ? (ss.below40 / ss.ranked) * 500 : 0} onClick={() => onSchools('weak')}
        sub={<span lang="hi">{fmt(ss.highFail)} स्कूलों में 25%+ बच्चे 33% से नीचे</span>} />
      <KpiCard label="Clusters" value={fmt(data.clusters.length)} icon={<MapIcon size={20} />} color="#0284c7" gradientTo="#38bdf8"
        badge={best ? `Top ${best.avg}%` : undefined} progress={best?.avg}
        sub={<span lang="hi">{best && worst && best !== worst ? `सबसे आगे ${best.name}, सबसे पीछे ${worst.name}` : `${fmt(ss.total)} स्कूल`}</span>} />
      {pr ? (
        <>
          <KpiCard label="Marks went up" value={fmt(pr.improved)} icon={<TrendingUp size={20} />} color="#0d9488" gradientTo="#5eead4"
            badge={`${pr.improvedPct}%`} progress={pr.improvedPct}
            sub={<span lang="hi">वही बच्चे, पिछली परीक्षा से 3+ अंक ज़्यादा</span>} />
          <KpiCard label="Marks went down" value={fmt(pr.declined)} icon={<ArrowDownRight size={20} />} color="#be123c" gradientTo="#f97316"
            badge={`${pr.declinedPct}%`} progress={pr.declinedPct}
            sub={<span lang="hi">वही बच्चे, पिछली परीक्षा से 3+ अंक कम</span>} />
        </>
      ) : (
        <>
          <KpiCard label="Schools at 70%+ average" value={fmt(ss.above70)} icon={<Award size={20} />} color="#0d9488" gradientTo="#5eead4"
            badge={`of ${fmt(ss.ranked)}`} progress={ss.ranked ? (ss.above70 / ss.ranked) * 100 : 0} onClick={() => onSchools('all')}
            sub={<span lang="hi">ब्लॉक के सबसे अच्छे स्कूल</span>} />
          <KpiCard label="Schools with marks pending" value={fmt(ss.pending)} icon={<ClipboardX size={20} />} color="#be123c" gradientTo="#f97316"
            badge={`${fmt(ss.pendingStudents)} students`} progress={ss.total ? (ss.pending / ss.total) * 500 : 0} onClick={() => onSchools('pending')}
            sub={<span lang="hi">आधे से कम बच्चों के अंक दर्ज</span>} />
        </>
      )}
    </KpiGrid>
  );
}

const SCHOOL_LISTS = [
  ['all', 'All schools', '#475569'],
  ['weak', 'Needs attention', FAIL],
  ['up', 'Improved 5+', '#059669'],
  ['down', 'Fell 5+', '#be123c'],
  ['pending', 'Marks pending', '#7c3aed'],
];

function schoolFilter(list, minRank) {
  const ranked = (s) => s.withMarks >= minRank && s.avg != null;
  switch (list) {
    case 'weak': return (s) => ranked(s) && (s.avg < 40 || s.below33Pct >= 25);
    case 'up': return (s) => ranked(s) && s.change != null && s.change >= 5;
    case 'down': return (s) => ranked(s) && s.change != null && s.change <= -5;
    case 'pending': return (s) => s.students >= 10 && s.coveragePct < 50;
    default: return () => true;
  }
}

function toCsv(rows, hasPrev) {
  const head = ['Rank', 'UDISE', 'School', 'Cluster', 'Management', 'Location', 'Students', 'With marks', 'Coverage %',
    'Average %', 'Below 33 %', '75+ %', ...(hasPrev ? ['Last exam avg %', 'Change'] : [])];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [head.map(esc).join(','), ...rows.map((s, i) => [
    i + 1, s.udise, s.name, s.clusterName, s.management, s.location, s.students, s.withMarks, s.coveragePct,
    s.avg ?? '', s.below33Pct ?? '', s.above75Pct ?? '', ...(hasPrev ? [s.prevAvg ?? '', s.change ?? ''] : []),
  ].map(esc).join(','))].join('\n');
}

function Schools({ data, list, setList, cluster, setCluster }) {
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(40);
  const hasPrev = !!data.prevExam;
  const blockAvg = data.overall.avg;

  const rows = useMemo(() => {
    let r = data.schools.filter(schoolFilter(list, data.minRank));
    if (list === 'weak') r = [...r].sort((a, b) => a.avg - b.avg);
    if (list === 'up') r = [...r].sort((a, b) => b.change - a.change);
    if (list === 'down') r = [...r].sort((a, b) => a.change - b.change);
    if (list === 'pending') r = [...r].sort((a, b) => a.coveragePct - b.coveragePct);
    if (cluster !== 'ALL') r = r.filter((s) => (s.cluster || s.clusterName) === cluster);
    const t = q.trim().toLowerCase();
    if (t) r = r.filter((s) => s.name.toLowerCase().includes(t) || s.udise.includes(t));
    return r;
  }, [data, list, cluster, q]);

  const count = (k) => data.schools.filter(schoolFilter(k, data.minRank)).length;

  const download = () => {
    const blob = new Blob([`﻿${toCsv(rows, hasPrev)}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `block_${data.block.code}_${data.exam}_schools_${list}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <SectionCard icon={<School size={18} />} title="School-wise report" color="#0d7f74"
      subtitle={`All ${fmt(data.schools.length)} schools of the block, best average first. Download any list as a spreadsheet.`}
      action={<button type="button" className="smr-btn" onClick={download} disabled={!rows.length}><Download size={15} /> Download CSV</button>}>
      <div className="smr-listbar">
        <div className="sdx-seg" role="tablist" aria-label="School list">
          {SCHOOL_LISTS.filter(([k]) => hasPrev || (k !== 'up' && k !== 'down')).map(([k, l, c]) => (
            <button key={k} type="button" role="tab" aria-selected={list === k} className={list === k ? 'on' : ''} style={{ '--c': c }}
              onClick={() => { setList(k); setLimit(40); }}>
              {l} <span className="smr-count">{fmt(count(k))}</span>
            </button>
          ))}
        </div>
        <div className="smr-filters">
          <select className="smr-select" value={cluster} onChange={(e) => { setCluster(e.target.value); setLimit(40); }} aria-label="Cluster">
            <option value="ALL">All clusters</option>
            {[...data.clusters].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
              <option key={c.code || c.name} value={c.code || c.name}>{c.name}</option>
            ))}
          </select>
          <label className="smr-search">
            <Search size={15} aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="School name or UDISE" aria-label="Search a school" />
          </label>
        </div>
      </div>

      {rows.length === 0 ? <ChartEmpty height={120}>No schools in this list.</ChartEmpty> : (
        <TableContainer className="smr-table">
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>School</TableCell>
                <TableCell>Cluster</TableCell>
                <TableCell align="right">With marks</TableCell>
                <TableCell>Average</TableCell>
                <TableCell align="right">vs block</TableCell>
                <TableCell align="right">Below 33%</TableCell>
                <TableCell align="right">75%+</TableCell>
                {hasPrev && <TableCell align="right">vs {data.prevExam}</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.slice(0, limit).map((s, i) => (
                <TableRow key={s.udise} hover>
                  <TableCell className="smr-muted">{i + 1}</TableCell>
                  <TableCell className="bmr-school">
                    <b>{s.name}</b>
                    <div className="si-sub">{s.udise} · {s.management} · {s.location}</div>
                  </TableCell>
                  <TableCell>{s.clusterName}</TableCell>
                  <TableCell align="right">
                    {fmt(s.withMarks)}
                    <div className="si-sub" style={{ color: s.coveragePct < 50 ? FAIL : undefined }}>{s.coveragePct}% of {fmt(s.students)}</div>
                  </TableCell>
                  <TableCell>
                    {s.few ? <span className="smr-muted" title={`Fewer than ${data.minShow} students with marks: not shown`}>Too few</span> : <AvgCell value={s.avg} />}
                  </TableCell>
                  <TableCell align="right"><Delta value={diff(s.avg, blockAvg)} /></TableCell>
                  <TableCell align="right" style={{ color: s.below33Pct >= 25 ? FAIL : undefined, fontWeight: s.below33Pct >= 25 ? 800 : 400 }}>{num(s.below33Pct)}</TableCell>
                  <TableCell align="right">{num(s.above75Pct)}</TableCell>
                  {hasPrev && <TableCell align="right">{s.change == null ? <span className="smr-muted">—</span> : <><Delta value={s.change} /><div className="si-sub">was {s.prevAvg}%</div></>}</TableCell>}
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
      <Help>
        "Needs attention" = स्कूल औसत 40% से कम या 25% से ज़्यादा बच्चे 33% से नीचे ({data.minRank}+ बच्चों वाले स्कूल)।
        {data.minShow} से कम बच्चों वाले स्कूल का औसत नहीं दिखाया जाता, ताकि किसी एक बच्चे के अंक पहचाने न जा सकें।
      </Help>
    </SectionCard>
  );
}

function Report({ data }) {
  const [list, setList] = useState('all');
  const [cluster, setCluster] = useState('ALL');
  const [showAbout, setShowAbout] = useState(false);
  const [allFindings, setAllFindings] = useState(false);
  const o = data.overall;
  const bm = data.benchmark;
  const ss = data.schoolSummary;
  const pr = data.progress;
  const hasPrev = !!data.prevExam;

  const openSchools = (k, c = 'ALL') => {
    setList(k);
    setCluster(c);
    requestAnimationFrame(() => {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      document.getElementById('bmr-schools')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  };

  const rankedClusters = data.clusters.filter((c) => c.avg != null && c.withMarks >= 50);
  const bestCluster = rankedClusters[0];
  const worstCluster = rankedClusters[rankedClusters.length - 1];
  const vsDistrict = diff(o.avg, bm.district.avg);
  const classGap = data.classes.filter((c) => c.district != null && c.withMarks >= 100)
    .map((c) => ({ ...c, gap: diff(c.avg, c.district) }));
  const weakestClass = [...classGap].sort((a, b) => a.gap - b.gap)[0];
  const lowestClass = [...data.classes].filter((c) => c.withMarks >= 100).sort((a, b) => a.avg - b.avg)[0];
  const girls = data.byGender.find((x) => x.key === '2');
  const boys = data.byGender.find((x) => x.key === '1');
  const general = data.byCategory.find((x) => x.key === '1');
  const lowestCat = [...data.byCategory].filter((x) => x.key !== '1' && x.withMarks >= 100).sort((a, b) => a.avg - b.avg)[0];
  const fallers = data.schools.filter(schoolFilter('down', data.minRank)).length;

  const benchRows = [
    ['Block', 'आपका ब्लॉक', bm.block],
    ['District', 'ज़िला', bm.district],
    ['State', 'राज्य', bm.state],
  ].filter(([, , v]) => v.avg != null);
  const benchMax = Math.max(1, ...benchRows.map(([, , v]) => v.avg));
  const classChart = data.classes.map((c) => ({
    name: c.label.replace('Balvatika ', 'BV ').replace('Class ', ''),
    Block: c.avg, District: c.district, State: c.state,
  }));

  return (
    <>
      <Summary data={data} onSchools={openSchools} />

      <div className="si-intro" lang="hi">
        <ShieldCheck size={16} aria-hidden="true" />
        <p>
          ये ब्लॉक के सभी स्कूलों के <b>UDISE+ के असली अंक</b> हैं: आज पढ़ रहे बच्चों के <b>{data.exam} की परीक्षा</b> के कुल प्रतिशत।
          यहाँ <b>किसी बच्चे का नाम या निजी जानकारी नहीं</b> दिखाई जाती, सिर्फ़ स्कूल, संकुल और ब्लॉक के कुल आँकड़े।
          {showAbout && (
            <> 999 (नया दाखिला), 0 (अंक दर्ज नहीं) और खाली अंक गिनती में नहीं लिए गए। स्कूलों की रैंकिंग सिर्फ़ उन स्कूलों की है जहाँ {data.minRank} या ज़्यादा बच्चों के अंक दर्ज हैं।
              आँकड़े Student Insights snapshot से हैं{data.snapshotAt ? ` (${new Date(data.snapshotAt).toLocaleDateString('en-IN')})` : ''}।</>
          )}
        </p>
        <button type="button" className="si-link" onClick={() => setShowAbout((v) => !v)} aria-expanded={showAbout}>
          {showAbout ? 'कम दिखाएँ' : 'और जानें'}
        </button>
      </div>

      <section className="si-findings">
        <header><h3>मुख्य बातें और क्या करें <span>Key findings</span></h3></header>
        <ul className={`si-findings-list ${allFindings ? 'all' : ''}`}>
          {vsDistrict != null && (
            <Finding tone={vsDistrict < -2 ? 'bad' : vsDistrict > 2 ? 'good' : 'info'} icon={<Scale size={18} />}
              action={vsDistrict < -2 ? 'ज़िले के अच्छे ब्लॉकों से तुलना करें और नीचे सबसे पीछे वाले संकुलों पर पहले ध्यान दें।' : 'यह स्तर बनाए रखें; नीचे के संकुल और स्कूलों पर ध्यान दें।'}>
              ब्लॉक का औसत <b>{o.avg}%</b> है, ज़िले का {bm.district.avg}% और राज्य का {bm.state.avg}%: ब्लॉक ज़िले से <b>{Math.abs(vsDistrict)} अंक {vsDistrict < 0 ? 'पीछे' : 'आगे'}</b> है।
              {data.prev && <> पिछली परीक्षा ({data.prevExam}) में ब्लॉक औसत {data.prev.avg}% था।</>}
            </Finding>
          )}
          {ss.below40 + ss.highFail > 0 && (
            <Finding tone="bad" icon={<School size={18} />} action="इन स्कूलों का निरीक्षण प्राथमिकता से करें और प्रधानपाठक के साथ उपचारात्मक शिक्षण की योजना बनाएँ। सूची 'Needs attention' में है।">
              <b>{fmt(data.schools.filter(schoolFilter('weak', data.minRank)).length)} स्कूलों</b> को तुरंत ध्यान चाहिए: {fmt(ss.below40)} का औसत 40% से कम है और {fmt(ss.highFail)} में 25% से ज़्यादा बच्चे 33% से नीचे हैं।
            </Finding>
          )}
          {o.below33 > 0 && (
            <Finding tone="warn" icon={<AlertTriangle size={18} />} action="हर संकुल समन्वयक (CAC) अपने स्कूलों में 33% से कम वाले बच्चों के लिए उपचारात्मक कक्षाओं की निगरानी करे।">
              ब्लॉक में <b>{fmt(o.below33)} बच्चों ({o.below33Pct}%)</b> के 33% से कम अंक आए (ज़िले में {bm.district.below33Pct}%)।
            </Finding>
          )}
          {bestCluster && worstCluster && bestCluster !== worstCluster && (
            <Finding tone="warn" icon={<MapIcon size={18} />} action={`${worstCluster.name} संकुल के CAC के साथ समीक्षा बैठक करें; ${bestCluster.name} संकुल के अच्छे तरीके साझा करें।`}>
              सबसे पीछे <b>{worstCluster.name}</b> संकुल है (औसत {worstCluster.avg}%), सबसे आगे <b>{bestCluster.name}</b> ({bestCluster.avg}%): दोनों में <b>{diff(bestCluster.avg, worstCluster.avg)} अंक</b> का अंतर।
            </Finding>
          )}
          {weakestClass && weakestClass.gap < -1 && (
            <Finding tone="warn" icon={<Layers size={18} />} action={`${weakestClass.label} के विषय शिक्षकों का प्रशिक्षण और इस कक्षा की इकाई परीक्षाओं की निगरानी करें।`}>
              ज़िले के मुक़ाबले सबसे पीछे <b>{weakestClass.label}</b> है: ब्लॉक {weakestClass.avg}%, ज़िला {weakestClass.district}%।
              {lowestClass && lowestClass !== weakestClass && <> सबसे कम औसत {lowestClass.label} का है ({lowestClass.avg}%)।</>}
            </Finding>
          )}
          {pr && (
            <Finding tone={pr.declined > pr.improved ? 'warn' : 'good'} icon={pr.declined > pr.improved ? <TrendingDown size={18} /> : <TrendingUp size={18} />}
              action={fallers > 0 ? `जिन ${fmt(fallers)} स्कूलों का औसत 5+ अंक गिरा, उनकी सूची 'Fell 5+' में है। वहाँ कारण जानें।` : undefined}>
              वही {fmt(pr.compared)} बच्चे: {data.prevExam} में औसत {pr.prevAvg}%, {data.exam} में {pr.nowAvg}%। <b>{fmt(pr.improved)} के अंक बढ़े</b>, <b>{fmt(pr.declined)} के घटे</b>।
            </Finding>
          )}
          {pr && pr.lowStart > 0 && (
            <Finding tone={pr.lowCrossedPct >= 50 ? 'good' : 'warn'} icon={<ArrowUpRight size={18} />}>
              पिछली परीक्षा में 33% से नीचे के {fmt(pr.lowStart)} बच्चों में से <b>{fmt(pr.lowCrossed)} ({pr.lowCrossedPct}%)</b> इस बार 33% से ऊपर आ गए।
            </Finding>
          )}
          {girls && boys && Math.abs(girls.avg - boys.avg) >= 2 && (
            <Finding tone="info" icon={<Users size={18} />}>
              लड़कियों का औसत {girls.avg}% और लड़कों का {boys.avg}% है: <b>{girls.avg > boys.avg ? 'लड़कियाँ' : 'लड़के'} {Math.abs(diff(girls.avg, boys.avg))} अंक आगे</b> हैं।
            </Finding>
          )}
          {general && lowestCat && general.avg - lowestCat.avg >= 3 && (
            <Finding tone="info" icon={<Users size={18} />} action={`${lowestCat.label} वर्ग के बच्चों वाले स्कूलों में अतिरिक्त सहायता और छात्रवृत्ति/योजनाओं की पहुँच देखें।`}>
              {lowestCat.label} वर्ग का औसत <b>{lowestCat.avg}%</b> है, सामान्य वर्ग का {general.avg}%: {diff(general.avg, lowestCat.avg)} अंक का अंतर।
            </Finding>
          )}
          {ss.pending > 0 && (
            <Finding tone="warn" icon={<ClipboardX size={18} />} action="इन स्कूलों से UDISE+ में पिछले साल के अंक जल्द दर्ज करवाएँ। सूची 'Marks pending' में है।">
              <b>{fmt(ss.pending)} स्कूलों</b> में आधे से कम बच्चों के अंक दर्ज हैं ({fmt(ss.pendingStudents)} बच्चों के अंक नहीं)।
            </Finding>
          )}
        </ul>
        <button type="button" className="si-link si-findings-more" onClick={() => setAllFindings((v) => !v)} aria-expanded={allFindings}>
          {allFindings ? 'कम दिखाएँ' : 'सभी बातें देखें'}
        </button>
      </section>

      <div className="smr-two">
        <SectionCard icon={<Scale size={18} />} title="Block vs district and state" color="#6366f1" subtitle={`Average marks, ${data.exam} exam`}>
          <div className="smr-bench">
            {benchRows.map(([k, hi, v]) => (
              <div key={k} className="smr-bench-row">
                <span className="smr-bench-label">{k}<small lang="hi">{hi}</small></span>
                <span className="smr-bench-track"><span style={{ width: `${(v.avg / benchMax) * 100}%`, background: AREA[k] }} /></span>
                <b>{v.avg}%</b>
              </div>
            ))}
          </div>
          <div className="bmr-mini">
            {benchRows.map(([k, , v]) => (
              <div key={k}>
                <span>{k}</span>
                <b style={{ color: FAIL }}>{v.below33Pct}%</b><small>below 33%</small>
                <b style={{ color: '#059669' }}>{v.above75Pct}%</b><small>75% or more</small>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard icon={<BarChart3 size={18} />} title="How the marks are spread" color="#0d7f74" subtitle={`${fmt(o.withMarks)} students with marks`}>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={o.bands} margin={{ top: 22, right: 8, left: -6, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} allowDecimals={false} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
              <RTooltip content={<ChartTooltip unit=" students" />} cursor={{ fill: 'rgba(13,127,116,0.06)' }} />
              <Bar dataKey="count" name="Students" radius={[6, 6, 0, 0]} maxBarSize={64}>
                {o.bands.map((b) => <Cell key={b.key} fill={BAND_COLORS[b.key]} />)}
                <LabelList dataKey="pct" position="top" formatter={(v) => `${v}%`} style={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <Help>हर खंभा बताता है कि ब्लॉक के कितने बच्चे उस अंक-सीमा में हैं। ऊपर लिखा % सभी अंक वाले बच्चों में हिस्सा है।</Help>
        </SectionCard>
      </div>

      <SectionCard icon={<MapIcon size={18} />} title="Cluster ranking" color="#0284c7"
        subtitle="Every cluster of the block, best average first. Click a cluster to see its schools.">
        <TableContainer className="smr-table bmr-scroll">
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>Cluster</TableCell>
                <TableCell align="right">Schools</TableCell>
                <TableCell align="right">With marks</TableCell>
                <TableCell>Average</TableCell>
                <TableCell align="right">vs block</TableCell>
                <TableCell align="right">Below 33%</TableCell>
                <TableCell align="right">75%+</TableCell>
                {hasPrev && <TableCell align="right">vs {data.prevExam}</TableCell>}
                <TableCell align="right">Weak schools</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.clusters.map((c, i) => (
                <TableRow key={c.code || c.name} hover className="bmr-click" onClick={() => openSchools('all', c.code || c.name)}>
                  <TableCell className="smr-muted">{i + 1}</TableCell>
                  <TableCell>
                    <button type="button" className="bmr-linkbtn" onClick={(e) => { e.stopPropagation(); openSchools('all', c.code || c.name); }}>{c.name}</button>
                    {c.best && <div className="si-sub">Best: {c.best}</div>}
                  </TableCell>
                  <TableCell align="right">{fmt(c.schools)}</TableCell>
                  <TableCell align="right">{fmt(c.withMarks)}<div className="si-sub" style={{ color: c.coveragePct < 60 ? FAIL : undefined }}>{c.coveragePct}%</div></TableCell>
                  <TableCell><AvgCell value={c.avg} /></TableCell>
                  <TableCell align="right"><Delta value={diff(c.avg, o.avg)} /></TableCell>
                  <TableCell align="right" style={{ color: c.below33Pct >= 5 ? FAIL : undefined }}>{c.below33Pct}%</TableCell>
                  <TableCell align="right">{c.above75Pct}%</TableCell>
                  {hasPrev && <TableCell align="right"><Delta value={c.change} /></TableCell>}
                  <TableCell align="right" style={{ color: c.weakSchools ? FAIL : undefined, fontWeight: c.weakSchools ? 800 : 400 }}>{c.weakSchools || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <Help>"Weak schools" = उस संकुल के वे स्कूल जिनका औसत 40% से कम है। संकुल का औसत उसके सभी बच्चों के अंकों से निकाला गया है।</Help>
      </SectionCard>

      <div className="smr-two">
        <SectionCard icon={<School size={18} />} title="How schools are spread" color="#ea580c"
          subtitle={`${fmt(ss.ranked)} schools with ${data.minRank}+ students with marks, by school average`}>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={ss.bands} margin={{ top: 22, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} allowDecimals={false} />
              <RTooltip content={<ChartTooltip unit=" schools" />} cursor={{ fill: 'rgba(234,88,12,0.06)' }} />
              <Bar dataKey="schools" name="Schools" radius={[6, 6, 0, 0]} maxBarSize={56}>
                {ss.bands.map((b, i) => <Cell key={b.label} fill={SCHOOL_BAND_COLORS[i]} />)}
                <LabelList dataKey="schools" position="top" style={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="smr-chips">
            {hasPrev && <Pill color="#059669">{fmt(ss.improved5)} schools improved 5+ marks</Pill>}
            {hasPrev && <Pill color="#be123c">{fmt(ss.declined5)} schools fell 5+ marks</Pill>}
            <Pill color="#64748b">{fmt(ss.total - ss.ranked)} schools with too few marks to rank</Pill>
          </div>
        </SectionCard>

        {pr ? (
          <SectionCard icon={<TrendingUp size={18} />} title="Did the same students do better?" color="#0d9488"
            subtitle={`${fmt(pr.compared)} students found in both years: ${data.prevExam} exam vs ${data.exam} exam`}>
            <div className="smr-growth-avg bmr-growth-avg">
              <div><small>{data.prevExam}</small><b>{pr.prevAvg}%</b></div>
              <ArrowUpRight size={22} aria-hidden="true" style={{ transform: pr.nowAvg < pr.prevAvg ? 'rotate(90deg)' : 'none', color: pr.nowAvg < pr.prevAvg ? '#ea580c' : '#059669' }} />
              <div><small>{data.exam}</small><b>{pr.nowAvg}%</b></div>
              <Delta value={diff(pr.nowAvg, pr.prevAvg)} />
            </div>
            <div className="si-move">
              {[
                ['up', 'Marks went up', 'अंक बढ़े (3+)', pr.improved, <ArrowUpRight key="u" size={15} />],
                ['same', 'About the same', 'लगभग वही', pr.steady, <Minus key="s" size={15} />],
                ['down', 'Marks went down', 'अंक घटे (3+)', pr.declined, <ArrowDownRight key="d" size={15} />],
              ].map(([k, l, hi, v, icon]) => (
                <div key={k} className="si-move-row">
                  <div className="si-move-label"><b>{icon} {l}</b><span lang="hi">{hi}</span></div>
                  <div className="si-move-bar">
                    <span className={k} style={{ width: `${Math.max(3, (v / pr.compared) * 100)}%` }}>{fmt(v)} ({Math.round((v / pr.compared) * 100)}%)</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="smr-chips">
              {pr.lowStart > 0 && <Pill color="#059669">{fmt(pr.lowCrossed)} of {fmt(pr.lowStart)} crossed 33%</Pill>}
              {pr.highStart > 0 && <Pill color="#0d7f74">{pr.highKeptPct}% of 75%+ scorers stayed 75%+</Pill>}
              <Pill color="#be123c">{fmt(pr.bigDrop)} fell by 10+ marks</Pill>
            </div>
            <Help>हर बच्चे के इस साल के अंकों की तुलना उसी बच्चे के पिछले साल के अंकों से (PEN से मिलाकर) की गई है। सिर्फ़ कुल संख्या दिखाई गई है।</Help>
          </SectionCard>
        ) : (
          <SectionCard icon={<Database size={18} />} title="Marks entry in UDISE+" color="#7c3aed" subtitle={`${fmt(o.active)} students studying in the block`}>
            <div className="bmr-quality">
              {[
                ['Marks recorded', o.withMarks, '#0d7f74'],
                ['New admission (999)', o.newAdmission, '#0284c7'],
                ['Not entered (0)', o.notEntered, '#ea580c'],
                ['Blank', o.blank, FAIL],
              ].map(([l, v, c]) => (
                <div key={l} className="si-move-row">
                  <div className="si-move-label"><b>{l}</b><span>{fmt(v)} ({Math.round((v / (o.active || 1)) * 1000) / 10}%)</span></div>
                  <div className="si-move-bar"><span style={{ width: `${Math.max(1, (v / (o.active || 1)) * 100)}%`, background: c }} /></div>
                </div>
              ))}
            </div>
          </SectionCard>
        )}
      </div>

      <SectionCard icon={<Layers size={18} />} title="Class-wise benchmark" color="#7c3aed"
        subtitle="Each class of the block compared with the same class in the district and state">
        <TableContainer className="smr-table bmr-tall">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Class (now)</TableCell>
                <TableCell align="right">With marks</TableCell>
                <TableCell>Block average</TableCell>
                <TableCell align="right">District</TableCell>
                <TableCell align="right">vs district</TableCell>
                <TableCell align="right">State</TableCell>
                <TableCell align="right">Below 33%</TableCell>
                <TableCell align="right">75%+</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.classes.map((c) => (
                <TableRow key={c.cls} hover>
                  <TableCell><b>{c.label}</b></TableCell>
                  <TableCell align="right">{fmt(c.withMarks)}</TableCell>
                  <TableCell><AvgCell value={c.avg} /></TableCell>
                  <TableCell align="right">{num(c.district)}</TableCell>
                  <TableCell align="right"><Delta value={diff(c.avg, c.district)} /></TableCell>
                  <TableCell align="right">{num(c.state)}</TableCell>
                  <TableCell align="right" style={{ color: c.below33Pct >= 3 ? FAIL : undefined }}>{c.below33Pct}%</TableCell>
                  <TableCell align="right">{c.above75Pct}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <h4 className="smr-subhead">Average marks by class</h4>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={classChart} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="name" {...axisProps} />
            <YAxis {...axisProps} domain={[0, 100]} />
            <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(79,70,229,0.06)' }} />
            {['Block', 'District', 'State'].map((k) => <Bar key={k} dataKey={k} fill={AREA[k]} radius={[5, 5, 0, 0]} maxBarSize={24} />)}
          </BarChart>
        </ResponsiveContainer>
        <div className="sdx-legend">{['Block', 'District', 'State'].map((k) => <span key={k}><i style={{ background: AREA[k] }} />{k}</span>)}</div>
        <Help>"Class (now)" वह कक्षा है जिसमें बच्चा आज पढ़ रहा है; अंक उसकी पिछली कक्षा की {data.exam} की परीक्षा के हैं।</Help>
      </SectionCard>

      <div className="smr-two">
        {[['Boys and girls', data.byGender, 'लड़के और लड़कियाँ', '#db2777'], ['Social category', data.byCategory, 'सामाजिक वर्ग', '#ea580c']].map(([t, rows, hi, color]) => (
          <SectionCard key={t} icon={<Users size={18} />} title={t} subtitle={hi} color={color}>
            <TableContainer className="smr-table">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Group</TableCell>
                    <TableCell align="right">With marks</TableCell>
                    <TableCell align="right">Average</TableCell>
                    <TableCell align="right">District</TableCell>
                    <TableCell align="right">75%+</TableCell>
                    <TableCell align="right">Below 33%</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.key} hover>
                      <TableCell><b>{r.label}</b>{GENDER_HI[r.label] && <div className="si-sub" lang="hi">{GENDER_HI[r.label]}</div>}</TableCell>
                      <TableCell align="right">{fmt(r.withMarks)}</TableCell>
                      <TableCell align="right"><b>{r.avg}%</b><div className="si-sub"><Delta value={diff(r.avg, o.avg)} /></div></TableCell>
                      <TableCell align="right">{num(r.district)}</TableCell>
                      <TableCell align="right">{r.above75Pct}%</TableCell>
                      <TableCell align="right" style={{ color: r.below33Pct >= 3 ? FAIL : undefined }}>{r.below33Pct}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </SectionCard>
        ))}
      </div>

      <div id="bmr-schools" className="smr-anchor">
        <Schools data={data} list={list} setList={setList} cluster={cluster} setCluster={setCluster} />
      </div>

      <p className="si-foot">
        <Database size={13} />
        Source: UDISE+ student register {data.year} via the Student Insights snapshot, previous-year marks (examMarksPY). {fmt(o.active)} students studying:
        {' '}{fmt(o.withMarks)} with marks, {fmt(o.newAdmission)} new admissions (999), {fmt(o.notEntered)} with marks not entered (0), {fmt(o.blank)} blank.
        {' '}Aggregates only: no student names or individual records are shown at block level.
      </p>
    </>
  );
}

export default function BlockMarksReport({ blockCd }) {
  const [year, setYear] = useState('2026-27');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await blockApi.getUdiseMarks({ year, block_cd: blockCd || undefined });
      setData(res.data);
    } catch (err) {
      setData(null);
      setError(err.response?.data?.error || 'Could not load the marks report.');
    } finally {
      setLoading(false);
    }
  }, [year, blockCd]);

  useEffect(() => { load(); }, [load]);

  const examOf = { '2026-27': '2025-26', '2025-26': '2024-25' };

  return (
    <div className="smr bmr">
      <PageHead
        icon={<School />}
        title="UDISE+ Marks Report"
        subtitle={data ? `${data.block.name} block, ${data.block.district} district` : 'Overall marks of every school in the block'}
        color={MAIN}
        color2="#0ea5e9"
        chips={(
          <>
            <Pill color="#0d7f74">Real UDISE+ data</Pill>
            <Pill color="#0284c7">{examOf[year]} exam</Pill>
            {data && <Pill color="#7c3aed">{fmt(data.schoolSummary.total)} schools · {fmt(data.clusters.length)} clusters</Pill>}
            <Pill color="#475569">No student names</Pill>
          </>
        )}
        actions={(
          <div className="sdx-seg" role="tablist" aria-label="Exam year">
            {Object.entries(examOf).map(([reg, exam]) => (
              <button key={reg} type="button" role="tab" aria-selected={year === reg} className={year === reg ? 'on' : ''} style={{ '--c': MAIN }}
                onClick={() => setYear(reg)} disabled={loading}>
                {exam} exam
              </button>
            ))}
          </div>
        )}
      />

      {loading && <div className="smr-state"><span className="smr-spin" /> Loading the block's UDISE+ marks…</div>}
      {!loading && error && <div className="smr-state err"><AlertTriangle size={18} /> {error} <button type="button" className="si-link" onClick={load}>Try again</button></div>}
      {!loading && !error && data && !data.overall.withMarks && (
        <div className="smr-state">No marks are recorded for this block's students in the {data.exam} exam.</div>
      )}
      {!loading && !error && data?.overall.withMarks > 0 && <Report data={data} />}
    </div>
  );
}
