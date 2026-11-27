// Shared building blocks for every State dashboard section, so each page has
// the same look as "State Overview": the gradient KPI cards (.sdx-kpi), soft
// white section cards (.sdx-card), a light banner at the top of each page
// (.sdx-page-head), tidy tables (.sdx-table) and one chart tooltip.
// Presentation only -- data and actions come from the callers.
import { motion } from 'framer-motion';
import { KeyboardArrowRight } from '@mui/icons-material';
import { CountUpValue } from './stateUi';
import './StateDashboardV2.css';
import './StateSections.css';

/* Chart colours used across the State pages (indigo, sky, emerald, amber,
   rose, violet, teal, pink). */
export const CHART_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#14b8a6', '#ec4899'];

/* Score → colour, the same bands everywhere (≥75 / ≥60 / ≥40 / below). */
export function scoreColor(pct) {
  const v = Number(pct) || 0;
  if (v >= 75) return '#059669';
  if (v >= 60) return '#4f46e5';
  if (v >= 40) return '#d97706';
  return '#e11d48';
}

/* Axis / grid props so every chart reads the same. */
export const axisProps = { tick: { fontSize: 11, fill: '#64748b', fontWeight: 600 }, stroke: '#e2e8f0', tickLine: false };
export const gridProps = { strokeDasharray: '4 4', stroke: '#eef2f7', vertical: false };

const gridVariants = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.07, delayChildren: 0.03 } } };
const cardVariants = {
  hidden: { opacity: 0, y: 18, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 260, damping: 22 } },
};

/* A row of KPI cards: 1 column on phones, 2 on tablets, `cols` on desktop. */
export function KpiGrid({ children, cols = 4 }) {
  return (
    <motion.div className="sdx-kpi-grid" style={{ '--cols': cols }} variants={gridVariants} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

/* KPI card with the liquid wave. `progress` (0-100) sets the thin bar and
   the water level; otherwise `waveTop` sets a fixed level. */
export function KpiCard({ label, value, sub, color = '#4f46e5', gradientTo, waveTop = '62%', icon, badge, onClick, progress }) {
  const hasBar = typeof progress === 'number' && Number.isFinite(progress);
  const waterTop = hasBar ? `${100 - Math.max(8, Math.min(92, progress))}%` : waveTop;
  return (
    <motion.div variants={cardVariants} whileTap={onClick ? { scale: 0.985 } : undefined} style={{ height: '100%', minWidth: 0 }}>
      <div
        className={`sdx-kpi ${onClick ? 'clickable' : ''}`}
        style={{ '--c': color, '--c2': gradientTo || color }}
        onClick={onClick}
        onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
      >
        <div className="liquid-wave-container" aria-hidden="true">
          <div className="liquid-wave" style={{ top: waterTop, backgroundColor: color }} />
        </div>
        <div className="sdx-kpi-top">
          <span className="sdx-kpi-icon" aria-hidden="true">{icon}</span>
          {badge && <span className="sdx-kpi-badge" title={String(badge)}>{badge}</span>}
        </div>
        <div className="sdx-kpi-label" title={String(label)}>{label}</div>
        <div className="sdx-kpi-value"><CountUpValue value={value} /></div>
        {hasBar && (
          <div className="sdx-kpi-bar" aria-hidden="true">
            <span style={{ width: `${Math.max(2, Math.min(100, progress))}%` }} />
          </div>
        )}
        <div className="sdx-kpi-foot">
          <span className="sdx-kpi-sub" title={typeof sub === 'string' ? sub : undefined}>{sub}</span>
          {onClick && <span className="sdx-kpi-go" aria-hidden="true"><KeyboardArrowRight sx={{ fontSize: 18 }} /></span>}
        </div>
      </div>
    </motion.div>
  );
}

/* Light banner at the top of a section: gradient icon, title, one line of
   context, optional chips and actions on the right. */
export function PageHead({ icon, title, subtitle, color = '#4f46e5', color2 = '#8b5cf6', chips, actions }) {
  return (
    <motion.div
      className="sdx-page-head"
      style={{ '--c': color, '--c2': color2 }}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="sdx-page-head-bg" aria-hidden="true"><span /><span /></div>
      <div className="sdx-page-head-main">
        <span className="sdx-page-head-icon" aria-hidden="true">{icon}</span>
        <div className="sdx-page-head-text">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
          {chips && <div className="sdx-page-head-chips">{chips}</div>}
        </div>
      </div>
      {actions && <div className="sdx-page-head-actions">{actions}</div>}
    </motion.div>
  );
}

/* White section card with a header (gradient icon, title, subtitle, action). */
export function SectionCard({ icon, title, subtitle, action, color = '#4f46e5', children, delay = 0, className = '', style, bodyStyle }) {
  return (
    <motion.section
      className={`sdx-section ${className}`}
      style={{ '--c': color, ...style }}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: delay * 0.06, ease: 'easeOut' }}
    >
      {(title || action) && (
        <header className="sdx-section-head">
          <div className="sdx-section-title">
            {icon && <span className="sdx-section-icon" aria-hidden="true">{icon}</span>}
            <div>
              <h3>{title}</h3>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          {action && <div className="sdx-section-action">{action}</div>}
        </header>
      )}
      <div className="sdx-section-body" style={bodyStyle}>{children}</div>
    </motion.section>
  );
}

/* Small coloured pill (status, tier, badge). */
export function Pill({ color = '#4f46e5', children, solid = false }) {
  return <span className={`sdx-pill ${solid ? 'solid' : ''}`} style={{ '--c': color }}>{children}</span>;
}

/* Tooltip for every Recharts chart on the State pages. `unit` is added after
   numbers unless the series name already says it is a count. */
export function ChartTooltip({ active, payload, label, unit = '%' }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="sdx-tip">
      {label !== undefined && <div className="sdx-tip-title">{label}</div>}
      {payload.filter((p) => p.value !== null && p.value !== undefined).map((p) => (
        <div className="sdx-tip-row" key={p.dataKey || p.name}>
          <span className="sdx-tip-dot" style={{ background: p.color || p.fill || p.payload?.fill }} />
          <span className="sdx-tip-name">{p.name}</span>
          <b>
            {typeof p.value === 'number' ? Number(p.value).toLocaleString('en-IN', { maximumFractionDigits: 1 }) : p.value}
            {typeof p.value === 'number' && !/count|students|number|teachers|schools/i.test(String(p.name)) ? unit : ''}
          </b>
        </div>
      ))}
    </div>
  );
}

/* Empty / loading placeholder that keeps the card's height. */
export function ChartEmpty({ height = 260, children = 'No data for the selected filters.' }) {
  return <div className="sdx-empty" style={{ minHeight: height }}>{children}</div>;
}
