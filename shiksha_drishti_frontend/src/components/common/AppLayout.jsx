import { useState, useMemo } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  Box, AppBar, Toolbar, Typography, IconButton, Avatar,
  Drawer, List, ListItem, ListItemIcon, ListItemText, ListItemButton,
  Tooltip, Divider, Badge, useMediaQuery, useTheme, Button,
  Menu, MenuItem,
} from '@mui/material';
import {
  Menu as MenuIcon,
  Dashboard, AssignmentTurnedIn, School,
  People, BarChart, Logout, ChevronLeft,
  NotificationsNone, Add, AutoAwesome,
  HelpOutlineOutlined, KeyboardArrowDown,
  Insights, Layers, FiberManualRecord,
  TrendingUp, EmojiEvents,
  CompareArrows, Groups, Download
} from '@mui/icons-material';
import { motion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import cgLogo from '../../assets/cglogo.png';

const DRAWER_WIDTH_OPEN   = 276;
const DRAWER_WIDTH_CLOSED = 68;

const teacherNavSections = [
  {
    title: 'Classroom Command',
    items: [
      { label: 'Class Overview',      icon: <Dashboard />,          path: '/dashboard',          tabIndex: 0, color: '#4f46e5', badge: 'Live' },
      { label: 'Assigned Classes',    icon: <Layers />,             path: '/dashboard?tab=1',    tabIndex: 1, color: '#0ea5e9', badge: 'Matrix' },
      { label: 'Exam & Marks Hub',    icon: <AssignmentTurnedIn />, path: '/dashboard?tab=2',    tabIndex: 2, color: '#10b981', badge: 'Assess' },
    ]
  },
  {
    title: 'Academic & Students',
    items: [
      { label: 'Student Directory',   icon: <People />,             path: '/students',           color: '#f59e0b', badge: 'Roster' },
      { label: 'Class Diagnostics',   icon: <BarChart />,           path: '/dashboard?tab=3',    tabIndex: 3, color: '#06b6d4', badge: 'Analytics' },
      // { label: 'LO & Question Marks', icon: <AutoAwesome />,        path: '/analytics',          color: '#ec4899', badge: 'LO' },  // hidden
      // { label: 'Academic Analytics',  icon: <Insights />,           path: '/academic-analytics', color: '#8b5cf6', badge: 'UDISE' },  // hidden
    ]
  },
  {
    title: 'Curriculum & Resources',
    items: [
      { label: 'Question Bank',       icon: <School />,             path: '/question-bank',      color: '#4f46e5', badge: 'Admin' },
      { label: 'SCERT Digital DIKSHA',icon: <TrendingUp />,         path: '/dashboard?tab=4',    tabIndex: 4, color: '#f97316', badge: 'Remedial' },
      { label: 'School Profile',      icon: <School />,             path: '/schools',            color: '#ef4444' },
    ]
  }
];

const principalNavItems = [
  { label: 'School Overview',     icon: <Dashboard />,          path: '/dashboard',          tabIndex: 0, color: '#4f46e5' },
  // { label: 'Academic Analytics',  icon: <Insights />,           path: '/academic-analytics', color: '#0ea5e9', badge: 'UDISE' },  // hidden
  { label: 'Question Bank',       icon: <Layers />,             path: '/question-bank',      color: '#8b5cf6', badge: 'Admin' },
  { label: 'Faculty Performance', icon: <AssignmentTurnedIn />, path: '/dashboard?tab=1',    tabIndex: 1, color: '#10b981' },
  { label: 'Student Analytics',   icon: <People />,             path: '/dashboard?tab=2',    tabIndex: 2, color: '#f59e0b' },
  { label: 'Exam Comparison',     icon: <BarChart />,           path: '/dashboard?tab=3',    tabIndex: 3, color: '#06b6d4' },
  { label: 'LO Mastery',          icon: <AutoAwesome />,        path: '/dashboard?tab=4',    tabIndex: 4, color: '#ec4899', badge: 'LO' },
  { label: 'School Profile',      icon: <School />,             path: '/schools',            color: '#ef4444' },
];

const cacNavItems = [
  { label: 'Cluster Overview',   icon: <Dashboard />,          path: '/dashboard',          tabIndex: 0, color: '#4f46e5' },
  // { label: 'Academic Analytics', icon: <Insights />,           path: '/academic-analytics', color: '#0ea5e9', badge: 'UDISE' },  // hidden
  { label: 'Question Bank',      icon: <Layers />,             path: '/question-bank',      color: '#8b5cf6', badge: 'Admin' },
  { label: 'School Matrix',      icon: <AssignmentTurnedIn />, path: '/dashboard?tab=1',    tabIndex: 1, color: '#10b981' },
  { label: 'LO Diagnostics',     icon: <AutoAwesome />,        path: '/dashboard?tab=2',    tabIndex: 2, color: '#f59e0b', badge: 'LO' },
  { label: 'HOS Directory',      icon: <School />,             path: '/dashboard?tab=3',    tabIndex: 3, color: '#ef4444' },
];

const blockNavItems = [
  { label: 'Block Overview',       icon: <Dashboard />,          path: '/dashboard',          tabIndex: 0, color: '#4f46e5' },
  // { label: 'Academic Analytics',   icon: <Insights />,           path: '/academic-analytics', color: '#0ea5e9', badge: 'UDISE' },  // hidden
  { label: 'Question Bank',        icon: <Layers />,             path: '/question-bank',      color: '#8b5cf6', badge: 'Admin' },
  { label: 'Cluster Benchmarks',   icon: <BarChart />,           path: '/dashboard?tab=1',    tabIndex: 1, color: '#10b981' },
  { label: 'School League Table',  icon: <School />,             path: '/dashboard?tab=2',    tabIndex: 2, color: '#f59e0b' },
  // { label: 'Question Diagnostics', icon: <AutoAwesome />,        path: '/dashboard?tab=3',    tabIndex: 3, color: '#06b6d4', badge: 'BEO' },  // hidden
  { label: 'Faculty Matrix',       icon: <People />,             path: '/dashboard?tab=4',    tabIndex: 4, color: '#ec4899' },
];

const districtNavItems = [
  { label: 'District Overview',    icon: <Dashboard />,          path: '/dashboard',          tabIndex: 0, color: '#4f46e5' },
  // { label: 'Academic Analytics',   icon: <Insights />,           path: '/academic-analytics', color: '#0ea5e9', badge: 'UDISE' },  // hidden
  { label: 'Question Bank',        icon: <Layers />,             path: '/question-bank',      color: '#8b5cf6', badge: 'Admin' },
  { label: 'Block Benchmarks',     icon: <BarChart />,           path: '/dashboard?tab=1',    tabIndex: 1, color: '#10b981' },
  { label: 'School League Table',  icon: <School />,             path: '/dashboard?tab=2',    tabIndex: 2, color: '#f59e0b' },
  // { label: 'Question Diagnostics', icon: <AutoAwesome />,        path: '/dashboard?tab=3',    tabIndex: 3, color: '#06b6d4', badge: 'DEO' },  // hidden
  { label: 'Faculty Matrix',       icon: <People />,             path: '/dashboard?tab=4',    tabIndex: 4, color: '#ec4899' },
];

// ── State Level Nav Structure (Grouped into Executive Sections) ─────────────────
const stateNavSections = [
  {
    title: 'Overview',
    items: [
      { label: 'State Overview',         icon: <Dashboard />,          path: '/dashboard',          tabIndex: 0, color: '#4f46e5' },
      { label: 'Student Insights',       icon: <Insights />,           path: '/student-insights',   color: '#0ea5e9', badge: 'UDISE+' },
      // { label: 'State GIS Heatmap',      icon: <MapOutlined />,        path: '/dashboard?tab=1',    tabIndex: 1, color: '#059669', badge: 'GIS' },  // hidden
      // { label: 'Academic Analytics',     icon: <Insights />,           path: '/academic-analytics', color: '#0ea5e9', badge: 'UDISE+' },  // hidden
    ]
  },
  {
    title: 'Learning',
    items: [
      { label: 'Subject Trends',         icon: <TrendingUp />,         path: '/dashboard?tab=2',    tabIndex: 2, color: '#8b5cf6', badge: 'Growth' },
      { label: 'Promotion Readiness',    icon: <EmojiEvents />,        path: '/dashboard?tab=3',    tabIndex: 3, color: '#f59e0b', badge: 'Retention' },
      { label: 'Student Performance',    icon: <People />,             path: '/dashboard?tab=5',    tabIndex: 5, color: '#06b6d4', badge: 'Cohort' },
      { label: 'Subject Diagnostics',    icon: <BarChart />,           path: '/dashboard?tab=8',    tabIndex: 8, color: '#ec4899' },
    ]
  },
  {
    title: 'Districts and teachers',
    items: [
      { label: 'District League Table',  icon: <Layers />,             path: '/dashboard?tab=6',    tabIndex: 6, color: '#10b981', badge: 'Rankings' },
      { label: 'District Benchmarking',  icon: <CompareArrows />,      path: '/dashboard?tab=7',    tabIndex: 7, color: '#14b8a6', badge: 'Radar' },
      { label: 'Submission Tracker',     icon: <AssignmentTurnedIn />, path: '/dashboard?tab=4',    tabIndex: 4, color: '#3b82f6', badge: 'Compliance' },
      { label: 'Teacher Matrix',         icon: <Groups />,             path: '/dashboard?tab=10',   tabIndex: 10, color: '#a855f7' },
    ]
  },
  {
    title: 'Papers and reports',
    items: [
      { label: 'Question Bank Authoring',icon: <School />,             path: '/question-bank',      color: '#0ea5e9', badge: 'Admin' },
      { label: 'Report Download Center', icon: <Download />,           path: '/dashboard?tab=11',   tabIndex: 11, color: '#059669', badge: 'Excel' },
    ]
  }
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate         = useNavigate();
  const location         = useLocation();
  const theme            = useTheme();
  const isMobile         = useMediaQuery(theme.breakpoints.down('md'));
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [anchorEl, setAnchorEl]     = useState(null);

  const isState    = user?.role === 'STATE_ADMIN' || user?.role === 'SUPER_ADMIN';
  const isDistrict = user?.role === 'DISTRICT_OFFICER' || user?.role === 'DEO';
  const isBlock    = user?.role === 'BLOCK_OFFICER' || user?.role === 'BEO';
  const isCac      = user?.role === 'CAC' || user?.role === 'CLUSTER_COORDINATOR';
  const isPrincipal = user?.role === 'SCHOOL_ADMIN';
  const canCreateAssessment = user?.role === 'TEACHER' || user?.role === 'SCHOOL_ADMIN';

  // Grouped Navigation Sections for rendering
  const navSections = useMemo(() => {
    if (isState) return stateNavSections;
    if (isDistrict) {
      return [
        { title: 'District Overview', items: districtNavItems.slice(0, 3) },
        { title: 'Analytics & Benchmarks', items: districtNavItems.slice(3) }
      ];
    }
    if (isBlock) {
      return [
        { title: 'Block Overview', items: blockNavItems.slice(0, 3) },
        { title: 'Cluster Monitoring', items: blockNavItems.slice(3) }
      ];
    }
    if (isCac) {
      return [
        { title: 'Cluster Overview', items: cacNavItems.slice(0, 3) },
        { title: 'School Operations', items: cacNavItems.slice(3) }
      ];
    }
    if (isPrincipal) {
      return [
        { title: 'School Core', items: principalNavItems.slice(0, 4) },
        { title: 'Academics & Profiles', items: principalNavItems.slice(4) }
      ];
    }
    return teacherNavSections;
  }, [isState, isDistrict, isBlock, isCac, isPrincipal]);

  const drawerWidth = isMobile ? DRAWER_WIDTH_OPEN : (drawerOpen ? DRAWER_WIDTH_OPEN : DRAWER_WIDTH_CLOSED);

  const handleLogout = async () => {
    setAnchorEl(null);
    await logout();
    navigate('/login');
  };

  const getPageTitle = () => {
    const p = location.pathname;
    const s = location.search;
    if (p.includes('/student-insights')) return 'Student Insights · UDISE+ 2025-26 vs 2026-27';
    if (p.includes('/academic-analytics') || p.includes('/academic')) return 'Overall Academic Analytics (UDISE+ 5.75M Active Students)';
    if (p.includes('/question-bank'))  return 'Assessment Question Bank & Paper Authoring';
    if (p.includes('/report-card'))    return 'Class Report Card';
    if (p.includes('/question-marks')) return 'LO Marks Entry';
    if (p.includes('/assessments/new'))return 'Create Assessment';
    if (p.includes('/assessments'))    return 'Assessments';
    if (p.includes('/students'))       return 'Student Directory';
    if (p.includes('/analytics'))      return 'Analytics & LO';
    if (p.includes('/schools'))        return 'School Profile';
    if (isState) {
      const STATE_TITLES = {
        1: 'Chhattisgarh State GIS Cartography & Heatmap',
        2: 'Subject Trend & Learning Growth Diagnostics',
        3: 'Class Promotion & Retention Readiness',
        4: 'Teacher Assessment Submission & Compliance Tracker',
        5: 'Student Performance & Cohort Analytics',
        6: 'District Performance League & Rankings',
        7: 'District Academic Score Benchmarking',
        8: 'State Subject Diagnostic Analysis',
        10: 'Teacher Cadre & Faculty Matrix',
        11: 'State Reports & Data Download Center',
      };
      // Exact tab number: 'tab=1' must not match 'tab=10' / 'tab=11'.
      const tabNo = Number(new URLSearchParams(s).get('tab'));
      if (STATE_TITLES[tabNo]) return STATE_TITLES[tabNo];
      return 'State overview';
    }
    if (isDistrict) return 'District Education Command Center (DEO)';
    if (isBlock)    return 'Block Education Command Center (BEO)';
    if (isCac)      return 'Cluster Command Center (CAC)';
    if (isPrincipal) return 'Principal Dashboard';

    // Class Teacher Tab Titles
    if (s.includes('tab=1')) return 'Assigned Classes & Academic Matrix';
    if (s.includes('tab=2')) return 'Examination Hub & Marks Submission Register';
    if (s.includes('tab=3')) return 'Class Diagnostics & Subject Analytics';
    if (s.includes('tab=4')) return 'SCERT Digital Remedial & DIKSHA Learning Center';
    return 'Teacher Academic Command Center · Class Overview';
  };

  const getRoleLabel = () => {
    if (user?.role === 'STATE_ADMIN' || user?.role === 'SUPER_ADMIN') return 'State Administrator (SA)';
    if (user?.role === 'DISTRICT_OFFICER' || user?.role === 'DEO') return 'District Education Officer (DEO)';
    if (user?.role === 'BLOCK_OFFICER' || user?.role === 'BEO') return 'Block Education Officer (BEO)';
    if (user?.role === 'CAC' || user?.role === 'CLUSTER_COORDINATOR') return 'Cluster Coordinator (CAC)';
    if (user?.role === 'SCHOOL_ADMIN') return 'School Principal';
    return 'Class Teacher';
  };


  // Active check helper for exact and tab-based paths
  const isItemActive = (item) => {
    const currentPath = location.pathname;
    const currentSearch = location.search;

    if (item.path.includes('?')) {
      const [itemBase, itemQuery] = item.path.split('?');
      if (currentPath !== itemBase) return false;
      const itemParams = new URLSearchParams(itemQuery);
      const currentParams = new URLSearchParams(currentSearch);
      const itemTab = itemParams.get('tab');
      const currentTab = currentParams.get('tab') || '0';
      return itemTab === currentTab;
    }

    if (item.path === '/dashboard') {
      return currentPath === '/dashboard' && (!currentSearch || currentSearch === '?tab=0');
    }

    return currentPath === item.path || currentPath.startsWith(item.path + '/');
  };

  // ── Sidebar Content ──────────────────────────────────────────────────────────
  // Light rail with the brand teal: logo and name at the top, plain section
  // names, a teal marker on the current page.
  const SB = {
    bg: 'linear-gradient(180deg, #ffffff 0%, #fbfdfc 60%, #f5faf8 100%)',
    text: '#3d5753',
    textOn: '#0b3b3c',
    title: '#0b3b3c',
    icon: '#7f9a96',
    accent: '#0d7f74',
    gold: '#e3a93a',
    line: '#e4ecea',
    hover: '#f1f7f5',
    on: '#e3f3f0',
    muted: '#8aa19d',
  };
  const sidebarContent = (
    <Box sx={{
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      background: SB.bg,
      color: SB.text,
      overflowX: 'hidden',
      borderRight: `1px solid ${SB.line}`,
    }}>
      {/* Brand */}
      <Box sx={{
        height: 64, flexShrink: 0,
        px: drawerOpen ? 2 : 1,
        display: 'flex', alignItems: 'center',
        justifyContent: drawerOpen ? 'space-between' : 'center',
        borderBottom: `1px solid ${SB.line}`,
      }}>
        <Box
          onClick={() => navigate('/dashboard')}
          sx={{ display: 'flex', alignItems: 'center', gap: 1.25, overflow: 'hidden', cursor: 'pointer' }}
        >
          <Box sx={{
            width: 38, height: 38, borderRadius: '50%', flexShrink: 0, background: '#fff',
            display: 'grid', placeItems: 'center', boxShadow: '0 0 0 1px #dbe7e4, 0 4px 10px -4px rgba(11,59,60,0.25)',
          }}>
            <Box component="img" src={cgLogo} alt="" sx={{ width: '86%', height: '86%', objectFit: 'contain' }} />
          </Box>
          {drawerOpen && (
            <Box sx={{ overflow: 'hidden', whiteSpace: 'nowrap' }}>
              <Typography sx={{ color: SB.title, fontWeight: 800, fontSize: '0.98rem', lineHeight: 1.15, letterSpacing: '-0.01em' }}>
                Shiksha Drishti
              </Typography>
              <Typography lang="hi" sx={{ color: SB.accent, fontSize: '0.86rem', lineHeight: 1.2, fontFamily: '"Tiro Devanagari Hindi", "Noto Serif Devanagari", serif' }}>
                शिक्षा दृष्टि
              </Typography>
            </Box>
          )}
        </Box>
        {drawerOpen && !isMobile && (
          <Tooltip title="Collapse menu">
            <IconButton
              size="small"
              onClick={() => setDrawerOpen(false)}
              aria-label="Collapse menu"
              sx={{ color: SB.muted, borderRadius: 1.5, p: 0.5, '&:hover': { color: SB.title, background: SB.hover } }}
            >
              <ChevronLeft fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* New assessment (teachers and principals) */}
      {canCreateAssessment && (
        <Box sx={{ px: drawerOpen ? 1.5 : 1, pt: 1.5 }}>
          {drawerOpen ? (
            <Button
              fullWidth size="small"
              onClick={() => { navigate('/assessments/new'); if (isMobile) setDrawerOpen(false); }}
              startIcon={<Add sx={{ fontSize: 18 }} />}
              sx={{
                py: 0.9, borderRadius: '10px', textTransform: 'none',
                background: SB.gold, color: '#1c1606', fontWeight: 800, fontSize: '0.82rem',
                boxShadow: '0 8px 18px -10px rgba(227,169,58,0.8)',
                '&:hover': { background: '#eab54d' },
              }}
            >
              New assessment
            </Button>
          ) : (
            <Tooltip title="New assessment" placement="right">
              <IconButton
                onClick={() => navigate('/assessments/new')}
                aria-label="New assessment"
                sx={{ mx: 'auto', display: 'flex', background: SB.gold, color: '#1c1606', '&:hover': { background: '#eab54d' } }}
              >
                <Add fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      )}

      {/* Navigation */}
      <List
        component="nav"
        aria-label="Main menu"
        sx={{
          flex: 1, px: 1, pt: 1, overflowY: 'auto',
          '&::-webkit-scrollbar': { width: 4 },
          '&::-webkit-scrollbar-thumb': { background: '#d5e3e0', borderRadius: 2 },
        }}
      >
        {navSections.map((section, sIdx) => (
          <Box key={section.title || sIdx} sx={{ mb: 1.25 }}>
            {drawerOpen ? (
              <Typography sx={{ px: 1.5, pt: sIdx === 0 ? 0.5 : 1, pb: 0.6, fontSize: '0.74rem', fontWeight: 700, color: SB.muted }}>
                {section.title}
              </Typography>
            ) : sIdx > 0 && (
              <Divider sx={{ my: 1, mx: 1, borderColor: SB.line }} />
            )}

            {section.items.map((item) => {
              const isActive = isItemActive(item);
              const btn = (
                <ListItemButton
                  onClick={() => { navigate(item.path); if (isMobile) setDrawerOpen(false); }}
                  aria-current={isActive ? 'page' : undefined}
                  sx={{
                    position: 'relative',
                    borderRadius: '10px',
                    py: 0.9,
                    px: drawerOpen ? 1.5 : 1,
                    mb: 0.25,
                    justifyContent: drawerOpen ? 'initial' : 'center',
                    background: isActive ? SB.on : 'transparent',
                    '&::before': isActive ? {
                      content: '""', position: 'absolute', left: 0, top: 8, bottom: 8, width: 3,
                      borderRadius: 3, background: SB.accent,
                    } : undefined,
                    '&:hover': { background: isActive ? SB.on : SB.hover },
                    '&.Mui-focusVisible': { outline: `2px solid ${SB.accent}`, outlineOffset: -2 },
                    transition: 'background 0.15s ease',
                  }}
                >
                  <ListItemIcon sx={{
                    color: isActive ? SB.accent : SB.icon,
                    minWidth: drawerOpen ? 34 : 'auto',
                    justifyContent: 'center',
                    '& .MuiSvgIcon-root': { fontSize: 19 },
                  }}>
                    {item.icon}
                  </ListItemIcon>
                  {drawerOpen && (
                    <ListItemText
                      primary={item.label}
                      sx={{
                        my: 0,
                        '& .MuiListItemText-primary': {
                          fontWeight: isActive ? 700 : 500,
                          fontSize: '0.86rem',
                          lineHeight: 1.3,
                          color: isActive ? SB.textOn : SB.text,
                        },
                      }}
                    />
                  )}
                </ListItemButton>
              );
              return (
                <ListItem key={item.path} disablePadding sx={{ display: 'block' }}>
                  {!drawerOpen && !isMobile ? <Tooltip title={item.label} placement="right">{btn}</Tooltip> : btn}
                </ListItem>
              );
            })}
          </Box>
        ))}
      </List>

      {/* Signed-in user and sign out */}
      <Box sx={{ p: drawerOpen ? 1.25 : 1, borderTop: `1px solid ${SB.line}`, flexShrink: 0 }}>
        {drawerOpen ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 0.75 }}>
            <Avatar sx={{ width: 34, height: 34, borderRadius: '10px', background: '#0f5f58', color: '#fff', fontSize: '0.85rem', fontWeight: 800 }}>
              {user?.full_name?.[0]?.toUpperCase() || 'U'}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ color: SB.title, fontWeight: 700, fontSize: '0.82rem', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.full_name || 'Signed in'}
              </Typography>
              <Typography sx={{ color: SB.muted, fontSize: '0.7rem', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {getRoleLabel()}
              </Typography>
            </Box>
            <Tooltip title="Sign out">
              <IconButton
                onClick={handleLogout}
                aria-label="Sign out"
                size="small"
                sx={{ color: SB.muted, borderRadius: '9px', '&:hover': { color: '#be123c', background: '#fff1f2' } }}
              >
                <Logout fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        ) : (
          <Tooltip title="Sign out" placement="right">
            <IconButton onClick={handleLogout} aria-label="Sign out" sx={{ color: SB.muted, mx: 'auto', display: 'flex', '&:hover': { color: '#be123c', background: '#fff1f2' } }}>
              <Logout fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>
    </Box>
  );

  // ── Main Layout ─────────────────────────────────────────────────────────────
  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', background: '#f6f9f8' }}>

      {/* ── Top AppBar ─────────────────────────────────────────────────────────── */}
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          left: isMobile ? 0 : drawerWidth,
          width: isMobile ? '100%' : `calc(100% - ${drawerWidth}px)`,
          transition: theme.transitions.create(['left', 'width'], {
            easing: theme.transitions.easing.sharp,
            duration: theme.transitions.duration.enteringScreen,
          }),
          background: 'rgba(255,255,255,0.94)',
          backdropFilter: 'blur(16px)',
          borderBottom: '1px solid #e1eae8',
          color: '#0d1f1e',
        }}
      >
        <Toolbar sx={{ minHeight: 64, px: { xs: 1.5, sm: 2.5 }, gap: 1 }}>

          {/* Hamburger */}
          <IconButton
            onClick={() => setDrawerOpen(v => !v)}
            aria-label={drawerOpen ? 'Collapse menu' : 'Expand menu'}
            sx={{
              color: '#33504c', mr: 0.5,
              borderRadius: '10px',
              border: '1px solid #dde8e5',
              p: 0.8,
              '&:hover': { background: '#f1f7f5', borderColor: '#c4d6d2' },
            }}
          >
            <MenuIcon sx={{ fontSize: 20 }} />
          </IconButton>

          {/* Page Title */}
          <Box sx={{ flexGrow: 1, display: 'flex', alignItems: 'center', gap: 1.5, overflow: 'hidden' }}>
            <Typography component="h1" sx={{
              fontWeight: 800, color: '#0d1f1e',
              fontSize: { xs: '0.92rem', sm: '1.08rem' },
              fontFamily: '"Plus Jakarta Sans", sans-serif',
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              letterSpacing: '-0.02em',
            }}>
              {getPageTitle()}
            </Typography>
            <Box sx={{
              display: { xs: 'none', md: 'flex' },
              alignItems: 'center', gap: 0.5,
              px: 1.2, py: 0.35, borderRadius: 20, flexShrink: 0,
              background: '#e3f3f0',
              border: '1px solid #c3e5de',
            }}>
              <FiberManualRecord sx={{ fontSize: 7, color: '#138a7e' }} />
              <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#0d5f58' }}>
                Session 2026-27
              </Typography>
            </Box>
          </Box>

          {/* Page-specific actions: a page can portal its buttons here
              (State Overview puts Filters / Reports / TV Kiosk here). */}
          <Box id="sd-header-slot" sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mr: { xs: 0.5, sm: 1 }, '&:empty': { display: 'none' } }} />

          {/* Right Controls */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Tooltip title="Help & Guide">
              <IconButton size="small" sx={{
                color: '#6b7280', borderRadius: 1.5,
                '&:hover': { background: '#f3f4f6', color: '#374151' },
              }}>
                <HelpOutlineOutlined sx={{ fontSize: 20 }} />
              </IconButton>
            </Tooltip>

            <Tooltip title="Notifications">
              <IconButton size="small" sx={{
                color: '#6b7280', borderRadius: 1.5,
                '&:hover': { background: '#f3f4f6', color: '#374151' },
              }}>
                <Badge
                  sx={{
                    '& .MuiBadge-badge': {
                      width: 8, height: 8, minWidth: 8,
                      background: '#ef4444',
                      top: 3, right: 3,
                    }
                  }}
                  variant="dot"
                >
                  <NotificationsNone sx={{ fontSize: 20 }} />
                </Badge>
              </IconButton>
            </Tooltip>

            <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 1.5, borderColor: '#e5e7eb' }} />

            {/* User Dropdown */}
            <Box
              onClick={e => setAnchorEl(e.currentTarget)}
              sx={{
                display: 'flex', alignItems: 'center', gap: 1,
                cursor: 'pointer', px: 0.75, py: 0.5,
                borderRadius: 1.5,
                border: '1px solid #dde8e5',
                background: '#fff',
                '&:hover': { background: '#f1f7f5', borderColor: '#c4d6d2' },
                transition: 'all 0.15s ease',
              }}
            >
              <Avatar sx={{
                width: 30, height: 30, borderRadius: '9px',
                background: '#0f5f58',
                fontSize: '0.78rem', fontWeight: 800,
              }}>
                {user?.full_name?.[0]?.toUpperCase() || 'U'}
              </Avatar>
              <KeyboardArrowDown sx={{ fontSize: 15, color: '#9ca3af', display: { xs: 'none', sm: 'block' } }} />
            </Box>

            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={() => setAnchorEl(null)}
              transformOrigin={{ horizontal: 'right', vertical: 'top' }}
              anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
              PaperProps={{
                sx: {
                  minWidth: 220, mt: 1.5,
                  borderRadius: 1.5,
                  border: '1px solid #e5e7eb',
                  boxShadow: '0 16px 40px rgba(0,0,0,0.10), 0 4px 12px rgba(0,0,0,0.06)',
                  p: 0.5,
                },
              }}
            >
              <Box sx={{ px: 2, py: 1.5, borderBottom: '1px solid #f3f4f6', mb: 0.5 }}>
                <Typography sx={{ fontWeight: 800, fontSize: '0.875rem', color: '#111827' }}>
                  {user?.full_name}
                </Typography>
                <Typography sx={{ fontSize: '0.72rem', color: '#6b7280' }}>
                  {user?.school_name?.slice(0, 30) || getRoleLabel()}
                </Typography>
              </Box>
              <MenuItem
                onClick={() => { setAnchorEl(null); navigate('/dashboard'); }}
                sx={{ borderRadius: 1.2, fontSize: '0.84rem', fontWeight: 700, py: 1, color: '#374151', '&:hover': { background: '#eef2ff', color: '#4f46e5' } }}
              >
                <Dashboard sx={{ mr: 1.5, fontSize: 18, color: '#4f46e5' }} /> Dashboard
              </MenuItem>
              {canCreateAssessment && (
                <MenuItem
                  onClick={() => { setAnchorEl(null); navigate('/assessments/new'); }}
                  sx={{ borderRadius: 1.2, fontSize: '0.84rem', fontWeight: 700, py: 1, color: '#374151', '&:hover': { background: '#f0fdf4', color: '#10b981' } }}
                >
                  <Add sx={{ mr: 1.5, fontSize: 18, color: '#10b981' }} /> New Assessment
                </MenuItem>
              )}
              <Divider sx={{ my: 0.5 }} />
              <MenuItem
                onClick={handleLogout}
                sx={{ color: '#ef4444', fontWeight: 800, borderRadius: 1.2, py: 1, '&:hover': { background: '#fef2f2' } }}
              >
                <Logout sx={{ mr: 1.5, fontSize: 18 }} /> Sign Out
              </MenuItem>
            </Menu>
          </Box>
        </Toolbar>
      </AppBar>

      {/* ── Sidebar Drawer ─────────────────────────────────────────────────────── */}
      <Drawer
        variant={isMobile ? 'temporary' : 'permanent'}
        open={isMobile ? drawerOpen : true}
        onClose={() => setDrawerOpen(false)}
        sx={{
          width: drawerWidth,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: drawerWidth,
            boxSizing: 'border-box',
            overflowX: 'hidden',
            transition: theme.transitions.create('width', {
              easing: theme.transitions.easing.sharp,
              duration: theme.transitions.duration.enteringScreen,
            }),
            boxShadow: isMobile ? '4px 0 24px rgba(0,0,0,0.08)' : 'none',
            border: 'none',
          },
        }}
      >
        {sidebarContent}
      </Drawer>

      {/* ── Main Content ─────────────────────────────────────────────────────────── */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          width: `calc(100% - ${isMobile ? 0 : drawerWidth}px)`,
          maxWidth: `calc(100% - ${isMobile ? 0 : drawerWidth}px)`,
          minHeight: 'calc(100vh - 64px)',
          mt: '64px',
          p: { xs: 1.5, sm: 2, md: 2.5 },
          background: '#f6f9f8',
          boxSizing: 'border-box',
          transition: theme.transitions.create(['margin', 'width'], {
            easing: theme.transitions.easing.sharp,
            duration: theme.transitions.duration.enteringScreen,
          }),
          overflowX: 'hidden',
        }}
      >
        <motion.div
          key={location.pathname + location.search}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
          style={{ height: '100%', width: '100%', maxWidth: '100%' }}
        >
          <Outlet />
        </motion.div>
      </Box>
    </Box>
  );
}
