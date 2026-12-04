import React, { useState, useEffect, useMemo, useRef, useId } from 'react';
import {
  Box, Typography, Card, CardContent, Chip, Button, IconButton,
  Tooltip, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Paper, LinearProgress, Stack, TextField, InputAdornment, alpha, Grid, Divider
} from '@mui/material';
import {
  Compass, MapPin, Award, Activity, TrendingUp, TrendingDown,
  Search, RefreshCw, Layers, Sliders, ChevronRight, School,
  Users, CheckCircle2, AlertTriangle, ArrowUpRight, BarChart2,
  ZoomIn, ZoomOut, RotateCcw, Target, ShieldCheck, Sparkles, Filter, X
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import {
  buildShapes, placeLabels, labelFontSize, mix, PALETTES, quintileBreaks, classOf,
} from './cgMapLayout';

// Which field and palette each metric button uses.
const METRICS = {
  avg_score: { field: 'avg_score_pct', palette: 'good', title: 'Average score', pct: true },
  pass_rate: { field: 'pass_rate_pct', palette: 'good', title: 'Pass rate', pct: true },
  high_achievers: { field: 'high_achievers', palette: 'achievers', title: 'High achievers', pct: false },
  remedial: { field: 'remedial_students', palette: 'remedial', title: 'Remedial students', pct: false },
};

// 'JANJGIR - CHAMPA' -> 'Janjgir - Champa'
const titleCase = (v) => String(v || '').toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

const ALIAS_MAP = {
  [norm('gaurela')]: norm('gourela pendra marvahi'),
  [norm('gaurelapendramarwahi')]: norm('gourela pendra marvahi'),
  [norm('gpm')]: norm('gourela pendra marvahi'),
  [norm('khairagarh')]: norm('khairagarh chuikhadan gandai'),
  [norm('khairagarhchuikhadangandai')]: norm('khairagarh chuikhadan gandai'),
  [norm('kcg')]: norm('khairagarh chuikhadan gandai'),
  [norm('mohlamanpurambagarhchowki')]: norm('mohla manpur chowki'),
  [norm('mohlamanpur')]: norm('mohla manpur chowki'),
  [norm('mma')]: norm('mohla manpur chowki'),
  [norm('manendragarhchirmiribharatpur')]: norm('manendragarh'),
  [norm('mcb')]: norm('manendragarh'),
  [norm('sarangarhbilaigarh')]: norm('sarangarh'),
  [norm('bastar')]: norm('baster'),
  [norm('gariyaband')]: norm('gariaband'),
  [norm('kabirdham')]: norm('kawardha'),
  [norm('korea')]: norm('koriya'),
  [norm('balodabazar')]: norm('balodabzar'),
  [norm('balodabazarbhatapara')]: norm('balodabzar'),
  [norm('janjgirchampa')]: norm('janjgir'),
  [norm('uttarbastarkanker')]: norm('kanker'),
  [norm('dakshinbastardantewada')]: norm('dantewada'),
};

const DISTRICT_DIVISIONS = {
  // Surguja Division
  [norm('koriya')]: 'Surguja Division',
  [norm('korea')]: 'Surguja Division',
  [norm('manendragarh')]: 'Surguja Division',
  [norm('manendragarhchirmiribharatpur')]: 'Surguja Division',
  [norm('surajpur')]: 'Surguja Division',
  [norm('balrampur')]: 'Surguja Division',
  [norm('surguja')]: 'Surguja Division',
  [norm('jashpur')]: 'Surguja Division',

  // Bilaspur Division
  [norm('bilaspur')]: 'Bilaspur Division',
  [norm('gourela pendra marvahi')]: 'Bilaspur Division',
  [norm('gaurelapendramarwahi')]: 'Bilaspur Division',
  [norm('gaurela')]: 'Bilaspur Division',
  [norm('mungeli')]: 'Bilaspur Division',
  [norm('korba')]: 'Bilaspur Division',
  [norm('janjgir')]: 'Bilaspur Division',
  [norm('janjgirchampa')]: 'Bilaspur Division',
  [norm('sakti')]: 'Bilaspur Division',
  [norm('raigarh')]: 'Bilaspur Division',
  [norm('sarangarh')]: 'Bilaspur Division',
  [norm('sarangarhbilaigarh')]: 'Bilaspur Division',

  // Durg Division
  [norm('durg')]: 'Durg Division',
  [norm('bemetara')]: 'Durg Division',
  [norm('balod')]: 'Durg Division',
  [norm('rajnandgaon')]: 'Durg Division',
  [norm('khairagarh')]: 'Durg Division',
  [norm('khairagarhchuikhadangandai')]: 'Durg Division',
  [norm('mohla manpur chowki')]: 'Durg Division',
  [norm('mohlamanpurambagarhchowki')]: 'Durg Division',
  [norm('kawardha')]: 'Durg Division',
  [norm('kabirdham')]: 'Durg Division',

  // Raipur Division
  [norm('raipur')]: 'Raipur Division',
  [norm('balodabazar')]: 'Raipur Division',
  [norm('balodabzar')]: 'Raipur Division',
  [norm('balodabazarbhatapara')]: 'Raipur Division',
  [norm('gariaband')]: 'Raipur Division',
  [norm('gariyaband')]: 'Raipur Division',
  [norm('mahasamund')]: 'Raipur Division',
  [norm('dhamtari')]: 'Raipur Division',

  // Bastar Division
  [norm('kanker')]: 'Bastar Division',
  [norm('uttarbastarkanker')]: 'Bastar Division',
  [norm('kondagaon')]: 'Bastar Division',
  [norm('narayanpur')]: 'Bastar Division',
  [norm('bastar')]: 'Bastar Division',
  [norm('baster')]: 'Bastar Division',
  [norm('dantewada')]: 'Bastar Division',
  [norm('dakshinbastardantewada')]: 'Bastar Division',
  [norm('bijapur')]: 'Bastar Division',
  [norm('sukma')]: 'Bastar Division',
};

const DISTRICT_DISPLAY_NAMES = {
  [norm('gourela pendra marvahi')]: 'G.P.M.',
  [norm('gaurelapendramarwahi')]: 'G.P.M.',
  [norm('gaurela')]: 'G.P.M.',
  [norm('khairagarh chuikhadan gandai')]: 'Khairagarh',
  [norm('khairagarhchuikhadangandai')]: 'Khairagarh',
  [norm('khairagarh')]: 'Khairagarh',
  [norm('mohla manpur chowki')]: 'M.M. Chowki',
  [norm('mohlamanpurambagarhchowki')]: 'M.M. Chowki',
  [norm('mohlamanpur')]: 'M.M. Chowki',
  [norm('manendragarhchirmiribharatpur')]: 'Manendragarh',
  [norm('manendragarh')]: 'Manendragarh',
  [norm('sarangarhbilaigarh')]: 'Sarangarh',
  [norm('sarangarh')]: 'Sarangarh',
  [norm('balodabazarbhatapara')]: 'Baloda Bazar',
  [norm('balodabazar')]: 'Baloda Bazar',
  [norm('balodabzar')]: 'Baloda Bazar',
  [norm('janjgirchampa')]: 'Janjgir',
  [norm('janjgir')]: 'Janjgir',
  [norm('kabirdham')]: 'Kawardha',
  [norm('korea')]: 'Koriya',
  [norm('uttarbastarkanker')]: 'Kanker',
  [norm('dakshinbastardantewada')]: 'Dantewada',
};

export default function StateHeatmapMap({
  districtData = [],
  selectedDistrict = 'ALL',
  onSelectDistrict = () => {},
  loading = false,
  showRankingsAtBottom = false,
  compact = false, // home screen: map only, fits beside the KPI cards
}) {
  const [geoFeatures, setGeoFeatures] = useState([]);
  const [metricMode, setMetricMode] = useState('avg_score'); // 'avg_score', 'pass_rate', 'high_achievers', 'remedial'
  const [hoveredDist, setHoveredDist] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [zoomLevel, setZoomLevel] = useState(1);
  const [searchFilter, setSearchFilter] = useState('');
  const mapCanvasRef = useRef(null);

  // 1. Load GeoJSON
  useEffect(() => {
    async function loadGeo() {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}chhattisgarh_districts.json`);
        const data = await res.json();
        if (data && data.features) {
          setGeoFeatures(data.features);
        }
      } catch (err) {
        console.error('Failed to load Chhattisgarh GeoJSON:', err);
      }
    }
    loadGeo();
  }, []);

  const updateTooltipPos = (e) => {
    if (mapCanvasRef.current) {
      const rect = mapCanvasRef.current.getBoundingClientRect();
      setTooltipPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    } else {
      setTooltipPos({ x: e.clientX, y: e.clientY });
    }
  };

  // Lookup map for district metrics
  const statsMap = useMemo(() => {
    const map = {};
    districtData.forEach(d => {
      const k = norm(d.district_name);
      map[k] = d;
      if (ALIAS_MAP[k]) map[ALIAS_MAP[k]] = d;
      if (d.district_cd) map[`cd_${d.district_cd}`] = d;
      if (d.district_id) map[`id_${d.district_id}`] = d;
    });
    return map;
  }, [districtData]);

  // Color logic based on active metric. Same style as the Attendance (VSK)
  // state map (light flat fill, border + pin in the tier's strong colour,
  // strong colour on hover) but Shiksha's own palette: teal > lime > peach > rose.
  const TIER = {
    excellent: { fill: '#99F6E4', stroke: '#0F766E', hoverFill: '#14B8A6', textFill: '#134E4A', chipBg: '#F0FDFA', chipText: '#0F766E' },
    good:      { fill: '#E2F5C4', stroke: '#4D7C0F', hoverFill: '#A3E635', textFill: '#365314', chipBg: '#F7FEE7', chipText: '#4D7C0F' },
    average:   { fill: '#FFE4CC', stroke: '#C2410C', hoverFill: '#FB923C', textFill: '#7C2D12', chipBg: '#FFF7ED', chipText: '#C2410C' },
    low:       { fill: '#FFDDE4', stroke: '#BE123C', hoverFill: '#FB7185', textFill: '#881337', chipBg: '#FFF1F2', chipText: '#BE123C' },
    indigo:    { fill: '#E0E7FF', stroke: '#4F46E5', hoverFill: '#818CF8', textFill: '#312E81', chipBg: '#EEF2FF', chipText: '#4F46E5' },
    none:      { fill: '#E2E8F0', stroke: '#94A3B8', hoverFill: '#CBD5E1', textFill: '#475569', chipBg: '#F1F5F9', chipText: '#64748B' },
  };
  const tierInfo = (key, valText, valNum, tier, fill) => {
    const t = TIER[key];
    const f = fill || t.fill;
    return { ...t, fill: f, hoverFill: mix(f, '#0b3b3c', 0.18), rawFill: t.stroke, valText, valNum, tier };
  };
  const metric = METRICS[metricMode];
  const palette = PALETTES[metric.palette];
  // Five equal-sized groups of reporting districts for the active metric.
  const breaks = useMemo(() => quintileBreaks(
    districtData.filter((d) => Number(d.evaluated_students) > 0).map((d) => Number(d[metric.field]) || 0),
  ), [districtData, metric.field]);
  // Solid colour of the class; the polygon itself is painted with its gradient.
  const fillFor = (value) => palette[classOf(value, breaks)][0];

  const getDistrictColor = (stats) => {
    if (!stats || !stats.evaluated_students || Number(stats.evaluated_students) === 0) {
      return tierInfo('none', 'No Data', 0, 'Unreported');
    }

    if (metricMode === 'avg_score') {
      const score = Number(stats.avg_score_pct || 0);
      const v = `${score}%`;
      const f = fillFor(score);
      if (score >= 70) return tierInfo('excellent', v, score, 'Excellent', f);
      if (score >= 60) return tierInfo('good', v, score, 'Good', f);
      if (score >= 50) return tierInfo('average', v, score, 'Average', f);
      return tierInfo('low', v, score, 'Priority Support', f);
    }

    if (metricMode === 'pass_rate') {
      const pass = Number(stats.pass_rate_pct || 0);
      const v = `${pass}%`;
      const f = fillFor(pass);
      if (pass >= 85) return tierInfo('excellent', v, pass, 'High Pass', f);
      if (pass >= 70) return tierInfo('good', v, pass, 'Moderate Pass', f);
      return tierInfo('low', v, pass, 'Low Pass', f);
    }

    if (metricMode === 'high_achievers') {
      const ha = Number(stats.high_achievers || 0);
      return tierInfo('indigo', ha.toLocaleString(), ha, 'High Achievers', fillFor(ha));
    }

    const rem = Number(stats.remedial_students || 0);
    return tierInfo(rem > 50 ? 'low' : 'average', rem.toLocaleString(), rem, 'Remedial Cohort', fillFor(rem));
  };

  const selectedDistObj = useMemo(() => {
    if (!selectedDistrict || selectedDistrict === 'ALL') return null;
    return districtData.find(d =>
      String(d.district_name).toLowerCase() === String(selectedDistrict).toLowerCase() ||
      String(d.district_cd) === String(selectedDistrict)
    ) || null;
  }, [selectedDistrict, districtData]);

  const sortedLeaderboard = useMemo(() => {
    let list = [...districtData];
    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase();
      list = list.filter(d => (d.district_name || '').toLowerCase().includes(q));
    }
    return list.sort((a, b) => (Number(b.avg_score_pct) || 0) - (Number(a.avg_score_pct) || 0));
  }, [districtData, searchFilter]);

  // Active dossier displayed in the Inspector sidebar:
  // Shows hovered district if cursor is on one, or the currently selected district, or null for Statewide overview.
  const activeInspectorData = useMemo(() => {
    if (hoveredDist?.stats) return hoveredDist.stats;
    if (selectedDistObj) return selectedDistObj;
    return null;
  }, [hoveredDist, selectedDistObj]);

  const mapWidth = 560;
  const mapHeight = 650;
  // two maps can be on one page, so gradient ids must be unique per map
  const gradientId = `cg-class-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  // Paths and label anchors: pure geometry, computed once per file load.
  const shapes = useMemo(() => buildShapes(geoFeatures, mapWidth, mapHeight), [geoFeatures]);

  // One row per district: its stats and colour.
  const districts = useMemo(() => geoFeatures.map((feat, idx) => {
    const geoCd = String(feat.properties?.dist_id || feat.properties?.udise_code || feat.properties?.dt_code || '');
    const rawName = feat.properties?.District_N || feat.properties?.name || feat.properties?.PMP || `District ${idx}`;
    const distId = feat.properties?.dist_id || idx;
    const candidates = [
      geoCd ? `cd_${geoCd}` : null,
      norm(feat.properties?.PMP),
      norm(feat.properties?.name),
      norm(feat.properties?.District_N),
      norm(rawName),
    ];
    let stats = null;
    for (const c of candidates) {
      if (!c) continue;
      stats = statsMap[c] || statsMap[ALIAS_MAP[c]];
      if (stats) break;
    }
    if (!stats) stats = statsMap[`id_${distId}`];
    const cKey = norm(stats?.district_name || rawName);
    const shortName = DISTRICT_DISPLAY_NAMES[norm(rawName)] || DISTRICT_DISPLAY_NAMES[cKey]
      || String(stats?.district_name || rawName).toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
    return { idx, geoCd, rawName, stats, cKey, shortName, colorInfo: getDistrictColor(stats), ...shapes[idx] };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [geoFeatures, shapes, statsMap, metricMode, breaks]);

  // Names placed so that no two overlap.
  const labels = useMemo(() => placeLabels(
    districts.map((d) => ({ idx: d.idx, name: d.shortName, ax: d.ax, ay: d.ay, fs: labelFontSize(d.room) })),
    mapWidth, mapHeight,
  ), [districts]);

  const isSelectedDist = (d) => !!selectedDistObj && (
    String(selectedDistObj.district_cd) === String(d.geoCd) ||
    norm(selectedDistObj.district_name) === d.cKey ||
    norm(selectedDistObj.district_name) === norm(geoFeatures[d.idx]?.properties?.name)
  );

  return (
    <Card
      elevation={0}
      className={compact ? 'sdx-map-compact' : undefined}
      sx={{
        p: compact ? { xs: 1.25, sm: 1.5 } : { xs: 1.75, sm: 2.75 },
        mb: compact ? 0 : 3,
        height: compact ? '100%' : undefined,
        display: compact ? 'flex' : undefined,
        flexDirection: compact ? 'column' : undefined,
        borderRadius: compact ? '20px' : 1.5,
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04), 0 10px 24px -5px rgba(15, 23, 42, 0.04)',
      }}
    >
      {/* ── Top Header & Command Controls ── */}
      <Box sx={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        mb: compact ? 1 : 2.5,
        gap: compact ? 1 : 2,
        pb: compact ? 1 : 2,
        borderBottom: '1px solid #f1f5f9',
      }}>
        {/* Left: Branding & Status */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: compact ? 34 : 44, height: compact ? 34 : 44, borderRadius: 1.5, flexShrink: 0,
            background: 'linear-gradient(135deg, #0b3b3c 0%, #138a7e 100%)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#ffffff', boxShadow: '0 4px 14px rgba(13, 95, 88, 0.28)'
          }}>
            <Compass size={compact ? 19 : 24} />
          </Box>
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
              <Typography
                onClick={() => onSelectDistrict('ALL')}
                sx={{
                  fontWeight: 900,
                  fontSize: compact ? { xs: '0.95rem', sm: '1rem' } : { xs: '1.05rem', sm: '1.2rem' },
                  lineHeight: 1.25,
                  color: selectedDistObj ? '#0d5f58' : '#0f172a',
                  cursor: 'pointer',
                  fontFamily: '"Plus Jakarta Sans", sans-serif',
                  letterSpacing: '-0.02em',
                  '&:hover': { color: '#0a4f49' }
                }}
              >
                District performance map
              </Typography>
              {selectedDistObj && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <ChevronRight size={16} color="#94a3b8" />
                  <Chip
                    label={titleCase(selectedDistObj.district_name)}
                    size="small"
                    onDelete={() => onSelectDistrict('ALL')}
                    sx={{
                      background: '#e3f3f0',
                      color: '#0d5f58',
                      fontWeight: 800,
                      fontSize: '0.74rem',
                      height: 24,
                      border: '1px solid #bfe0d9',
                    }}
                  />
                </Box>
              )}
            </Box>
            <Typography sx={{ fontSize: compact ? '0.72rem' : '0.78rem', color: '#5b6b69', fontWeight: 500, lineHeight: 1.35, mt: 0.2 }}>
              Click a district to filter the whole dashboard.
            </Typography>
          </Box>
        </Box>

        {/* Right: Modern Segmented Metric Mode Switcher */}
        <Box sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          p: 0.5,
          background: '#f8fafc',
          borderRadius: 2,
          border: '1px solid #e2e8f0',
          flexWrap: 'wrap'
        }}>
          {[
            { id: 'avg_score', short: 'Avg score', label: 'Average Score', icon: <BarChart2 size={13} /> },
            { id: 'pass_rate', short: 'Pass %', label: 'Pass Rate %', icon: <CheckCircle2 size={13} /> },
            { id: 'high_achievers', short: '≥70%', label: 'High Achievers (≥70%)', icon: <Award size={13} /> },
            { id: 'remedial', short: '<40%', label: 'Remedial (<40%)', icon: <AlertTriangle size={13} /> },
          ].map(btn => {
            const active = metricMode === btn.id;
            return (
              <Button
                key={btn.id}
                size="small"
                onClick={() => setMetricMode(btn.id)}
                startIcon={btn.icon}
                sx={{
                  textTransform: 'none',
                  borderRadius: 1.5,
                  fontSize: '0.72rem',
                  fontWeight: active ? 800 : 600,
                  py: compact ? 0.4 : 0.6,
                  px: compact ? 1.1 : 1.3,
                  background: active ? '#ffffff' : 'transparent',
                  color: active ? '#0d5f58' : '#64748b',
                  boxShadow: active ? '0 2px 6px rgba(15, 23, 42, 0.08)' : 'none',
                  border: active ? '1px solid #e2e8f0' : '1px solid transparent',
                  '&:hover': {
                    background: active ? '#ffffff' : '#f1f5f9',
                    color: '#0f172a',
                  }
                }}
                title={btn.label}
              >
                {compact ? btn.short : btn.label}
              </Button>
            );
          })}

          {selectedDistrict !== 'ALL' && (
            <Button
              size="small"
              onClick={() => onSelectDistrict('ALL')}
              startIcon={<RotateCcw size={12} />}
              sx={{
                textTransform: 'none',
                borderRadius: 1.5,
                fontSize: '0.72rem',
                fontWeight: 700,
                py: 0.6,
                px: 1.2,
                color: '#0d5f58',
                background: '#e3f3f0',
                border: '1px solid #bfe0d9',
                '&:hover': { background: '#bfe0d9' }
              }}
            >
              Reset to State
            </Button>
          )}
        </Box>
      </Box>

      {/* ── Main GIS Cockpit: 2-Column Responsive Layout ── */}
      <Box sx={{
        display: 'grid',
        gridTemplateColumns: compact
          ? { xs: '1fr', xl: 'minmax(0, 1fr) 300px' }
          : { xs: '1fr', lg: '1fr 380px', xl: '1fr 420px' },
        flex: compact ? 1 : undefined,
        gridTemplateRows: compact ? 'minmax(0, 1fr)' : undefined,
        minHeight: 0,
        gap: compact ? 1.5 : 2.5,
        alignItems: 'stretch',
        width: '100%',
      }}>

        {/* ── Column 1: Interactive SVG Cartography Canvas ── */}
        <Box
          ref={mapCanvasRef}
          className={compact ? 'sdx-map-canvas' : undefined}
          sx={{
            position: 'relative',
            borderRadius: 1.5,
            p: { xs: 1, sm: 2 },
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'radial-gradient(110% 85% at 50% 40%, #ffffff 0%, #f7fbfa 50%, #eaf3f1 100%)',
            border: '1px solid #e2e8f0',
            boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.02)',
            minHeight: compact ? { xs: 420, lg: 0 } : { xs: 480, md: 580, lg: 640 },
            height: compact ? '100%' : undefined,
            width: '100%',
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          {/* Top-Right: Zoom & Pan HUD Controls */}
          <Box sx={{
            position: 'absolute', top: 14, right: 16, zIndex: 10,
            display: 'flex', alignItems: 'center', gap: 0.5,
            background: 'rgba(255, 255, 255, 0.94)',
            backdropFilter: 'blur(8px)',
            border: '1px solid #e2e8f0',
            borderRadius: 1.5,
            p: 0.4,
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)'
          }}>
            <Tooltip title="Zoom In (Inspect Central Hubs)">
              <IconButton
                size="small"
                onClick={() => setZoomLevel(z => Math.min(Number((z + 0.35).toFixed(2)), 2.2))}
                sx={{ p: 0.5, color: '#334155', '&:hover': { background: '#f1f5f9' } }}
              >
                <ZoomIn size={15} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Zoom Out">
              <IconButton
                size="small"
                onClick={() => setZoomLevel(z => Math.max(Number((z - 0.35).toFixed(2)), 1))}
                sx={{ p: 0.5, color: '#334155', '&:hover': { background: '#f1f5f9' } }}
              >
                <ZoomOut size={15} />
              </IconButton>
            </Tooltip>
            {zoomLevel > 1 && (
              <Tooltip title="Reset View">
                <IconButton
                  size="small"
                  onClick={() => setZoomLevel(1)}
                  sx={{ p: 0.5, color: '#0d5f58', '&:hover': { background: '#f1f5f9' } }}
                >
                  <RotateCcw size={14} />
                </IconButton>
              </Tooltip>
            )}
          </Box>

          {/* Telemetry Updating Loader */}
          {loading && (
            <Box sx={{
              position: 'absolute', top: 54, right: 16, zIndex: 10,
              background: 'rgba(255,255,255,0.95)', backdropFilter: 'blur(8px)',
              px: 1.5, py: 0.5, borderRadius: 1.5, border: '1px solid #bfe0d9',
              display: 'flex', alignItems: 'center', gap: 1, fontSize: '0.72rem', fontWeight: 800, color: '#0d5f58',
              boxShadow: '0 2px 8px rgba(13, 95, 88, 0.15)'
            }}>
              <Activity size={14} className="spin" /> Syncing GIS Telemetry...
            </Box>
          )}

          {/* The High-Precision Vector Map SVG */}
          <svg
            width={mapWidth}
            height={mapHeight}
            viewBox={`0 0 ${mapWidth} ${mapHeight}`}
            style={{
              width: '100%',
              height: compact ? '100%' : 'auto',
              maxHeight: compact ? '100%' : '640px',
              display: 'block',
            }}
          >
            <defs>
              {/* Subtle High-Tech Blueprint Dots Grid */}
              <pattern id="gis-grid-pattern" width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#e2e8f0" strokeWidth="0.6" strokeDasharray="2 3" />
                <circle cx="0" cy="0" r="0.9" fill="#cbd5e1" />
              </pattern>

              {/* 3D Relief Elevation Shadow for the Entire State */}
              <filter id="cg-relief-shadow" x="-15%" y="-15%" width="130%" height="130%">
                <feDropShadow dx="0" dy="16" stdDeviation="14" floodColor="#0b3b3c" floodOpacity="0.28" />
                <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.1" />
              </filter>

              {/* One gradient per class, light to deep like the KPI cards */}
              {palette.map(([deep, light], i) => (
                <linearGradient key={deep} id={`${gradientId}-${i}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={light} />
                  <stop offset="100%" stopColor={deep} />
                </linearGradient>
              ))}

              {/* Hover Glow Filter */}
              <filter id="cg-hover-glow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#0d5f58" floodOpacity="0.3" />
              </filter>

            </defs>


            {/* Inner Map Group (Scalable with Zoom) */}
            <g
              transform={`scale(${zoomLevel})`}
              style={{
                transformOrigin: '280px 325px',
                transition: 'transform 0.3s cubic-bezier(0.2, 0, 0, 1)'
              }}
            >
              {/* Layer 0: the state as a raised slab, like the sign-in map: a soft
                  shadow on the ground, then a deep-teal side wall built from the
                  outline stepped downwards. */}
              <g filter="url(#cg-relief-shadow)">
                {shapes.map((sh, idx) => (
                  <path key={`wall-${idx}`} d={sh.d} transform="translate(0 10)" fill="#0b4f4a" stroke="#0b4f4a" strokeWidth="2.2" strokeLinejoin="round" />
                ))}
              </g>
              {[7, 4].map((dy) => (
                <g key={`step-${dy}`} aria-hidden="true">
                  {shapes.map((sh, idx) => (
                    <path key={`step-${dy}-${idx}`} d={sh.d} transform={`translate(0 ${dy})`} fill={dy === 7 ? '#0f625b' : '#13766d'} stroke={dy === 7 ? '#0f625b' : '#13766d'} strokeWidth="2.2" strokeLinejoin="round" />
                  ))}
                </g>
              ))}

              {/* Layer 1: district polygons. No text here, so a polygon drawn later can never cover a name. */}
              {districts.map((d) => {
                const isSelected = isSelectedDist(d);
                const isHovered = hoveredDist && hoveredDist.rawName === d.rawName;
                const classIdx = palette.findIndex(([deep]) => deep === d.colorInfo.fill);
                let fillVal = classIdx >= 0 ? `url(#${gradientId}-${classIdx})` : d.colorInfo.fill;
                let strokeVal = 'rgba(255,255,255,0.95)';
                let strokeW = 1.1;
                let filterVal = 'none';
                let lift;
                if (isSelected) {
                  fillVal = '#0b3b3c';
                  strokeVal = '#ffffff';
                  strokeW = 2.6;
                  lift = 'translate(0 -4)';
                } else if (isHovered) {
                  fillVal = d.colorInfo.hoverFill;
                  strokeVal = '#ffffff';
                  strokeW = 2;
                  filterVal = 'url(#cg-hover-glow)';
                  lift = 'translate(0 -4)';
                }
                return (
                  <path
                    key={d.idx}
                    d={d.d}
                    fill={fillVal}
                    stroke={strokeVal}
                    strokeWidth={strokeW}
                    strokeLinejoin="round"
                    filter={filterVal}
                    transform={lift}
                    style={{ cursor: 'pointer', transition: 'fill 0.18s ease' }}
                    onClick={() => onSelectDistrict(d.stats?.district_name || d.rawName)}
                    onMouseEnter={(e) => {
                      setHoveredDist({ rawName: d.rawName, stats: d.stats, colorInfo: d.colorInfo });
                      updateTooltipPos(e);
                    }}
                    onMouseMove={updateTooltipPos}
                    onMouseLeave={() => setHoveredDist(null)}
                  />
                );
              })}

              {/* Layer 2: names, drawn after every polygon and nudged apart */}
              <g style={{ pointerEvents: 'none' }}>
                {labels.map((l) => {
                  const d = districts[l.idx];
                  const isSelected = isSelectedDist(d);
                  const isHovered = hoveredDist && hoveredDist.rawName === d.rawName;
                  return (
                    <g key={l.idx}>
                      {l.moved && (
                        <>
                          <line x1={l.ax} y1={l.ay} x2={l.x} y2={l.y} stroke="#0f172a" strokeWidth={0.8} strokeOpacity={0.55} />
                          <circle cx={l.ax} cy={l.ay} r={1.7} fill="#0f172a" fillOpacity={0.65} />
                        </>
                      )}
                      {isSelected && (
                        <circle cx={l.ax} cy={l.ay} r={8} fill="none" stroke="#ffffff" strokeWidth={1.8}>
                          <animate attributeName="r" values="5;14;5" dur="2s" repeatCount="indefinite" />
                          <animate attributeName="opacity" values="0.9;0.1;0.9" dur="2s" repeatCount="indefinite" />
                        </circle>
                      )}
                      <text
                        x={l.x}
                        y={l.y}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={isSelected || d.colorInfo.tier !== 'Unreported' ? '#ffffff' : '#0b3b3c'}
                        fontSize={`${l.fs + (isHovered || isSelected ? 0.8 : 0)}px`}
                        fontWeight={isHovered || isSelected ? 800 : 700}
                        style={{
                          fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                          paintOrder: 'stroke fill',
                          stroke: isSelected ? '#0f172a' : d.colorInfo.tier !== 'Unreported' ? 'rgba(15,23,42,0.5)' : 'rgba(255,255,255,0.85)',
                          strokeWidth: isSelected ? '3.2px' : '2.6px',
                          strokeLinejoin: 'round',
                        }}
                      >
                        {l.name}
                      </text>
                    </g>
                  );
                })}
              </g>
            </g>
          </svg>

          {/* Bottom-Right: legend, one swatch per class with its value range */}
          {breaks.length > 0 && (() => {
            const fmt = (v) => (metric.pct ? `${Math.round(v)}%` : Math.round(v).toLocaleString('en-IN'));
            const ranges = palette.map((_, i) => (
              i === 0 ? `< ${fmt(breaks[0])}` : i === palette.length - 1 ? `${fmt(breaks[i - 1])}+` : `${fmt(breaks[i - 1])}–${fmt(breaks[i])}`
            ));
            return (
              <Box sx={{
                position: 'absolute', bottom: 14, right: 16, zIndex: 5,
                background: 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(8px)',
                px: 1.4, py: 0.9, borderRadius: '14px',
                border: '1px solid #e2e8f0',
                display: { xs: 'none', sm: 'flex' },
                flexDirection: 'column', gap: 0.6,
                boxShadow: '0 8px 20px -12px rgba(30, 27, 75, 0.35)'
              }}>
                <Typography sx={{ fontSize: '0.62rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {metric.title}
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.5 }}>
                  {palette.map(([deep, light], i) => (
                    <Box key={deep} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.35, minWidth: 44 }}>
                      <Box sx={{ width: '100%', height: 10, borderRadius: '4px', background: `linear-gradient(135deg, ${light}, ${deep})`, border: '1px solid rgba(15,23,42,0.06)' }} />
                      <Typography sx={{ fontSize: '0.58rem', fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>{ranges[i]}</Typography>
                    </Box>
                  ))}
                </Box>
              </Box>
            );
          })()}

          {/* ── Interactive Cursor Hover Tooltip HUD ── */}
          {hoveredDist && (
            <Box
              sx={{
                position: 'absolute',
                left: Math.min(tooltipPos.x + 16, (mapCanvasRef.current?.clientWidth || 500) - 230),
                top: Math.max(tooltipPos.y - 70, 14),
                zIndex: 999,
                background: 'rgba(255, 255, 255, 0.96)',
                backdropFilter: 'blur(16px)',
                p: 1.6,
                borderRadius: 1.5,
                border: `1.5px solid ${hoveredDist.colorInfo.stroke}`,
                boxShadow: '0 16px 36px -4px rgba(15, 23, 42, 0.18), 0 4px 12px rgba(15, 23, 42, 0.08)',
                pointerEvents: 'none',
                minWidth: 210,
              }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75 }}>
                <Typography sx={{ fontWeight: 900, fontSize: '0.88rem', color: '#0f172a' }}>
                  {titleCase(hoveredDist.stats?.district_name || hoveredDist.rawName)}
                </Typography>
                <Chip
                  label={hoveredDist.colorInfo.tier}
                  size="small"
                  sx={{
                    height: 20, fontSize: '0.64rem', fontWeight: 800,
                    background: hoveredDist.colorInfo.chipBg,
                    color: hoveredDist.colorInfo.chipText,
                  }}
                />
              </Box>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.45, fontSize: '0.74rem' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography sx={{ color: '#64748b', fontSize: '0.73rem' }}>Average Score:</Typography>
                  <Typography sx={{ fontWeight: 900, color: hoveredDist.colorInfo.stroke, fontSize: '0.82rem' }}>
                    {hoveredDist.stats?.avg_score_pct ? `${hoveredDist.stats.avg_score_pct}%` : 'Unreported'}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography sx={{ color: '#64748b', fontSize: '0.73rem' }}>Pass Rate %:</Typography>
                  <Typography sx={{ fontWeight: 800, color: '#0f172a', fontSize: '0.74rem' }}>
                    {hoveredDist.stats?.pass_rate_pct ? `${hoveredDist.stats.pass_rate_pct}%` : '0%'}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography sx={{ color: '#64748b', fontSize: '0.73rem' }}>Evaluated Cohort:</Typography>
                  <Typography sx={{ fontWeight: 800, color: '#0f172a', fontSize: '0.74rem' }}>
                    {Number(hoveredDist.stats?.evaluated_students || 0).toLocaleString()} students
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography sx={{ color: '#64748b', fontSize: '0.73rem' }}>Remedial Needs:</Typography>
                  <Typography sx={{ fontWeight: 800, color: '#ef4444', fontSize: '0.74rem' }}>
                    {Number(hoveredDist.stats?.remedial_students || 0).toLocaleString()}
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ mt: 1, pt: 0.75, borderTop: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <Target size={11} color="#0d5f58" />
                <Typography sx={{ fontSize: '0.64rem', color: '#0d5f58', fontWeight: 700 }}>
                  Click to filter the dashboard
                </Typography>
              </Box>
            </Box>
          )}
        </Box>

        {/* ── Column 2: GIS Telemetry & District Intelligence Dossier ──
             compact (home): only on wide screens, scrolling inside its own box */}
        <Box className={compact ? 'sdx-map-rail' : undefined} sx={{
          background: '#ffffff',
          borderRadius: compact ? '16px' : 1.5,
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.03)',
          p: { xs: 2, sm: 2.25 },
          minHeight: 0,
          overflowY: compact ? 'auto' : undefined,
          display: compact ? { xs: 'none', xl: 'flex' } : 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}>
          {activeInspectorData ? (
            /* Mode A: Focused District Dossier */
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {/* Dossier Header */}
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
                  <Chip
                    label={DISTRICT_DIVISIONS[norm(activeInspectorData.district_name)] || 'Chhattisgarh'}
                    size="small"
                    sx={{
                      height: 22,
                      fontSize: '0.64rem',
                      fontWeight: 800,
                      background: '#f1f5f9',
                      color: '#475569',
                      letterSpacing: '0.04em'
                    }}
                  />
                  <Chip
                    label={`Rank #${sortedLeaderboard.findIndex(d => norm(d.district_name) === norm(activeInspectorData.district_name)) + 1} of 33`}
                    size="small"
                    sx={{
                      height: 22,
                      fontSize: '0.65rem',
                      fontWeight: 800,
                      background: '#fef3c7',
                      color: '#b45309',
                      border: '1px solid #fcd34d',
                    }}
                  />
                </Box>
                <Typography sx={{
                  fontWeight: 900,
                  fontSize: '1.45rem',
                  color: '#0f172a',
                  lineHeight: 1.2,
                  fontFamily: '"Plus Jakarta Sans", sans-serif'
                }}>
                  {titleCase(activeInspectorData.district_name)}
                </Typography>
                <Typography sx={{ color: '#64748b', fontSize: '0.74rem', mt: 0.3 }}>
                  District code {activeInspectorData.district_cd || '—'}
                </Typography>
              </Box>

              {/* Primary Score Hero Card */}
              <Box sx={{
                p: 2,
                borderRadius: 1.5,
                background: 'linear-gradient(135deg, rgba(13, 95, 88, 0.08) 0%, rgba(13, 95, 88, 0.02) 100%)',
                border: '1px solid rgba(13, 95, 88, 0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}>
                <Box>
                  <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, color: '#0d5f58', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Average Academic Score
                  </Typography>
                  <Typography sx={{ fontSize: '2rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>
                    {activeInspectorData.avg_score_pct || 0}%
                  </Typography>
                  <Typography sx={{ fontSize: '0.72rem', color: '#64748b', mt: 0.3 }}>
                    Pass Rate: <strong>{activeInspectorData.pass_rate_pct || 0}%</strong>
                  </Typography>
                </Box>
                <Box sx={{
                  width: 52, height: 52, borderRadius: 1.5,
                  background: Number(activeInspectorData.avg_score_pct || 0) >= 70 ? '#ecfdf5' : '#eef7f5',
                  border: `1.5px solid ${Number(activeInspectorData.avg_score_pct || 0) >= 70 ? '#a7f3d0' : '#bfe0d9'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: Number(activeInspectorData.avg_score_pct || 0) >= 70 ? '#059669' : '#0d5f58'
                }}>
                  <Award size={28} />
                </Box>
              </Box>

              {/* 4-Card District Vitals Grid */}
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.25 }}>
                <Box sx={{ p: 1.4, borderRadius: 1.5, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <Typography sx={{ fontSize: '0.67rem', fontWeight: 700, color: '#64748b' }}>Evaluated Students</Typography>
                  <Typography sx={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>
                    {(activeInspectorData.evaluated_students || 0).toLocaleString()}
                  </Typography>
                </Box>

                <Box sx={{ p: 1.4, borderRadius: 1.5, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <Typography sx={{ fontSize: '0.67rem', fontWeight: 700, color: '#64748b' }}>Pass Rate (≥40%)</Typography>
                  <Typography sx={{ fontSize: '1.05rem', fontWeight: 900, color: '#059669' }}>
                    {activeInspectorData.pass_rate_pct || 0}%
                  </Typography>
                </Box>

                <Box sx={{ p: 1.4, borderRadius: 1.5, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <Typography sx={{ fontSize: '0.67rem', fontWeight: 700, color: '#64748b' }}>High Achievers (≥70%)</Typography>
                  <Typography sx={{ fontSize: '1.05rem', fontWeight: 900, color: '#0d5f58' }}>
                    {(activeInspectorData.high_achievers || 0).toLocaleString()}
                  </Typography>
                </Box>

                <Box sx={{ p: 1.4, borderRadius: 1.5, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <Typography sx={{ fontSize: '0.67rem', fontWeight: 700, color: '#64748b' }}>Remedial Cohort</Typography>
                  <Typography sx={{ fontSize: '1.05rem', fontWeight: 900, color: '#ef4444' }}>
                    {(activeInspectorData.remedial_students || 0).toLocaleString()}
                  </Typography>
                </Box>
              </Box>

              {/* Action Buttons */}
              <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                {selectedDistrict && norm(selectedDistrict) === norm(activeInspectorData.district_name) ? (
                  <Button
                    fullWidth
                    variant="outlined"
                    color="inherit"
                    onClick={() => onSelectDistrict('ALL')}
                    startIcon={<X size={14} />}
                    sx={{
                      borderRadius: 1.5,
                      textTransform: 'none',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      py: 0.85,
                      borderColor: '#cbd5e1',
                    }}
                  >
                    Clear the district filter
                  </Button>
                ) : (
                  <Button
                    fullWidth
                    variant="contained"
                    onClick={() => onSelectDistrict(activeInspectorData.district_name)}
                    startIcon={<Filter size={14} />}
                    sx={{
                      borderRadius: 1.5,
                      textTransform: 'none',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      py: 0.85,
                      background: 'linear-gradient(135deg, #0f172a 0%, #0d5f58 100%)',
                      boxShadow: '0 4px 12px rgba(13, 95, 88, 0.28)',
                      '&:hover': {
                        background: 'linear-gradient(135deg, #0d5f58 0%, #0a4f49 100%)',
                      }
                    }}
                  >
                    Filter the dashboard to {titleCase(activeInspectorData.district_name)}
                  </Button>
                )}
              </Box>
            </Box>
          ) : (
            /* Mode B: Statewide Executive Intelligence Overview */
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '1.08rem', color: '#0d1f1e', lineHeight: 1.25 }}>
                  Districts at a glance
                </Typography>
                <Typography sx={{ color: '#5b6b69', fontSize: '0.76rem', mt: 0.3 }}>
                  Point at a district on the map to see its numbers here.
                </Typography>
              </Box>

              {/* 🥇 Top 3 Performing Districts */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: '#0d1f1e' }}>
                    Highest average score
                  </Typography>
                </Box>

                {sortedLeaderboard.slice(0, 3).map((d, i) => (
                  <Box
                    key={d.district_cd || i}
                    onClick={() => onSelectDistrict(d.district_name)}
                    sx={{
                      p: 1.1,
                      borderRadius: 1.5,
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      '&:hover': {
                        background: '#eef7f5',
                        borderColor: '#bfe0d9',
                        transform: 'translateX(2px)'
                      }
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Box sx={{
                        width: 24, height: 24, borderRadius: 1.2,
                        background: i === 0 ? '#fef3c7' : i === 1 ? '#f1f5f9' : '#ffedd5',
                        color: i === 0 ? '#b45309' : i === 1 ? '#475569' : '#c2410c',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '0.72rem', fontWeight: 900
                      }}>
                        #{i + 1}
                      </Box>
                      <Box>
                        <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a' }}>
                          {titleCase(d.district_name)}
                        </Typography>
                        <Typography sx={{ fontSize: '0.66rem', color: '#64748b' }}>
                          Pass: {d.pass_rate_pct || 0}% · Cohort: {(d.evaluated_students || 0).toLocaleString()}
                        </Typography>
                      </Box>
                    </Box>
                    <Chip
                      label={`${d.avg_score_pct || 0}%`}
                      size="small"
                      sx={{
                        height: 22,
                        fontSize: '0.72rem',
                        fontWeight: 900,
                        background: '#ecfdf5',
                        color: '#059669',
                        border: '1px solid #a7f3d0'
                      }}
                    />
                  </Box>
                ))}
              </Box>

              {/* ⚠️ Priority Support Districts */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: '#9f1239' }}>
                    Need the most support
                  </Typography>
                </Box>

                {sortedLeaderboard.slice(-3).reverse().map((d, i) => (
                  <Box
                    key={d.district_cd || i}
                    onClick={() => onSelectDistrict(d.district_name)}
                    sx={{
                      p: 1.1,
                      borderRadius: 1.5,
                      background: '#fff1f2',
                      border: '1px solid #fecdd3',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      '&:hover': {
                        background: '#ffe4e6',
                        transform: 'translateX(2px)'
                      }
                    }}
                  >
                    <Box>
                      <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#9f1239' }}>
                        {titleCase(d.district_name)}
                      </Typography>
                      <Typography sx={{ fontSize: '0.66rem', color: '#be123c' }}>
                        {(d.remedial_students || 0).toLocaleString()} remedial students
                      </Typography>
                    </Box>
                    <Chip
                      label={`${d.avg_score_pct || 0}%`}
                      size="small"
                      sx={{
                        height: 22,
                        fontSize: '0.72rem',
                        fontWeight: 900,
                        background: '#fef2f2',
                        color: '#dc2626',
                        border: '1px solid #fecaca'
                      }}
                    />
                  </Box>
                ))}
              </Box>

              {/* Instant Search Bar */}
              <Box sx={{ mt: 0.5 }}>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Find a district"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Search size={14} color="#94a3b8" />
                      </InputAdornment>
                    ),
                  }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 1.5,
                      fontSize: '0.78rem',
                      background: '#f8fafc',
                    }
                  }}
                />
              </Box>
            </Box>
          )}

        </Box>
      </Box>

      {/* Optional In-Card Rankings at Bottom (e.g. for standalone Tab 1 map view) */}
      {showRankingsAtBottom && (
        <Box sx={{ mt: 3, width: '100%' }}>
          <DistrictRankingsCard
            districtData={districtData}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={onSelectDistrict}
          />
        </Box>
      )}
    </Card>
  );
}

// ════════════════════════════════════════════════════════════════════════════════
// 🏆 DISTRICT RANKINGS & ACADEMIC LEADERBOARD COMPONENT (Bottom of Page)
// ════════════════════════════════════════════════════════════════════════════════
export function DistrictRankingsCard({
  districtData = [],
  selectedDistrict = 'ALL',
  onSelectDistrict = () => {},
}) {
  const [searchFilter, setSearchFilter] = useState('');

  const sortedLeaderboard = useMemo(() => {
    let list = [...districtData];
    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase();
      list = list.filter(d =>
        (d.district_name || '').toLowerCase().includes(q) ||
        String(d.district_cd || '').includes(q)
      );
    }
    return list.sort((a, b) => (Number(b.avg_score_pct) || 0) - (Number(a.avg_score_pct) || 0));
  }, [districtData, searchFilter]);

  return (
    <Card
      id="district-rankings-section"
      elevation={0}
      sx={{
        p: { xs: 2, sm: 2.75 },
        borderRadius: 1.5,
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04), 0 6px 20px -3px rgba(15, 23, 42, 0.04)',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Header Bar */}
      <Box sx={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        mb: 2.25,
        gap: 1.5,
      }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 44,
            height: 44,
            borderRadius: 1.5,
            background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
            border: '1px solid #fcd34d',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 2px 10px rgba(245, 158, 11, 0.22)',
          }}>
            <Typography sx={{ fontSize: '1.35rem', lineHeight: 1 }}>🏆</Typography>
          </Box>
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography sx={{
                fontWeight: 900,
                color: '#0f172a',
                fontSize: { xs: '1rem', sm: '1.15rem' },
                fontFamily: '"Plus Jakarta Sans", sans-serif',
                letterSpacing: '-0.02em',
              }}>
                District Rankings & Academic Leaderboard
              </Typography>
              <Chip
                label={`${sortedLeaderboard.length} Districts`}
                size="small"
                sx={{ height: 22, fontSize: '0.68rem', fontWeight: 800, background: '#f1f5f9', color: '#475569' }}
              />
              {selectedDistrict && selectedDistrict !== 'ALL' && (
                <Chip
                  label={`Filtered: ${selectedDistrict}`}
                  size="small"
                  onDelete={() => onSelectDistrict('ALL')}
                  sx={{
                    height: 22,
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    background: '#e3f3f0',
                    color: '#0d5f58',
                    border: '1px solid #bfe0d9',
                  }}
                />
              )}
            </Box>
            <Typography sx={{ color: '#64748b', fontSize: '0.74rem', fontWeight: 500, mt: 0.3 }}>
              Full statewide performance league table · Click any district to filter all dashboard telemetry
            </Typography>
          </Box>
        </Box>

        {/* Search Field */}
        <TextField
          size="small"
          placeholder="Search district by name or code..."
          value={searchFilter}
          onChange={(e) => setSearchFilter(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={15} color="#94a3b8" />
              </InputAdornment>
            ),
          }}
          sx={{
            minWidth: { xs: '100%', sm: 280 },
            '& .MuiOutlinedInput-root': {
              borderRadius: 1.5,
              fontSize: '0.8rem',
              background: '#f8fafc',
            }
          }}
        />
      </Box>

      {/* Comprehensive Full-Width Rankings Table */}
      <TableContainer sx={{ maxHeight: 460, border: '1px solid #f1f5f9', borderRadius: 1.5, overflowY: 'auto' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow sx={{
              '& th': {
                background: '#f8fafc',
                fontSize: '0.72rem',
                fontWeight: 800,
                color: '#475569',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                py: 1.25,
                borderBottom: '2px solid #e2e8f0',
              }
            }}>
              <TableCell sx={{ width: 65 }}>Rank</TableCell>
              <TableCell>District Name</TableCell>
              <TableCell align="center" sx={{ minWidth: 150 }}>Average Score %</TableCell>
              <TableCell align="center">Pass Rate</TableCell>
              <TableCell align="right">Evaluated Cohort</TableCell>
              <TableCell align="right">High Achievers (≥70%)</TableCell>
              <TableCell align="right">Remedial (&lt;40%)</TableCell>
              <TableCell align="center">Performance Tier</TableCell>
              <TableCell align="center">Scope Action</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedLeaderboard.map((d, idx) => {
              const isSelected = selectedDistrict && (
                String(selectedDistrict).toLowerCase() === String(d.district_name).toLowerCase() ||
                String(selectedDistrict) === String(d.district_cd)
              );
              const rankNum = d.rank || idx + 1;
              const isTop3 = rankNum <= 3;
              const avgScore = Number(d.avg_score_pct || 0);
              const scoreColor = avgScore >= 70 ? '#059669' : avgScore >= 60 ? '#0d5f58' : avgScore >= 50 ? '#d97706' : '#dc2626';

              return (
                <TableRow
                  key={d.district_cd || idx}
                  onClick={() => onSelectDistrict(d.district_name)}
                  sx={{
                    cursor: 'pointer',
                    background: isSelected ? 'rgba(13, 95, 88, 0.08)' : (idx % 2 === 0 ? '#ffffff' : '#fafafa'),
                    '&:hover': { background: 'rgba(13, 95, 88, 0.05)' },
                    '& td': { py: 1.1, fontSize: '0.78rem' },
                    transition: 'background 0.15s ease',
                  }}
                >
                  <TableCell>
                    <Box sx={{
                      width: 28, height: 28, borderRadius: 1.2,
                      background: isTop3 ? (rankNum === 1 ? '#fef3c7' : rankNum === 2 ? '#f1f5f9' : '#ffedd5') : '#f8fafc',
                      color: isTop3 ? (rankNum === 1 ? '#b45309' : rankNum === 2 ? '#475569' : '#c2410c') : '#64748b',
                      border: `1px solid ${isTop3 ? (rankNum === 1 ? '#fcd34d' : rankNum === 2 ? '#cbd5e1' : '#fdba74') : '#e2e8f0'}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontWeight: 800, fontSize: '0.74rem',
                    }}>
                      #{rankNum}
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography sx={{ fontWeight: 800, color: '#0f172a', fontSize: '0.84rem' }}>
                      {titleCase(d.district_name)}
                    </Typography>
                    <Typography sx={{ color: '#94a3b8', fontSize: '0.68rem', fontWeight: 500 }}>
                      Code: {d.district_cd || '—'} · {d.block_count || 0} Blocks
                    </Typography>
                  </TableCell>
                  <TableCell align="center">
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, justifyContent: 'center', minWidth: 140 }}>
                      <LinearProgress
                        variant="determinate"
                        value={Math.min(avgScore, 100)}
                        sx={{
                          flex: 1, height: 7, borderRadius: 3, background: '#e2e8f0',
                          '& .MuiLinearProgress-bar': { background: scoreColor, borderRadius: 3 }
                        }}
                      />
                      <Typography sx={{ color: scoreColor, fontSize: '0.84rem', fontWeight: 900, minWidth: 40, textAlign: 'right' }}>
                        {avgScore}%
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell align="center">
                    <Chip
                      label={`${d.pass_rate_pct || 0}%`}
                      size="small"
                      sx={{
                        height: 22, fontSize: '0.72rem', fontWeight: 800,
                        background: Number(d.pass_rate_pct || 0) >= 80 ? '#ecfdf5' : '#fffbeb',
                        color: Number(d.pass_rate_pct || 0) >= 80 ? '#059669' : '#d97706',
                        border: `1px solid ${Number(d.pass_rate_pct || 0) >= 80 ? '#a7f3d0' : '#fde68a'}`,
                      }}
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700, color: '#475569' }}>
                    {(d.evaluated_students || d.student_count || 0).toLocaleString()}
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, color: '#0d5f58' }}>
                    {(d.high_achievers || 0).toLocaleString()}
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, color: '#ef4444' }}>
                    {(d.remedial_students || 0).toLocaleString()}
                  </TableCell>
                  <TableCell align="center">
                    <Chip
                      label={d.performance_tier || (avgScore >= 70 ? 'Excellent' : avgScore >= 60 ? 'Good' : avgScore >= 50 ? 'Average' : 'Needs Attention')}
                      size="small"
                      sx={{
                        fontSize: '0.67rem', fontWeight: 800, height: 21,
                        background: avgScore >= 70 ? '#ecfdf5' : avgScore >= 60 ? '#eef7f5' : avgScore >= 50 ? '#fffbeb' : '#fef2f2',
                        color: avgScore >= 70 ? '#059669' : avgScore >= 60 ? '#0d5f58' : avgScore >= 50 ? '#d97706' : '#dc2626',
                        border: `1px solid ${avgScore >= 70 ? '#a7f3d0' : avgScore >= 60 ? '#bfe0d9' : avgScore >= 50 ? '#fde68a' : '#fecaca'}`,
                      }}
                    />
                  </TableCell>
                  <TableCell align="center">
                    <Button
                      size="small"
                      variant={isSelected ? 'contained' : 'outlined'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDistrict(isSelected ? 'ALL' : d.district_name);
                      }}
                      sx={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        borderRadius: 1.5,
                        py: 0.25,
                        px: 1.1,
                        textTransform: 'none',
                        ...(isSelected ? {
                          background: '#0d5f58',
                          color: '#ffffff',
                          boxShadow: '0 2px 6px rgba(79,70,229,0.3)',
                        } : {
                          borderColor: '#cbd5e1',
                          color: '#475569',
                          '&:hover': { borderColor: '#0d5f58', color: '#0d5f58', background: '#eef7f5' }
                        })
                      }}
                    >
                      {isSelected ? 'Selected' : 'Filter Scope'}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Card>
  );
}
