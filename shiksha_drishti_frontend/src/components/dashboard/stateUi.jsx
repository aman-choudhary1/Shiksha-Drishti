// Visual pieces of the State dashboard's new look: the hero banner at the top
// of "State Overview" and a number that counts up to its value.
// Presentation only -- every number and action comes from StateDashboard.
import { useEffect, useRef, useState } from 'react';
import { motion, useInView, animate, useReducedMotion } from 'framer-motion';
import { Tv, Download, RefreshCw, SlidersHorizontal, Sparkles, CalendarDays, ArrowUpRight } from 'lucide-react';
import LoginParticles from '../auth/LoginParticles';
import './StateDashboardV2.css';

/* "59,793" counts up with Indian grouping, "65.7%" keeps one decimal and the
   "%". Anything without a number is shown as it is. */
export function CountUpValue({ value, duration = 1.2 }) {
  const text = String(value ?? '');
  const m = text.match(/^([^\d-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const target = m ? Number(m[2].replace(/,/g, '')) : 0;
  const decimals = m && m[2].includes('.') ? m[2].split('.')[1].length : 0;
  const numeric = Boolean(m);
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!numeric || !inView || reduce) return undefined;
    const c = animate(0, target, { duration, ease: [0.22, 1, 0.36, 1], onUpdate: setN });
    return () => c.stop();
  }, [inView, target, reduce, duration, numeric]);

  if (!m) return <span ref={ref}>{text}</span>;
  const shown = reduce ? target : n;
  const fmt = shown.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return <span ref={ref}>{m[1]}{fmt}{m[3]}</span>;
}

/* Slim bar shown on State Overview while the filters are closed: takes one
   line instead of the whole filters card. */
export function HomeToolbar({ session = '2026-27', activeFilters = 0, onOpenFilters, onTv, onReports, onRefresh, inHeader = false }) {
  return (
    <motion.div
      className={inHeader ? 'sdx-toolbar in-header' : 'sdx-toolbar'}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      {!inHeader && (
        <div className="sdx-toolbar-title">
          <span className="sdx-toolbar-dot" aria-hidden="true" />
          <strong>State Overview</strong>
          <span className="sdx-toolbar-chip">Live · {session}</span>
          {activeFilters > 0 && <span className="sdx-toolbar-chip on">{activeFilters} filter{activeFilters > 1 ? 's' : ''} applied</span>}
        </div>
      )}
      <div className="sdx-toolbar-actions">
        <button type="button" className="sdx-tbtn" onClick={onTv}><Tv size={15} /> <span>TV Kiosk</span></button>
        <button type="button" className="sdx-tbtn" onClick={onReports}><Download size={15} /> <span>Reports</span></button>
        <button type="button" className="sdx-tbtn icon" onClick={onRefresh} title="Refresh data" aria-label="Refresh data"><RefreshCw size={15} /></button>
        <button type="button" className="sdx-tbtn primary" onClick={onOpenFilters}>
          <SlidersHorizontal size={15} /> <span>Filters</span>
          {activeFilters > 0 && <span className="sdx-count">{activeFilters}</span>}
        </button>
      </div>
    </motion.div>
  );
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/**
 * Hero banner for State Overview.
 * highlights: [{ label, value, hint, onClick? }] -- up to 3 headline numbers.
 */
export function StateHero({
  name, roleLabel, session = '2026-27', highlights = [], activeFilters = 0,
  filtersOpen, onToggleFilters, onTv, onReports, onRefresh,
}) {
  const today = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  return (
    <motion.section
      className="sdx-hero"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      aria-label="State overview summary"
    >
      <div className="sdx-hero-bg" aria-hidden="true">
        <span className="h1" /><span className="h2" /><span className="h3" />
        <span className="sdx-hero-grid" />
        <div className="sdx-hero-particles"><LoginParticles variant="network" className="sdx-particles-canvas" /></div>
      </div>

      <div className="sdx-hero-main">
        <div className="sdx-hero-text">
          <div className="sdx-hero-meta">
            <span className="sdx-live"><span className="dot" /> Live · Session {session}</span>
            <span className="sdx-date"><CalendarDays size={13} /> {today}</span>
          </div>
          <h1>{greeting()}, <span>{name || 'Administrator'}</span></h1>
          <p>
            Chhattisgarh Education Intelligence Command Centre
            {roleLabel && roleLabel !== name ? <> · <b>{roleLabel}</b></> : null}
          </p>
          <div className="sdx-hero-actions">
            <button type="button" className="sdx-btn primary" onClick={onToggleFilters} aria-expanded={filtersOpen}>
              <SlidersHorizontal size={15} />
              {filtersOpen ? 'Hide filters' : 'Filters'}
              {activeFilters > 0 && <span className="sdx-count">{activeFilters}</span>}
            </button>
            <button type="button" className="sdx-btn" onClick={onReports}><Download size={15} /> Reports</button>
            <button type="button" className="sdx-btn" onClick={onTv}><Tv size={15} /> TV Kiosk</button>
            <button type="button" className="sdx-btn icon" onClick={onRefresh} title="Refresh data" aria-label="Refresh data"><RefreshCw size={15} /></button>
          </div>
        </div>

        {highlights.length > 0 && (
          <ul className="sdx-hero-stats">
            {highlights.slice(0, 3).map((h, i) => (
              <motion.li
                key={h.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 + i * 0.08, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                onClick={h.onClick}
                className={h.onClick ? 'clickable' : undefined}
              >
                <span className="lbl">{h.label}</span>
                <strong><CountUpValue value={h.value} /></strong>
                {h.hint && <span className="hint">{h.hint}</span>}
                {h.onClick && <ArrowUpRight size={15} className="go" aria-hidden="true" />}
              </motion.li>
            ))}
          </ul>
        )}
      </div>
      <span className="sdx-hero-spark" aria-hidden="true"><Sparkles size={18} /></span>
    </motion.section>
  );
}
