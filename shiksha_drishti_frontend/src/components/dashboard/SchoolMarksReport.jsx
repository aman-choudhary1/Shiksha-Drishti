// School Marks Report: the school's real previous-year marks (examMarksPY)
// from the UDISE+ student register, for the principal. Students are split
// into three groups: the top 5%, those below the school average, and those in
// between; then compared with the block, district and state, class by class,
// against the same students' marks a year earlier, and by gender, category
// and attendance. Data: GET /principal/udise-marks (schoolMarks.service.js).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import {
  Award, Users, AlertTriangle, TrendingUp, TrendingDown, BarChart3, Database, Info, Layers,
  School, Search, Download, CalendarCheck, Scale, Target, ArrowUpRight, Minus, ArrowDownRight,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer, Cell, LabelList,
} from 'recharts';
import { principalApi } from '../../services/api';
import { SectionCard, Pill, ChartTooltip, ChartEmpty, axisProps, gridProps } from './stateKit';
import './StudentInsights.css';
import './SchoolMarksReport.css';

const TOP = '#0d7f74';
const MID = '#5fb3a7';
const LOW = '#f97316';
const FAIL = '#d9485f';
// name: short Hindi label shown everywhere; en: English (CSV, tooltips).
const GROUP = {
  top: { name: 'टॉप 5%', en: 'Top 5%', hi: 'सबसे ऊपर के 5% बच्चे', color: TOP },
  middle: { name: 'बीच वाले', en: 'Between average and top 5%', hi: 'औसत और टॉप 5% के बीच', color: MID },
  below: { name: 'औसत से नीचे', en: 'Below average', hi: 'इन्हें मदद चाहिए', color: LOW },
};
const BAND_COLORS = { 1: '#d9485f', 2: '#e2733a', 3: '#d49a2a', 4: '#3c9f78', 5: '#0d7f74', 6: '#0b5c55' };
const AREA = { School: '#0d7f74', Block: '#a7c4bf', District: '#7fa8c9', State: '#c9b27f' };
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
          <span key={k} style={{ width: `${w}%`, background: GROUP[k].color }} title={`${GROUP[k].name}: ${groups[k].count} (${groups[k].pct}%)`}>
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
    GROUP[s.group]?.en, GROUP[s.classGroup]?.en,
  ].map(esc).join(','));
  return [head.map(esc).join(','), ...lines].join('\n');
}

const LISTS = [
  ['below', 'औसत से नीचे', LOW],
  ['fail', '33% से कम', FAIL],
  ['fall', '10+ अंक गिरे', '#be123c'],
  ['middle', 'बीच वाले', MID],
  ['top', 'टॉप 5%', TOP],
  ['all', 'सभी बच्चे', '#475569'],
];

function StudentLists({ data, list, setList, cls, setCls }) {
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(50);
  useEffect(() => { setLimit(50); }, [list, cls]);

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
      title="बच्चों की सूची"
      subtitle="Student lists by group. Pick a list, filter by class, and download it as a spreadsheet."
      color={TOP}
      action={<button type="button" className="smr-btn" onClick={download} disabled={!rows.length}><Download size={15} /> Download (Excel)</button>}
    >
      <div className="smr-listbar">
        <div className="sdx-seg" role="tablist" lang="hi">
          {LISTS.filter(([k]) => k !== 'fall' || data.growth).map(([k, l, c]) => (
            <button key={k} type="button" role="tab" aria-selected={list === k} className={list === k ? 'on' : ''} style={{ '--c': c }}
              onClick={() => setList(k)}>
              {l} <span className="smr-count">{fmt(count(k))}</span>
            </button>
          ))}
        </div>
        <div className="smr-filters">
          <select className="smr-select" value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Class">
            <option value="ALL">सभी कक्षाएँ</option>
            {data.byClass.map((c) => <option key={c.cls} value={c.cls}>{c.label}</option>)}
          </select>
          <label className="smr-search">
            <Search size={15} aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="नाम से खोजें" aria-label="Search a student by name" />
          </label>
        </div>
      </div>

      {rows.length === 0 ? <ChartEmpty height={120}>इस सूची में कोई बच्चा नहीं है।</ChartEmpty> : (
        <TableContainer className="smr-table">
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>#</TableCell>
                <TableCell>नाम</TableCell>
                <TableCell>कक्षा</TableCell>
                <TableCell align="right">अंक</TableCell>
                {data.growth && <TableCell align="right">पिछले साल</TableCell>}
                {data.growth && <TableCell align="right">बदलाव</TableCell>}
                <TableCell>स्कूल में समूह</TableCell>
                <TableCell>कक्षा में समूह</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.slice(0, limit).map((s, i) => (
                <TableRow key={`${s.name}-${s.cls}-${i}`} hover>
                  <TableCell className="smr-muted">{i + 1}</TableCell>
                  <TableCell className="smr-name">{title(s.name)}</TableCell>
                  <TableCell>{classLabel(s.cls)}{s.sec ? `-${s.sec}` : ''}</TableCell>
                  <TableCell align="right"><b style={{ color: s.marks < 33 ? FAIL : '#0f172a' }}>{s.marks}%</b></TableCell>
                  {data.growth && <TableCell align="right" className="smr-muted">{s.prev == null ? 'नया' : `${s.prev}%`}</TableCell>}
                  {data.growth && <TableCell align="right">{s.prev == null ? '—' : <Delta value={Math.round((s.marks - s.prev) * 10) / 10} />}</TableCell>}
                  <TableCell><span className="smr-tag" style={{ '--c': GROUP[s.group].color }} lang="hi">{GROUP[s.group].name}</span></TableCell>
                  <TableCell><span className="smr-tag" style={{ '--c': GROUP[s.classGroup].color }} lang="hi">{GROUP[s.classGroup].name}</span></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {rows.length > limit && (
        <button type="button" className="si-link smr-more" onClick={() => setLimit((l) => l + 100)}>
          और दिखाएँ ({fmt(rows.length - limit)} बाकी)
        </button>
      )}
    </SectionCard>
  );
}

/* One sentence that answers "how is my school doing?", coloured like a
   traffic light, with buttons that open the lists a principal acts on. */
function Verdict({ data, onOpen }) {
  const o = data.overall;
  const g = o.groups;
  const bm = data.benchmark;
  const ref = bm.block != null ? ['ब्लॉक', bm.block] : bm.district != null ? ['ज़िले', bm.district] : bm.state != null ? ['राज्य', bm.state] : null;
  const gap = ref ? diff(o.avg, ref[1]) : null;
  const failPct = o.n ? (o.below33 / o.n) * 100 : 0;
  const tone = (gap != null && gap < -2) || failPct >= 10 ? 'bad' : (gap == null || gap > 2) && failPct < 5 ? 'good' : 'warn';
  const head = { good: 'स्कूल अच्छा कर रहा है', warn: 'स्कूल ठीक है, पर सुधार की जगह है', bad: 'स्कूल को ध्यान देने की ज़रूरत है' }[tone];
  const Icon = tone === 'good' ? Award : AlertTriangle;
  return (
    <section className={`smr-verdict ${tone}`} lang="hi" aria-label="एक नज़र में">
      <span className="smr-verdict-icon" aria-hidden="true"><Icon size={22} /></span>
      <div className="smr-verdict-text">
        <h3>{head}</h3>
        <p>
          स्कूल का औसत <b>{o.avg}%</b>
          {gap != null && <>, जो {ref[0]} ({ref[1]}%) से <b>{Math.abs(gap) < 0.05 ? 'बराबर' : `${Math.abs(gap)} अंक ${gap < 0 ? 'कम' : 'ज़्यादा'}`}</b> है</>}।
          {' '}<b>{fmt(g.below.count)} बच्चों ({g.below.pct}%)</b> को अतिरिक्त मदद चाहिए
          {o.below33 > 0 ? <>, इनमें <b>{fmt(o.below33)} बच्चे 33% से भी कम</b> पर हैं।</> : '।'}
        </p>
      </div>
      <div className="smr-verdict-actions">
        {o.below33 > 0 && <button type="button" className="smr-act" style={{ '--c': FAIL }} onClick={() => onOpen('fail')}>33% से कम वाले ({fmt(o.below33)})</button>}
        <button type="button" className="smr-act" style={{ '--c': LOW }} onClick={() => onOpen('below')}>मदद वाले बच्चे ({fmt(g.below.count)})</button>
        <button type="button" className="smr-act" style={{ '--c': TOP }} onClick={() => onOpen('top')}>टॉप 5% ({fmt(g.top.count)})</button>
      </div>
    </section>
  );
}

const SECTIONS = [
  ['smr-groups', 'तीन समूह'],
  ['smr-compare', 'ब्लॉक/ज़िले से तुलना'],
  ['smr-classes', 'कक्षावार'],
  ['smr-growth', 'पिछले साल से'],
  ['smr-gender', 'लड़के-लड़कियाँ, वर्ग'],
  ['smr-lists', 'बच्चों की सूची'],
];

function goTo(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

function SectionNav({ hasGrowth }) {
  return (
    <nav className="smr-nav" aria-label="रिपोर्ट के हिस्से" lang="hi">
      <span>सीधे जाएँ:</span>
      {SECTIONS.filter(([id]) => id !== 'smr-growth' || hasGrowth).map(([id, l]) => (
        <button key={id} type="button" onClick={() => goTo(id)}>{l}</button>
      ))}
    </nav>
  );
}

/* The headline numbers in one calm panel: the school average against its
   block / district / state, the three groups, and the counts to act on. */
function Summary({ data, onOpen }) {
  const o = data.overall;
  const g = o.groups;
  const bm = data.benchmark;
  const gr = data.growth;
  const share = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
  const compare = [['ब्लॉक', bm.block], ['ज़िला', bm.district], ['राज्य', bm.state]].filter(([, v]) => v != null);
  const side = [
    { label: '33% से कम अंक', hi: 'फेल होने की कगार पर', value: fmt(o.below33), sub: `${share(o.below33, o.n)}%`, color: o.below33 ? FAIL : '#64748b', icon: <AlertTriangle size={16} />, list: o.below33 ? 'fail' : null },
    ...(gr && gr.matched ? [
      { label: 'अंक बढ़े', hi: 'पिछले साल से 3+ अंक ज़्यादा', value: fmt(gr.improved), sub: `${share(gr.improved, gr.matched)}%`, color: '#059669', icon: <TrendingUp size={16} /> },
      { label: 'अंक घटे', hi: 'पिछले साल से 3+ अंक कम', value: fmt(gr.declined), sub: `${share(gr.declined, gr.matched)}%`, color: '#ea580c', icon: <TrendingDown size={16} />, list: gr.bigFall ? 'fall' : null },
    ] : [
      { label: 'सबसे ज़्यादा अंक', hi: 'स्कूल में सबसे ऊँचा', value: `${o.max}%`, sub: '', color: '#059669', icon: <Award size={16} /> },
      { label: 'बीच का बच्चा', hi: 'आधे बच्चे इससे ऊपर (median)', value: `${o.median}%`, sub: '', color: '#0d9488', icon: <Scale size={16} /> },
    ]),
    { label: 'अंक दर्ज', hi: 'UDISE+ में जिनके अंक हैं', value: fmt(data.coverage.recorded), sub: `${fmt(data.coverage.total)} में से`, color: '#0284c7', icon: <Database size={16} /> },
  ];
  const groupSub = { top: `${o.cutoff}% या ज़्यादा`, middle: `${o.avg}% से ${o.cutoff}%`, below: `${o.avg}% से कम` };

  return (
    <section className="smr-summary" aria-label="सारांश" lang="hi">
      <div className="smr-sum-avg">
        <span className="smr-sum-label">स्कूल का औसत</span>
        <div className="smr-sum-big">{o.avg}<small>%</small></div>
        <span className="smr-sum-caption">{fmt(o.n)} बच्चों का औसत, {data.exam} परीक्षा</span>
        <ul className="smr-sum-compare">
          {compare.map(([k, v]) => (
            <li key={k}>
              <span>{k}</span>
              <b>{v}%</b>
              <Delta value={diff(o.avg, v)} />
            </li>
          ))}
        </ul>
      </div>

      <div className="smr-sum-groups">
        <span className="smr-sum-label">बच्चे तीन समूहों में</span>
        <GroupBar groups={g} height={10} labels={false} />
        <div className="smr-sum-tiles">
          {['top', 'middle', 'below'].map((k) => (
            <button key={k} type="button" className="smr-sum-tile" style={{ '--c': GROUP[k].color }} onClick={() => onOpen(k)}
              aria-label={`${GROUP[k].name}: ${g[k].count} बच्चे, सूची देखें`}>
              <span className="smr-sum-tile-name"><i aria-hidden="true" />{GROUP[k].name}</span>
              <b>{fmt(g[k].count)} <small>बच्चे</small></b>
              <span className="smr-sum-tile-sub">{groupSub[k]} · {g[k].pct}%</span>
              <span className="smr-sum-tile-link">सूची देखें</span>
            </button>
          ))}
        </div>
      </div>

      <ul className="smr-sum-side">
        {side.map((r) => {
          const body = (
            <>
              <span className="smr-sum-side-icon" aria-hidden="true">{r.icon}</span>
              <span className="smr-sum-side-text">{r.label}<small>{r.hi}</small></span>
              <span className="smr-sum-side-value"><b>{r.value}</b>{r.sub && <small>{r.sub}</small>}</span>
            </>
          );
          return (
            <li key={r.label} style={{ '--c': r.color }}>
              {r.list ? <button type="button" className="smr-sum-side-row" onClick={() => onOpen(r.list)}>{body}</button> : <div className="smr-sum-side-row">{body}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Report({ data }) {
  const [showAbout, setShowAbout] = useState(false);
  const [allFindings, setAllFindings] = useState(false);
  const [list, setList] = useState('below');
  const [listCls, setListCls] = useState('ALL');
  const openList = (k, c = 'ALL') => {
    setList(k);
    setListCls(c);
    requestAnimationFrame(() => goTo('smr-lists'));
  };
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
  const advice = {
    top: 'आगे बढ़ाएँ: ओलंपियाड, छात्रवृत्ति परीक्षाएँ, और कमज़ोर साथियों को पढ़ाने (peer tutor) की ज़िम्मेदारी दें।',
    middle: 'अच्छा कर रहे हैं। थोड़े अतिरिक्त अभ्यास से इनमें से कई टॉप समूह में आ सकते हैं।',
    below: 'सबसे ज़्यादा मदद चाहिए: छोटे समूह में दोबारा पढ़ाएँ और हर महीने प्रगति देखें।',
  };
  const benchMax = Math.max(1, ...benchRows.map(([, , v]) => v));

  return (
    <>
      <Verdict data={data} onOpen={openList} />
      <Summary data={data} onOpen={openList} />
      <SectionNav hasGrowth={Boolean(gr && gr.matched > 0)} />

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
              action={gr.bigFall > 0 ? `जिन ${fmt(gr.bigFall)} बच्चों के 10 या ज़्यादा अंक गिरे, उनकी सूची '10+ अंक गिरे' में है। उनसे और उनके अभिभावकों से कारण पूछें।` : undefined}>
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
            <Finding tone="bad" icon={<AlertTriangle size={18} />} action="इन बच्चों के लिए तुरंत उपचारात्मक (remedial) कक्षाएँ शुरू करें और अभिभावकों से बात करें। सूची नीचे '33% से कम' में है।">
              <b>{fmt(o.below33)} बच्चों</b> के 33% से कम अंक आए।
            </Finding>
          ) : (
            <Finding tone="good" icon={<Award size={18} />}>कोई भी बच्चा <b>33% से नीचे नहीं</b> है।</Finding>
          )}
        </ul>
        <button type="button" className="si-link si-findings-more" onClick={() => setAllFindings((v) => !v)} aria-expanded={allFindings}>
          {allFindings ? 'कम दिखाएँ' : 'सभी बातें देखें'}
        </button>
      </section>

      <div id="smr-groups" className="smr-anchor">
      <SectionCard icon={<Target size={18} />} title="तीन समूह: हर समूह के लिए क्या करें" color={TOP}
        subtitle={`Top 5% (${o.cutoff}% or more), between average and top, and below the school average of ${o.avg}%`}>
        <div className="smr-groups">
          {['top', 'middle', 'below'].map((k) => (
            <div key={k} className="smr-group" style={{ '--c': GROUP[k].color }} lang="hi">
              <div className="smr-group-head">
                <span>{GROUP[k].name}</span>
                <small>{GROUP[k].hi}</small>
              </div>
              <div className="smr-group-value">{fmt(g[k].count)} <small>बच्चे ({g[k].pct}%)</small></div>
              <dl>
                <div><dt>औसत</dt><dd>{num(g[k].avg)}</dd></div>
                <div><dt>अंक</dt><dd>{g[k].count ? `${g[k].min}–${g[k].max}%` : '—'}</dd></div>
              </dl>
              <p><b>क्या करें:</b> {advice[k]}</p>
              <button type="button" className="smr-act" style={{ '--c': GROUP[k].color }} onClick={() => openList(k)} disabled={!g[k].count}>
                सूची देखें ({fmt(g[k].count)})
              </button>
            </div>
          ))}
        </div>

        <h4 className="smr-subhead" lang="hi">अंक किस सीमा में आए <small>How the marks are spread</small></h4>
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
      </div>

      <div className="smr-two smr-anchor" id="smr-compare">
        <SectionCard icon={<Scale size={18} />} title="ब्लॉक, ज़िले और राज्य से तुलना" color={TOP}
          subtitle={`School vs block, district and state: average marks, ${data.exam} exam`}>
          <div className="smr-bench">
            {benchRows.map(([k, hi, v]) => (
              <div key={k} className="smr-bench-row">
                <span className="smr-bench-label" lang="hi">{hi}</span>
                <span className="smr-bench-track">
                  <span style={{ width: `${(v / benchMax) * 100}%`, background: AREA[k] }} />
                </span>
                <b>{v}%</b>
              </div>
            ))}
          </div>
          <Help>आपका स्कूल (गहरा हरा) बाकी पट्टियों से छोटा है तो स्कूल का औसत उस क्षेत्र से कम है।</Help>
        </SectionCard>

        <SectionCard icon={<CalendarCheck size={18} />} title="उपस्थिति और अंक" color={TOP}
          subtitle="Average marks by days attended last year">
          {attKnown.length ? (
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={data.attendance} margin={{ top: 22, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} />
                <YAxis {...axisProps} domain={[0, 100]} />
                <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(13,127,116,0.06)' }} />
                <Bar dataKey="avg" name="Average marks" fill="#0d7f74" radius={[6, 6, 0, 0]} maxBarSize={56}>
                  <LabelList dataKey="avg" position="top" formatter={(v) => (v == null ? '' : `${v}%`)} style={{ fontSize: 11, fontWeight: 800, fill: '#334155' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <ChartEmpty height={210}>इन बच्चों की उपस्थिति दर्ज नहीं है।</ChartEmpty>}
          <Help>पिछले साल कितने दिन स्कूल आए और कितने अंक आए। आमतौर पर ज़्यादा उपस्थिति वाले बच्चों के अंक भी ज़्यादा होते हैं।</Help>
        </SectionCard>
      </div>

      <div id="smr-classes" className="smr-anchor">
      <SectionCard icon={<Layers size={18} />} title="कक्षावार: कौन सी कक्षा पीछे है" color={TOP}
        subtitle="Class-wise benchmark: each class against the same class in the block, split into its own three groups">
        <div className="smr-legend" lang="hi">
          <span><i className="bar" /> स्कूल का औसत</span>
          <span><i className="tick" /> ब्लॉक का औसत</span>
          {['top', 'middle', 'below'].map((k) => <span key={k}><i style={{ background: GROUP[k].color }} /> {GROUP[k].name}</span>)}
        </div>
        <TableContainer className="smr-table smr-classtable">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>कक्षा</TableCell>
                <TableCell align="right">बच्चे</TableCell>
                <TableCell sx={{ minWidth: 170 }}>औसत अंक</TableCell>
                <TableCell align="right">ब्लॉक से</TableCell>
                <TableCell sx={{ minWidth: 150 }}>टॉप · बीच · नीचे</TableCell>
                <TableCell align="right">33% से कम</TableCell>
                {gr && <TableCell align="right">पिछले साल से</TableCell>}
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {classRows.map((c) => {
                const behind = c.area?.block != null && c.avg < c.area.block - 2;
                return (
                  <TableRow key={c.cls} hover className={behind ? 'smr-behind' : undefined}>
                    <TableCell><b>{c.label}</b></TableCell>
                    <TableCell align="right">{fmt(c.count)}</TableCell>
                    <TableCell>
                      <div className="smr-avgcell" title={`School ${c.avg}%, block ${num(c.area?.block)}, state ${num(c.area?.state)}`}>
                        <b>{c.avg}%</b>
                        <span className="smr-avgbar">
                          <i style={{ width: `${Math.min(100, c.avg)}%` }} />
                          {c.area?.block != null && <em style={{ left: `${Math.min(100, c.area.block)}%` }} />}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell align="right"><Delta value={diff(c.avg, c.area?.block)} /></TableCell>
                    <TableCell>
                      <GroupBar groups={c.groups} height={10} labels={false} />
                      <span className="smr-split-n">
                        <b style={{ color: TOP }}>{fmt(c.groups.top.count)}</b> · <b style={{ color: '#3d8f84' }}>{fmt(c.groups.middle.count)}</b> · <b style={{ color: '#c2570c' }}>{fmt(c.groups.below.count)}</b>
                      </span>
                    </TableCell>
                    <TableCell align="right" style={{ color: c.below33 ? FAIL : '#94a3b8', fontWeight: c.below33 ? 800 : 400 }}>{fmt(c.below33)}</TableCell>
                    {gr && <TableCell align="right">{c.growthN ? <Delta value={c.growth} /> : '—'}</TableCell>}
                    <TableCell align="right">
                      <button type="button" className="si-link smr-rowlink" onClick={() => openList('below', c.cls)} lang="hi">कमज़ोर बच्चे</button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
        <Help>
          कक्षा वह है जिसमें बच्चा आज पढ़ रहा है; अंक उसकी पिछली कक्षा की {data.exam} की परीक्षा के हैं।
          हल्की लाल पंक्ति = ब्लॉक से 2 से ज़्यादा अंक पीछे। "कमज़ोर बच्चे" दबाकर उस कक्षा के औसत से नीचे वाले बच्चों की सूची देखें।
        </Help>

        <h4 className="smr-subhead" lang="hi">कक्षावार औसत: स्कूल, ब्लॉक और राज्य <small>Average marks by class</small></h4>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={classChart} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="name" {...axisProps} />
            <YAxis {...axisProps} domain={[0, 100]} />
            <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(13,127,116,0.06)' }} />
            {['School', 'Block', 'State'].map((k) => <Bar key={k} dataKey={k} fill={AREA[k]} radius={[5, 5, 0, 0]} maxBarSize={26} />)}
          </BarChart>
        </ResponsiveContainer>
        <div className="sdx-legend" lang="hi">{[['School', 'स्कूल'], ['Block', 'ब्लॉक'], ['State', 'राज्य']].map(([k, l]) => <span key={k}><i style={{ background: AREA[k] }} />{l}</span>)}</div>
      </SectionCard>
      </div>

      {gr && gr.matched > 0 && (
        <div id="smr-growth" className="smr-anchor">
        <SectionCard icon={<TrendingUp size={18} />} title="क्या वही बच्चे पिछले साल से आगे बढ़े?" color={TOP}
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
                ['up', 'अंक बढ़े', '3 या ज़्यादा अंक', gr.improved, <ArrowUpRight key="u" size={15} />],
                ['same', 'लगभग वही', '3 अंक से कम बदलाव', gr.same, <Minus key="s" size={15} />],
                ['down', 'अंक घटे', '3 या ज़्यादा अंक', gr.declined, <ArrowDownRight key="d" size={15} />],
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
            <Pill color="#059669">{fmt(gr.bigGain)} के 10+ अंक बढ़े</Pill>
            <Pill color="#be123c">{fmt(gr.bigFall)} के 10+ अंक गिरे</Pill>
            {gr.stuckBelow33 > 0 && <Pill color={FAIL}>{fmt(gr.stuckBelow33)} दोनों साल 33% से कम</Pill>}
            {gr.newAdmissionsWithoutPrev > 0 && <Pill color="#64748b">{fmt(gr.newAdmissionsWithoutPrev)} के पिछले साल के अंक नहीं मिले</Pill>}
            {gr.bigFall > 0 && <button type="button" className="smr-act" style={{ '--c': '#be123c' }} onClick={() => openList('fall')} lang="hi">गिरावट वाले बच्चों की सूची</button>}
          </div>
          <Help>हर बच्चे के इस साल के अंकों की तुलना उसी बच्चे के पिछले साल के अंकों से की गई है (PEN से मिलाकर), चाहे वह पिछले साल किसी और स्कूल में रहा हो।</Help>
        </SectionCard>
        </div>
      )}

      <div className="smr-two smr-anchor" id="smr-gender">
        {[['Boys and girls', data.byGender, 'लड़के और लड़कियाँ'], ['Social category', data.byCategory, 'सामाजिक वर्ग']].map(([t, rows, hi]) => (
          <SectionCard key={t} icon={<Users size={18} />} title={hi} subtitle={t} color={TOP}>
            <TableContainer className="smr-table">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>समूह</TableCell>
                    <TableCell align="right">बच्चे</TableCell>
                    <TableCell align="right">औसत</TableCell>
                    <TableCell align="right">75%+ वाले</TableCell>
                    <TableCell align="right">33% से कम</TableCell>
                    <TableCell align="right">टॉप 5% में</TableCell>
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

      <div id="smr-lists" className="smr-anchor">
        <StudentLists data={data} list={list} setList={setList} cls={listCls} setCls={setListCls} />
      </div>

      <p className="si-foot">
        <Database size={13} />
        Source: UDISE+ student register {data.year} (live), previous-year marks (examMarksPY). {fmt(data.coverage.total)} active students:
        {' '}{fmt(data.coverage.recorded)} with marks, {fmt(data.coverage.newAdmission)} new admissions (999),
        {' '}{fmt(data.coverage.notEntered)} with marks not entered (0), {fmt(data.coverage.missing)} blank.
        {data.repeaters.count > 0 && ` ${fmt(data.repeaters.count)} students are repeating their class (average ${data.repeaters.avg}%, others ${data.repeaters.othersAvg}%).`}
        {' '}Block, district and state averages come from the Student Insights snapshot.
      </p>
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
      <div className="smr-head">
        <div>
          <h2><School size={20} aria-hidden="true" /> Marks Report <Pill color={TOP}>Real UDISE+ data</Pill></h2>
          <p>
            {data ? `${title(data.school.name)}, ${title(data.school.block)}, ${title(data.school.district)}. ` : ''}
            Overall marks of every student in the school, from the {examOf[year]} exam.
          </p>
        </div>
        <div className="sdx-seg" role="tablist" aria-label="Exam year">
          {Object.entries(examOf).map(([reg, exam]) => (
            <button key={reg} type="button" role="tab" aria-selected={year === reg} className={year === reg ? 'on' : ''} style={{ '--c': TOP }}
              onClick={() => setYear(reg)} disabled={loading}>
              {exam} exam
            </button>
          ))}
        </div>
      </div>

      {loading && <div className="smr-state"><span className="smr-spin" /> Reading the UDISE+ register…</div>}
      {!loading && error && <div className="smr-state err"><AlertTriangle size={18} /> {error} <button type="button" className="si-link" onClick={load}>Try again</button></div>}
      {!loading && !error && data && !data.overall && (
        <div className="smr-state">
          {data.coverage.total === 0
            ? `UDISE ${data.school.udise} has no students in the UDISE+ register for ${data.year}.`
            : `No marks are recorded for this school's ${fmt(data.coverage.total)} students in the ${data.exam} exam.`}
        </div>
      )}
      {!loading && !error && data?.overall && <Report data={data} />}
    </div>
  );
}
