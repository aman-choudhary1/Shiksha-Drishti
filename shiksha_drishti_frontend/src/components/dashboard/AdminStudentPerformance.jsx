import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Box, Card, CardContent, Typography, Chip, Button, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, LinearProgress,
  CircularProgress, Alert, TextField, InputAdornment, MenuItem, Select,
  IconButton, alpha, Stack
} from "@mui/material";
import {
  People, TrendingUp, Warning, CheckCircle, Search, Refresh,
  EmojiEvents, Insights, CompareArrows, WorkspacePremium, MenuBook,
  School, MapOutlined, Close, Speed, Groups, Female, Male,
  BarChart as BarChartIcon, FilterAlt, Star, ArrowForward
} from "@mui/icons-material";
import {
  ResponsiveContainer, PieChart, Pie, Cell, BarChart as RechartsBarChart,
  Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend,
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, ReferenceLine
} from "recharts";
import { motion, AnimatePresence } from "framer-motion";
import { stateApi, masterApi } from "../../services/api";
import { KpiGrid, KpiCard, PageHead, Pill, ChartTooltip } from "./stateKit";

const GRADE_COLORS = { "A+": "#10b981", "A": "#4f46e5", "B": "#0ea5e9", "C": "#f59e0b", "Remedial": "#ef4444" };
const fadeUp = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3, ease: "easeOut" } };
const stagger = (i) => ({ ...fadeUp, transition: { duration: 0.3, delay: i * 0.04, ease: "easeOut" } });

function CustomTooltip(props) {
  return <ChartTooltip {...props} unit="" />;
}

function SectionHeader({ icon, title, subtitle, action, color = "#4f46e5" }) {
  return (
    <div className="sdx-section-head" style={{ padding: 0, marginBottom: 14, "--c": color }}>
      <div className="sdx-section-title">
        <span className="sdx-section-icon" aria-hidden="true">{icon}</span>
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {action && <div className="sdx-section-action">{action}</div>}
    </div>
  );
}

function LightCard({ children, delay = 0 }) {
  return (
    <motion.div {...stagger(delay)} style={{ height: "100%", width: "100%", minWidth: 0 }}>
      <section className="sdx-section" style={{ height: "100%" }}>
        <div className="sdx-section-body" style={{ paddingTop: 18 }}>{children}</div>
      </section>
    </motion.div>
  );
}

function GradeChip({ grade }) {
  const c = GRADE_COLORS[grade] || "#64748b";
  return <Chip label={grade} size="small" sx={{ background: alpha(c, 0.1), color: c, fontWeight: 800, height: 20, fontSize: "0.7rem", border: `1px solid ${alpha(c, 0.25)}` }} />;
}

function InterventionChip({ level }) {
  const map = { CRITICAL: { bg: "#fef2f2", color: "#dc2626" }, HIGH: { bg: "#fff7ed", color: "#ea580c" }, MODERATE: { bg: "#fffbeb", color: "#d97706" } };
  const c = map[level] || map.MODERATE;
  return <Chip label={level} size="small" sx={{ background: c.bg, color: c.color, fontWeight: 800, height: 20, fontSize: "0.68rem" }} />;
}

const EMPTY_OBJ = {};

export default function AdminStudentPerformance({ filterParams = EMPTY_OBJ }) {
  const [activeTab, setActiveTab] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [bandFilter, setBandFilter] = useState("ALL");
  const [classFilter, setClassFilter] = useState("ALL");
  const [districtFilter, setDistrictFilter] = useState("ALL");
  const [studentSearch, setStudentSearch] = useState("");
  const [blockSearch, setBlockSearch] = useState("");
  const [masterDistricts, setMasterDistricts] = useState([]);

  useEffect(() => {
    masterApi.getDistricts()
      .then(res => setMasterDistricts(res.data || []))
      .catch(err => console.error('Failed to load master districts:', err));
  }, []);

  const filterParamsKey = useMemo(() => JSON.stringify(filterParams || {}), [filterParams]);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const baseParams = JSON.parse(filterParamsKey);
      const params = { ...baseParams };
      if (bandFilter !== "ALL") params.band = bandFilter;
      if (classFilter !== "ALL") params.class_name = classFilter;
      if (districtFilter !== "ALL") params.district = districtFilter;
      if (studentSearch.trim()) params.search = studentSearch.trim();
      const res = await stateApi.getStudents(params);
      setData(res.data);
    } catch (err) {
      setError(err?.response?.data?.error || "Failed to load student performance data.");
    } finally { setLoading(false); setRefreshing(false); }
  }, [filterParamsKey, bandFilter, classFilter, districtFilter, studentSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadData();
    }, 250);
    return () => clearTimeout(t);
  }, [loadData]);

  const kpis = data?.kpis || {};
  const gradeDist = data?.grade_distribution || {};
  const classPerf = data?.class_performance || [];
  const subjectPerf = data?.subject_performance || [];
  const districtBreakdown = data?.district_breakdown || [];
  const blockBreakdown = data?.block_breakdown || [];
  const topStudents = data?.top_students || [];
  const remedialStudents = data?.remedial_students || [];
  const benchmarkMatrix = data?.benchmark_matrix || [];
  const genderAnalysis = data?.gender_analysis || {};
  const students = data?.students || [];

  const pieData = useMemo(() => [
    { name: "A+ (>=90%)", value: gradeDist.a_plus || 0, color: "#10b981" },
    { name: "A (75-89%)", value: gradeDist.a || 0, color: "#4f46e5" },
    { name: "B (60-74%)", value: gradeDist.b || 0, color: "#0ea5e9" },
    { name: "C (40-59%)", value: gradeDist.c || 0, color: "#f59e0b" },
    { name: "Remedial <40%", value: gradeDist.remedial || 0, color: "#ef4444" },
  ], [gradeDist]);

  const classBarData = useMemo(() => classPerf.map(c => ({
    name: (c.class_name || "").replace("Class ", "Cl."),
    "Avg Score %": c.avg_score_pct,
    "Pass Rate %": c.pass_rate_pct,
    "High Achievers %": c.high_achiever_pct,
    "Remedial %": c.remedial_rate_pct
  })), [classPerf]);

  const distBarData = useMemo(() => districtBreakdown.slice(0, 15).map(d => ({
    name: (d.district_name || "").substring(0, 10),
    "Avg Score": d.avg_score_pct,
    "Pass Rate": d.pass_rate_pct
  })), [districtBreakdown]);

  const subjectRadarData = useMemo(() => subjectPerf.slice(0, 7).map(s => ({
    subject: (s.subject_name || "").substring(0, 12),
    score: s.avg_score_pct,
    fullMark: 100
  })), [subjectPerf]);

  const genderBarData = useMemo(() => [
    { metric: "Avg Score (%)", Male: genderAnalysis.male?.avg_score || 0, Female: genderAnalysis.female?.avg_score || 0 },
    { metric: "Pass Rate (%)", Male: genderAnalysis.male?.count ? Math.round(((genderAnalysis.male.pass_count || 0) / genderAnalysis.male.count) * 100) : 0, Female: genderAnalysis.female?.count ? Math.round(((genderAnalysis.female.pass_count || 0) / genderAnalysis.female.count) * 100) : 0 },
    { metric: "High Achievers (%)", Male: genderAnalysis.male?.count ? Math.round(((genderAnalysis.male.high_achievers || 0) / genderAnalysis.male.count) * 100) : 0, Female: genderAnalysis.female?.count ? Math.round(((genderAnalysis.female.high_achievers || 0) / genderAnalysis.female.count) * 100) : 0 },
    { metric: "Remedial Rate (%)", Male: genderAnalysis.male?.count ? Math.round(((genderAnalysis.male.remedial_count || 0) / genderAnalysis.male.count) * 100) : 0, Female: genderAnalysis.female?.count ? Math.round(((genderAnalysis.female.remedial_count || 0) / genderAnalysis.female.count) * 100) : 0 },
  ], [genderAnalysis]);

  const filteredStudents = useMemo(() => students.filter(s => {
    const matchBand = bandFilter === "ALL" || s.performance_band === bandFilter;
    const matchClass = classFilter === "ALL" || s.class_name === classFilter;
    const matchDistrict = districtFilter === "ALL" || s.district_name === districtFilter;
    const q = studentSearch.toLowerCase();
    const matchSearch = !q || (s.student_name || "").toLowerCase().includes(q) || (s.school_name || "").toLowerCase().includes(q) || (s.district_name || "").toLowerCase().includes(q);
    return matchBand && matchClass && matchDistrict && matchSearch;
  }), [students, bandFilter, classFilter, districtFilter, studentSearch]);

  const filteredBlocks = useMemo(() => {
    if (!blockSearch.trim()) return blockBreakdown;
    const q = blockSearch.toLowerCase();
    return blockBreakdown.filter(b => (b.block_name || "").toLowerCase().includes(q) || (b.district_name || "").toLowerCase().includes(q));
  }, [blockBreakdown, blockSearch]);

  const uniqueClasses = useMemo(() => [...new Set(students.map(s => s.class_name).filter(Boolean))].sort(), [students]);
  const uniqueDistricts = useMemo(() => {
    if (masterDistricts.length > 0) {
      return masterDistricts.map(d => d.district_name).sort();
    }
    const fromBreakdown = districtBreakdown.map(d => d.district_name).filter(Boolean);
    const fromStudents = students.map(s => s.district_name).filter(Boolean);
    return [...new Set([...fromBreakdown, ...fromStudents])].sort();
  }, [masterDistricts, districtBreakdown, students]);

  const primaryTabs = [
    { id: 0, label: "Overview & Grade Mastery", icon: <BarChartIcon sx={{ fontSize: 17 }} /> },
    { id: 1, label: "Subject & Learning Diagnostics", icon: <Insights sx={{ fontSize: 17 }} /> },
    { id: 2, label: "District & Block Drilldown", icon: <MapOutlined sx={{ fontSize: 17 }} /> },
    { id: 3, label: `Student Directory & Honor Roll (${students.length})`, icon: <People sx={{ fontSize: 17 }} /> },
  ];

  const thSx = {};
  const trSx = { "& td": { py: 1, fontSize: "0.78rem", borderBottom: "1px solid #f8fafc" }, "&:hover": { background: "#fafafa" } };
  const trBlueSx = { "& td": { py: 0.9, fontSize: "0.78rem", borderBottom: "1px solid #f8fafc" }, "&:hover": { background: "#eef2ff" } };

  if (loading && !data) return (
    <Box sx={{ p: 6, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "45vh", gap: 2 }}>
      <CircularProgress size={42} sx={{ color: "#4f46e5" }} />
      <Typography sx={{ color: "#312e81", fontWeight: 800, fontSize: "0.98rem" }}>Aggregating State Student Performance Intelligence...</Typography>
      <Typography sx={{ color: "#64748b", fontSize: "0.78rem" }}>Analyzing marks across all 33 districts and 146 blocks</Typography>
    </Box>
  );

  if (error) return (
    <Alert severity="error" sx={{ borderRadius: 3 }} action={<Button onClick={() => loadData()} color="inherit" size="small">Retry</Button>}>
      {error}
    </Alert>
  );

  return (
    <Box className="sdx-page" sx={{ width: "100%" }}>

      <PageHead
        icon={<People />}
        title="State Student Performance & Cohort Analytics"
        subtitle="Grade mastery, subject diagnostics, district drill-down and the student honour roll"
        color="#0891b2"
        color2="#4f46e5"
        chips={<>
          <Pill color="#0891b2">{(kpis.total_evaluated || 0).toLocaleString("en-IN")} evaluated</Pill>
          <Pill color="#4f46e5">{kpis.avg_score ?? 0}% average</Pill>
          <Pill color="#e11d48">{(kpis.remedial_count || 0).toLocaleString("en-IN")} remedial</Pill>
        </>}
        actions={(
          <button type="button" className="sdx-abtn" onClick={() => loadData(true)} disabled={refreshing}>
            <Refresh sx={{ fontSize: 16 }} className={refreshing ? "spin" : ""} /> {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        )}
      />

      <KpiGrid cols={5}>
        <KpiCard label="Students Evaluated" value={(kpis.total_evaluated || 0).toLocaleString("en-IN")} icon={<Groups sx={{ fontSize: 20 }} />}
          color="#4f46e5" gradientTo="#818cf8" badge="Cohort" waveTop="58%" sub="With marks this session" />
        <KpiCard label="Average Score" value={`${kpis.avg_score ?? 0}%`} icon={<Speed sx={{ fontSize: 20 }} />}
          color="#0284c7" gradientTo="#38bdf8" badge={`σ ${kpis.score_stddev ?? 0}`} progress={Number(kpis.avg_score) || 0} sub="State mean across subjects" />
        <KpiCard label="Pass Rate" value={`${kpis.pass_rate_pct ?? 0}%`} icon={<CheckCircle sx={{ fontSize: 20 }} />}
          color="#059669" gradientTo="#34d399" badge="≥40%" progress={Number(kpis.pass_rate_pct) || 0} sub="Students at or above 40%" />
        <KpiCard label="High Achievers" value={(kpis.high_achievers || 0).toLocaleString("en-IN")} icon={<EmojiEvents sx={{ fontSize: 20 }} />}
          color="#9333ea" gradientTo="#c084fc" badge={`${kpis.high_achiever_pct ?? 0}%`} progress={Number(kpis.high_achiever_pct) || 0} sub="Scoring 75% and above" />
        <KpiCard label="Remedial Cohort" value={(kpis.remedial_count || 0).toLocaleString("en-IN")} icon={<Warning sx={{ fontSize: 20 }} />}
          color="#e11d48" gradientTo="#fb7185" badge={`${kpis.remedial_pct ?? 0}%`} progress={Number(kpis.remedial_pct) || 0} sub="Below 40%: needs support" />
      </KpiGrid>

      <div style={{ display: "flex" }}>
        <div className="sdx-seg" style={{ "--c": "#4f46e5" }} role="tablist">
          {primaryTabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} className={activeTab === t.id ? "on" : ""}
              onClick={() => setActiveTab(t.id)} style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 34, padding: "0 14px" }}>
              {t.icon}{t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Sub-Views ── */}
      <AnimatePresence mode="wait">

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* VIEW 0: Overview & Grade Mastery */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 0 && (
          <motion.div key="view0" {...fadeUp} style={{ display: "flex", flexDirection: "column", gap: 20, width: "100%" }}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 2fr" }, gap: 2.2 }}>
              <LightCard delay={0}>
                <SectionHeader icon={<BarChartIcon sx={{ fontSize: 20 }} />} title="State Grade Distribution" subtitle={`${(kpis.total_evaluated || 0).toLocaleString()} students categorized`} />
                <Box sx={{ height: 230, position: "relative" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart key={kpis.total_evaluated || 0}>
                      <Pie data={pieData} cx="50%" cy="50%" innerRadius={66} outerRadius={100} paddingAngle={2.5} cornerRadius={6} dataKey="value" stroke="none">
                        {pieData.map((e, i) => <Cell key={i} fill={e.color} />)}
                      </Pie>
                      <RechartsTooltip content={<CustomTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                    <Box sx={{ textAlign: "center" }}>
                      <Typography sx={{ fontFamily: '"Plus Jakarta Sans", sans-serif', fontWeight: 800, fontSize: "1.45rem", color: "#0f172a", lineHeight: 1 }}>{(kpis.total_evaluated || 0).toLocaleString("en-IN")}</Typography>
                      <Typography sx={{ fontSize: "0.68rem", color: "#64748b", fontWeight: 700, mt: 0.4 }}>students</Typography>
                    </Box>
                  </Box>
                </Box>
                <div className="sdx-legend">
                  {pieData.map((p) => <span key={p.name}><i style={{ background: p.color }} />{p.name}</span>)}
                </div>
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1, mt: 1, pt: 1, borderTop: "1px solid #f1f5f9" }}>
                  {[{ label: "A+/A (Top)", val: ((gradeDist.a_plus || 0) + (gradeDist.a || 0)).toLocaleString(), c: "#10b981" }, { label: "B/C (Mid)", val: ((gradeDist.b || 0) + (gradeDist.c || 0)).toLocaleString(), c: "#0ea5e9" }, { label: "Remedial", val: (gradeDist.remedial || 0).toLocaleString(), c: "#ef4444" }].map((g, i) => (
                    <Box key={i} sx={{ textAlign: "center", p: 1, borderRadius: 2, background: alpha(g.c, 0.05) }}>
                      <Typography sx={{ fontWeight: 800, color: g.c, fontSize: "0.95rem" }}>{g.val}</Typography>
                      <Typography sx={{ color: "#64748b", fontSize: "0.65rem", fontWeight: 600 }}>{g.label}</Typography>
                    </Box>
                  ))}
                </Box>
              </LightCard>

              <LightCard delay={1}>
                <SectionHeader icon={<MapOutlined sx={{ fontSize: 20 }} />} title="Top District Score Benchmarks" subtitle={`Top 15 districts by average score · dashed line = state average (${kpis.avg_score || 0}%)`} action={<Button size="small" onClick={() => setActiveTab(2)} endIcon={<ArrowForward sx={{ fontSize: 14 }} />} sx={{ fontSize: "0.72rem", fontWeight: 700, color: "#4f46e5" }}>All 33 Districts</Button>} />
                <Box sx={{ height: 265 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <RechartsBarChart key={distBarData.length} data={distBarData} margin={{ top: 8, right: 10, left: -20, bottom: 30 }}>
                      <CartesianGrid strokeDasharray="4 4" stroke="#eef2f7" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: "#475569", fontSize: 10, fontWeight: 600 }} angle={-30} textAnchor="end" interval={0} />
                      <YAxis tick={{ fill: "#64748b", fontSize: 11 }} domain={[0, 100]} />
                      <RechartsTooltip content={<CustomTooltip />} />
                      <Bar dataKey="Avg Score" radius={[8, 8, 0, 0]} maxBarSize={30}>{distBarData.map((e, i) => <Cell key={i} fill={e["Avg Score"] >= 75 ? "#10b981" : e["Avg Score"] >= 65 ? "#4f46e5" : e["Avg Score"] >= 55 ? "#0ea5e9" : "#f59e0b"} />)}</Bar>
                      <ReferenceLine y={kpis.avg_score || 0} stroke="#e11d48" strokeDasharray="5 4" strokeWidth={1.5} />
                    </RechartsBarChart>
                  </ResponsiveContainer>
                </Box>
              </LightCard>
            </Box>

            <LightCard delay={2}>
              <SectionHeader icon={<Speed sx={{ fontSize: 20 }} />} title="State-Wide Student Performance Scorecard" subtitle="Cohort summary across standard academic grade bands" />
              <TableContainer className="sdx-table">
                <Table size="small">
                  <TableHead><TableRow sx={{ "& th": thSx }}><TableCell>Grade Band</TableCell><TableCell align="right">Students</TableCell><TableCell align="right">% of Cohort</TableCell><TableCell align="center">Score Range</TableCell><TableCell align="center">Pedagogical Directive</TableCell></TableRow></TableHead>
                  <TableBody>
                    {[{ band: "A+ (>=90%)", val: gradeDist.a_plus || 0, range: "90-100%", color: "#10b981", action: "Excellence Recognition & SCERT Merit" }, { band: "A (75-89%)", val: gradeDist.a || 0, range: "75-89%", color: "#4f46e5", action: "Advanced Enrichment Support" }, { band: "B (60-74%)", val: gradeDist.b || 0, range: "60-74%", color: "#0ea5e9", action: "Targeted Practice Modules" }, { band: "C (40-59%)", val: gradeDist.c || 0, range: "40-59%", color: "#f59e0b", action: "Foundational Bridge Course" }, { band: "Remedial (<40%)", val: gradeDist.remedial || 0, range: "<40%", color: "#ef4444", action: "Project ARISE Remediation Drive" }].map((row, i) => {
                      const pct = Math.round((row.val / (kpis.total_evaluated || 1)) * 100);
                      return (
                        <TableRow key={i} sx={trSx}>
                          <TableCell><Box sx={{ display: "flex", alignItems: "center", gap: 1 }}><Box sx={{ width: 10, height: 10, borderRadius: "50%", background: row.color, flexShrink: 0 }} /><Typography sx={{ fontWeight: 700, color: "#0f172a", fontSize: "0.8rem" }}>{row.band}</Typography></Box></TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: row.color, fontSize: "0.88rem" }}>{row.val.toLocaleString()}</TableCell>
                          <TableCell align="right"><Box sx={{ minWidth: 90 }}><Typography sx={{ fontWeight: 700, fontSize: "0.78rem" }}>{pct}%</Typography><LinearProgress variant="determinate" value={pct} sx={{ height: 4, borderRadius: 2, background: "#f1f5f9", "& .MuiLinearProgress-bar": { background: row.color } }} /></Box></TableCell>
                          <TableCell align="center"><Chip label={row.range} size="small" sx={{ fontSize: "0.68rem", fontWeight: 700, background: alpha(row.color, 0.08), color: row.color }} /></TableCell>
                          <TableCell align="center"><Chip label={row.action} size="small" sx={{ fontSize: "0.68rem", fontWeight: 700, background: "#f8fafc", color: "#475569" }} /></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </LightCard>
          </motion.div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* VIEW 1: Subject & Learning Diagnostics */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 1 && (
          <motion.div key="view1" {...fadeUp} style={{ display: "flex", flexDirection: "column", gap: 20, width: "100%" }}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, gap: 2.2 }}>
              <LightCard delay={0}>
                <SectionHeader icon={<Insights sx={{ fontSize: 20 }} />} title="Subject Mastery Radar" subtitle="Average score % across core academic subjects" />
                <Box sx={{ height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart key={subjectRadarData.length} data={subjectRadarData} outerRadius="72%">
                      <PolarGrid stroke="#e2e8f0" />
                      <PolarAngleAxis dataKey="subject" tick={{ fill: "#334155", fontSize: 11, fontWeight: 700 }} />
                      <PolarRadiusAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 9 }} />
                      <Radar name="State Avg %" dataKey="score" stroke="#4f46e5" strokeWidth={2.5} fill="#6366f1" fillOpacity={0.22} dot={{ r: 4, fill: "#fff", stroke: "#4f46e5", strokeWidth: 2 }} />
                    </RadarChart>
                  </ResponsiveContainer>
                </Box>
              </LightCard>

              <LightCard delay={1}>
                <SectionHeader icon={<Groups sx={{ fontSize: 20 }} />} title="Gender Parity in Learning" subtitle="Comparative academic mastery across male and female students" />
                <Box sx={{ height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <RechartsBarChart key={kpis.total_evaluated || 0} data={genderBarData} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="4 4" stroke="#eef2f7" vertical={false} />
                      <XAxis dataKey="metric" tick={{ fill: "#475569", fontSize: 11, fontWeight: 600 }} />
                      <YAxis tick={{ fill: "#64748b", fontSize: 11 }} domain={[0, 100]} />
                      <RechartsTooltip content={<CustomTooltip />} />
                      <Legend iconSize={10} formatter={(v) => <span style={{ color: "#475569", fontSize: "0.72rem", fontWeight: 600 }}>{v}</span>} />
                      <Bar dataKey="Male" fill="#4f46e5" radius={[8, 8, 0, 0]} maxBarSize={38} />
                      <Bar dataKey="Female" fill="#ec4899" radius={[8, 8, 0, 0]} maxBarSize={38} />
                    </RechartsBarChart>
                  </ResponsiveContainer>
                </Box>
              </LightCard>
            </Box>

            {benchmarkMatrix.length > 0 && (
              <LightCard delay={2}>
                <SectionHeader icon={<CompareArrows sx={{ fontSize: 20 }} />} title="Class × Subject Benchmark Matrix" subtitle="State-wide average score by class and subject" />
                <TableContainer className="sdx-table" sx={{ maxHeight: 400 }}>
                  <Table size="small" stickyHeader>
                    <TableHead><TableRow sx={{ "& th": thSx }}><TableCell>Class</TableCell><TableCell>Subject</TableCell><TableCell align="right">Evaluated</TableCell><TableCell align="right">Avg Score</TableCell><TableCell align="right">Weak Students</TableCell><TableCell sx={{ minWidth: 120 }}>Score Indicator</TableCell><TableCell align="center">Status</TableCell></TableRow></TableHead>
                    <TableBody>
                      {benchmarkMatrix.slice(0, 30).map((r, i) => (
                        <TableRow key={i} sx={{ "& td": { py: 0.85, fontSize: "0.78rem", borderBottom: "1px solid #f8fafc" }, background: r.status === "danger" ? alpha("#ef4444", 0.03) : "transparent", "&:hover": { background: "#f8fafc" } }}>
                          <TableCell sx={{ fontWeight: 700, color: "#0f172a" }}>{r.class_name}</TableCell>
                          <TableCell sx={{ color: "#475569" }}>{r.subject_name}</TableCell>
                          <TableCell align="right" sx={{ color: "#64748b" }}>{(r.evaluated || 0).toLocaleString()}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: r.avg_pct >= 70 ? "#059669" : r.avg_pct >= 50 ? "#4f46e5" : "#dc2626" }}>{r.avg_pct}%</TableCell>
                          <TableCell align="right" sx={{ color: "#dc2626", fontWeight: 700 }}>{(r.weak_count || 0).toLocaleString()}</TableCell>
                          <TableCell><LinearProgress variant="determinate" value={r.avg_pct} sx={{ height: 6, borderRadius: 3, background: "#e2e8f0", "& .MuiLinearProgress-bar": { background: r.status === "good" ? "#10b981" : r.status === "warning" ? "#f59e0b" : "#ef4444" } }} /></TableCell>
                          <TableCell align="center"><Chip label={r.status === "good" ? "Good" : r.status === "warning" ? "Watch" : "Critical"} size="small" sx={{ fontSize: "0.63rem", fontWeight: 800, height: 20, background: r.status === "good" ? "#ecfdf5" : r.status === "warning" ? "#fffbeb" : "#fef2f2", color: r.status === "good" ? "#059669" : r.status === "warning" ? "#d97706" : "#dc2626" }} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </LightCard>
            )}
          </motion.div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* VIEW 2: District & Block Drilldown */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 2 && (
          <motion.div key="view2" {...fadeUp} style={{ display: "flex", flexDirection: "column", gap: 20, width: "100%" }}>
            <LightCard delay={0}>
              <SectionHeader icon={<MapOutlined sx={{ fontSize: 20 }} />} title="District Student Performance Standings" subtitle={`Comprehensive ranking of all ${districtBreakdown.length} reporting districts`} />
              <TableContainer className="sdx-table" sx={{ maxHeight: 420 }}>
                <Table size="small" stickyHeader>
                  <TableHead><TableRow sx={{ "& th": thSx }}><TableCell>Rank</TableCell><TableCell>District</TableCell><TableCell align="right">Evaluated</TableCell><TableCell align="right">Avg Score</TableCell><TableCell align="right">Pass Rate</TableCell><TableCell align="right">High Achievers</TableCell><TableCell align="right">Remedial (&lt;40%)</TableCell><TableCell align="center">Tier</TableCell></TableRow></TableHead>
                  <TableBody>
                    {districtBreakdown.map((d, i) => (
                      <TableRow key={i} sx={trBlueSx}>
                        <TableCell sx={{ fontWeight: 800, color: d.rank <= 3 ? "#f59e0b" : "#64748b" }}>#{d.rank}</TableCell>
                        <TableCell sx={{ fontWeight: 700, color: "#0f172a" }}>{d.district_name}</TableCell>
                        <TableCell align="right" sx={{ color: "#64748b" }}>{(d.evaluated_students || 0).toLocaleString()}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: d.avg_score_pct >= 70 ? "#059669" : d.avg_score_pct >= 55 ? "#4f46e5" : "#dc2626" }}>{d.avg_score_pct}%</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: "#10b981" }}>{d.pass_rate_pct}%</TableCell>
                        <TableCell align="right" sx={{ color: "#0ea5e9", fontWeight: 700 }}>{(d.high_achievers || 0).toLocaleString()}</TableCell>
                        <TableCell align="right" sx={{ color: "#ef4444", fontWeight: 700 }}>{(d.remedial_students || 0).toLocaleString()}</TableCell>
                        <TableCell align="center"><Chip label={d.performance_tier} size="small" sx={{ fontSize: "0.65rem", fontWeight: 800, height: 20, background: d.performance_tier === "Excellent" ? "#ecfdf5" : d.performance_tier === "Good" ? "#eef2ff" : d.performance_tier === "Average" ? "#fffbeb" : "#fef2f2", color: d.performance_tier === "Excellent" ? "#059669" : d.performance_tier === "Good" ? "#4f46e5" : d.performance_tier === "Average" ? "#d97706" : "#dc2626" }} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </LightCard>

            <LightCard delay={1}>
              <SectionHeader icon={<School sx={{ fontSize: 20 }} />} title="Educational Block-Level Drilldown" subtitle="Block performance with instant search" action={<TextField size="small" placeholder="Filter blocks or districts..." value={blockSearch} onChange={(e) => setBlockSearch(e.target.value)} InputProps={{ startAdornment: <InputAdornment position="start"><Search sx={{ fontSize: 16, color: "#94a3b8" }} /></InputAdornment>, endAdornment: blockSearch && <InputAdornment position="end"><IconButton size="small" onClick={() => setBlockSearch("")}><Close sx={{ fontSize: 13 }} /></IconButton></InputAdornment>, sx: { borderRadius: 2, fontSize: "0.78rem", background: "#f8fafc", width: 220 } }} />} />
              <TableContainer className="sdx-table" sx={{ maxHeight: 420 }}>
                <Table size="small" stickyHeader>
                  <TableHead><TableRow sx={{ "& th": thSx }}><TableCell>Rank</TableCell><TableCell>Block</TableCell><TableCell>District</TableCell><TableCell align="right">Evaluated</TableCell><TableCell align="right">Avg Score</TableCell><TableCell align="right">Pass Rate</TableCell><TableCell align="right">Remedial (&lt;40%)</TableCell><TableCell align="center">Tier</TableCell></TableRow></TableHead>
                  <TableBody>
                    {filteredBlocks.map((b, i) => (
                      <TableRow key={i} sx={trSx}>
                        <TableCell sx={{ fontWeight: 800, color: "#64748b" }}>#{b.rank}</TableCell>
                        <TableCell sx={{ fontWeight: 700, color: "#0f172a" }}>{b.block_name}</TableCell>
                        <TableCell sx={{ color: "#64748b", fontSize: "0.75rem" }}>{b.district_name}</TableCell>
                        <TableCell align="right" sx={{ color: "#64748b" }}>{(b.evaluated_students || 0).toLocaleString()}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: b.avg_score_pct >= 70 ? "#059669" : b.avg_score_pct >= 55 ? "#4f46e5" : "#dc2626" }}>{b.avg_score_pct}%</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: "#10b981" }}>{b.pass_rate_pct}%</TableCell>
                        <TableCell align="right" sx={{ color: "#ef4444", fontWeight: 700 }}>{(b.remedial_students || 0).toLocaleString()}</TableCell>
                        <TableCell align="center"><Chip label={b.performance_tier} size="small" sx={{ fontSize: "0.65rem", fontWeight: 800, height: 20, background: b.performance_tier === "Excellent" ? "#ecfdf5" : b.performance_tier === "Good" ? "#eef2ff" : b.performance_tier === "Average" ? "#fffbeb" : "#fef2f2", color: b.performance_tier === "Excellent" ? "#059669" : b.performance_tier === "Good" ? "#4f46e5" : b.performance_tier === "Average" ? "#d97706" : "#dc2626" }} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </LightCard>
          </motion.div>
        )}

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* VIEW 3: Student Roster & Honor Roll Hub */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        {activeTab === 3 && (
          <motion.div key="view3" {...fadeUp} style={{ display: "flex", flexDirection: "column", gap: 20, width: "100%" }}>
            
            {/* Quick Filter Toolstrip */}
            <Card elevation={0} sx={{ p: 2, borderRadius: 3, border: "1px solid #e2e8f0", background: "#f8fafc" }}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "1.2fr 1fr 1.2fr 1.8fr auto" }, gap: 1.5, alignItems: "center" }}>
                <Box>
                  <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "#64748b", mb: 0.3 }}>Grade Band</Typography>
                  <Select value={bandFilter} onChange={(e) => setBandFilter(e.target.value)} size="small" fullWidth sx={{ borderRadius: 2, fontSize: "0.78rem", background: "#ffffff" }}>
                    <MenuItem value="ALL" sx={{ fontSize: "0.78rem" }}>All Bands</MenuItem>
                    <MenuItem value="a_plus" sx={{ fontSize: "0.78rem", color: "#10b981", fontWeight: 700 }}>A+ (≥90%)</MenuItem>
                    <MenuItem value="a" sx={{ fontSize: "0.78rem", color: "#4f46e5", fontWeight: 700 }}>A (75-89%)</MenuItem>
                    <MenuItem value="b" sx={{ fontSize: "0.78rem", color: "#0ea5e9", fontWeight: 700 }}>B (60-74%)</MenuItem>
                    <MenuItem value="c" sx={{ fontSize: "0.78rem", color: "#f59e0b", fontWeight: 700 }}>C (40-59%)</MenuItem>
                    <MenuItem value="remedial" sx={{ fontSize: "0.78rem", color: "#ef4444", fontWeight: 700 }}>Remedial (&lt;40%)</MenuItem>
                  </Select>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "#64748b", mb: 0.3 }}>Class Scope</Typography>
                  <Select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} size="small" fullWidth sx={{ borderRadius: 2, fontSize: "0.78rem", background: "#ffffff" }}>
                    <MenuItem value="ALL" sx={{ fontSize: "0.78rem" }}>All Classes</MenuItem>
                    {uniqueClasses.map(c => <MenuItem key={c} value={c} sx={{ fontSize: "0.78rem" }}>{c}</MenuItem>)}
                  </Select>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "#64748b", mb: 0.3 }}>District Scope</Typography>
                  <Select value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)} size="small" fullWidth sx={{ borderRadius: 2, fontSize: "0.78rem", background: "#ffffff" }}>
                    <MenuItem value="ALL" sx={{ fontSize: "0.78rem" }}>All Districts (33)</MenuItem>
                    {uniqueDistricts.map(d => <MenuItem key={d} value={d} sx={{ fontSize: "0.78rem" }}>{d}</MenuItem>)}
                  </Select>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "#64748b", mb: 0.3 }}>Search Student / School</Typography>
                  <TextField size="small" fullWidth placeholder="Student name, school..." value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} InputProps={{ startAdornment: <InputAdornment position="start"><Search sx={{ color: "#94a3b8", fontSize: 16 }} /></InputAdornment>, endAdornment: studentSearch && <InputAdornment position="end"><IconButton size="small" onClick={() => setStudentSearch("")}><Close sx={{ fontSize: 13 }} /></IconButton></InputAdornment>, sx: { borderRadius: 2, fontSize: "0.78rem", background: "#ffffff" } }} variant="outlined" />
                </Box>
                <Box sx={{ display: "flex", alignItems: "flex-end" }}>
                  <Button variant="outlined" onClick={() => { setBandFilter("ALL"); setClassFilter("ALL"); setDistrictFilter("ALL"); setStudentSearch(""); }} sx={{ borderRadius: 2, fontSize: "0.72rem", fontWeight: 700, color: "#64748b", borderColor: "#cbd5e1", height: 38 }}>Reset</Button>
                </Box>
              </Box>
            </Card>

            {/* Student Directory Table */}
            <LightCard delay={0}>
              <SectionHeader icon={<People sx={{ fontSize: 20 }} />} title="State Student Roster Explorer" subtitle={`Showing ${filteredStudents.length} of ${students.length} evaluated students`} />
              <TableContainer className="sdx-table" sx={{ maxHeight: 460 }}>
                <Table size="small" stickyHeader>
                  <TableHead><TableRow sx={{ "& th": thSx }}><TableCell>Rank</TableCell><TableCell>Student Name</TableCell><TableCell>Gender</TableCell><TableCell>Class</TableCell><TableCell>School</TableCell><TableCell>Block</TableCell><TableCell>District</TableCell><TableCell align="right">Score</TableCell><TableCell align="right">Assessments</TableCell><TableCell align="center">Grade</TableCell></TableRow></TableHead>
                  <TableBody>
                    {filteredStudents.map((s, i) => (
                      <TableRow key={i} sx={trBlueSx}>
                        <TableCell sx={{ fontWeight: 800, color: s.rank <= 3 ? "#f59e0b" : "#64748b" }}>#{s.rank}</TableCell>
                        <TableCell sx={{ fontWeight: 700, color: "#0f172a" }}>{s.student_name}</TableCell>
                        <TableCell><Chip label={["M","MALE","BOY"].includes(s.gender) ? "Male" : ["F","FEMALE","GIRL"].includes(s.gender) ? "Female" : s.gender || "N/A"} size="small" sx={{ fontSize: "0.65rem", height: 18, fontWeight: 700, background: ["M","MALE","BOY"].includes(s.gender) ? "#e0e7ff" : "#fce7f3", color: ["M","MALE","BOY"].includes(s.gender) ? "#4f46e5" : "#ec4899" }} /></TableCell>
                        <TableCell sx={{ color: "#64748b" }}>{s.class_name}</TableCell>
                        <TableCell sx={{ color: "#475569", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.school_name}</TableCell>
                        <TableCell sx={{ color: "#64748b", fontSize: "0.72rem" }}>{s.block_name}</TableCell>
                        <TableCell sx={{ color: "#64748b", fontSize: "0.72rem" }}>{s.district_name}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 900, color: s.avg_score_pct >= 75 ? "#059669" : s.avg_score_pct >= 55 ? "#4f46e5" : "#dc2626", fontSize: "0.88rem" }}>{s.avg_score_pct}%</TableCell>
                        <TableCell align="right" sx={{ color: "#64748b" }}>{s.assessments_taken}</TableCell>
                        <TableCell align="center"><GradeChip grade={s.grade} /></TableCell>
                      </TableRow>
                    ))}
                    {filteredStudents.length === 0 && (
                      <TableRow><TableCell colSpan={10} align="center" sx={{ py: 4, color: "#94a3b8", fontStyle: "italic" }}>No students match your filter criteria.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </LightCard>

            {/* Honor Roll & Remedial Action Dual Panels */}
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, gap: 2.2 }}>
              <LightCard delay={1}>
                <SectionHeader icon={<EmojiEvents sx={{ fontSize: 20 }} />} title="State Honor Roll (Top Rankers)" subtitle="Students scoring 90%+ across academic assessments" action={<Chip label={`${topStudents.length} Scholars`} size="small" sx={{ background: "#ecfdf5", color: "#059669", fontWeight: 800 }} />} />
                <TableContainer className="sdx-table" sx={{ maxHeight: 380 }}>
                  <Table size="small" stickyHeader>
                    <TableHead><TableRow sx={{ "& th": thSx }}><TableCell>Rank</TableCell><TableCell>Student</TableCell><TableCell>Class</TableCell><TableCell>District</TableCell><TableCell align="right">Score</TableCell><TableCell align="center">Grade</TableCell></TableRow></TableHead>
                    <TableBody>
                      {topStudents.map((s, i) => (
                        <TableRow key={i} sx={trSx}>
                          <TableCell sx={{ fontWeight: 800, color: "#f59e0b" }}>#{s.rank}</TableCell>
                          <TableCell sx={{ fontWeight: 700, color: "#0f172a" }}>{s.student_name}</TableCell>
                          <TableCell sx={{ color: "#64748b" }}>{s.class_name}</TableCell>
                          <TableCell sx={{ color: "#64748b", fontSize: "0.72rem" }}>{s.district_name}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 900, color: "#059669", fontSize: "0.88rem" }}>{s.avg_score_pct}%</TableCell>
                          <TableCell align="center"><GradeChip grade={s.grade} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </LightCard>

              <LightCard delay={2}>
                <SectionHeader icon={<Warning sx={{ fontSize: 20 }} />} title="Remedial Priority Cohort" subtitle="Students scoring below 40% — immediate intervention required" action={<Chip label={`${remedialStudents.length} Students`} size="small" sx={{ background: "#fef2f2", color: "#dc2626", fontWeight: 800 }} />} />
                <TableContainer className="sdx-table" sx={{ maxHeight: 380 }}>
                  <Table size="small" stickyHeader>
                    <TableHead><TableRow sx={{ "& th": { background: "#fef2f2", color: "#7f1d1d", fontWeight: 800, fontSize: "0.72rem", textTransform: "uppercase", py: 1.2 } }}><TableCell>Student</TableCell><TableCell>Class</TableCell><TableCell>District</TableCell><TableCell align="right">Score</TableCell><TableCell align="center">Urgency</TableCell></TableRow></TableHead>
                    <TableBody>
                      {remedialStudents.map((s, i) => (
                        <TableRow key={i} sx={{ "& td": { py: 0.85, fontSize: "0.78rem", borderBottom: "1px solid #fef2f2" }, "&:hover": { background: "#fff1f2" } }}>
                          <TableCell sx={{ fontWeight: 700, color: "#0f172a" }}>{s.student_name}</TableCell>
                          <TableCell sx={{ color: "#64748b" }}>{s.class_name}</TableCell>
                          <TableCell sx={{ color: "#64748b", fontSize: "0.72rem" }}>{s.district_name}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 900, color: "#dc2626", fontSize: "0.88rem" }}>{s.avg_score_pct}%</TableCell>
                          <TableCell align="center"><InterventionChip level={s.intervention_level} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </LightCard>
            </Box>

          </motion.div>
        )}

      </AnimatePresence>
    </Box>
  );
}
