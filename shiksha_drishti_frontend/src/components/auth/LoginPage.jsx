import { useState, useCallback, useEffect, useId, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  motion, AnimatePresence, MotionConfig, useMotionValue, useSpring, useTransform, useInView, animate, useReducedMotion,
} from 'framer-motion';
import {
  User, Lock, Eye, EyeOff, ArrowRight, AlertCircle, Loader2, ShieldCheck,
  ChevronDown, BarChart3, School, Layers, Award, Sparkles, KeyRound, CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import lessonSvg from '../../assets/Lesson.svg';
import cgLogo from '../../assets/cglogo.png';
import LoginParticles from './LoginParticles';
import './LoginPage.css';

/* ─── Small animated pieces ──────────────────────────────────── */

// "146+" counts 0 → 146 and keeps its "+", "59K+" keeps "K+", once in view.
function CountUp({ text }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const match = String(text).match(/^(\d+)(.*)$/);
  const numeric = Boolean(match);
  const target = match ? Number(match[1]) : 0;
  const suffix = match ? match[2] : text;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!inView || !numeric || reduce) return undefined;
    const controls = animate(0, target, { duration: 1.4, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => setN(Math.round(v)) });
    return () => controls.stop();
  }, [inView, target, reduce, numeric]);
  const shown = reduce ? target : n; // no counting when the OS asks for less motion
  return <strong ref={ref}>{numeric ? `${shown}${suffix}` : text}</strong>;
}

// Headline words rise out of a soft blur one after another.
function RevealWords({ text, className, delay = 0 }) {
  return (
    <span className={className}>
      {/* The space sits between the inline-block words, not inside them:
          trailing spaces inside an inline-block collapse and glue words together. */}
      {text.split(' ').map((w, i, all) => (
        <span key={`${w}-${i}`}>
          <motion.span
            className="sd-word"
            initial={{ opacity: 0, y: '0.5em', filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.6, delay: delay + i * 0.09, ease: [0.22, 1, 0.36, 1] }}
          >
            {w}
          </motion.span>
          {i < all.length - 1 ? ' ' : null}
        </span>
      ))}
    </span>
  );
}

// "For State · District · Block … officers", one level at a time.
const LEVELS = ['State', 'District', 'Block', 'Cluster', 'School'];
function RotatingLevel() {
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return undefined;
    const t = setInterval(() => setI((x) => (x + 1) % LEVELS.length), 2200);
    return () => clearInterval(t);
  }, [reduce]);
  return (
    <span className="sd-rotate" aria-label="For State, District, Block, Cluster and School officers">
      For{' '}
      <span className="sd-rotate-slot" aria-hidden="true">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.b
            key={LEVELS[i]}
            initial={{ y: '100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '-100%', opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            {LEVELS[i]}
          </motion.b>
        </AnimatePresence>
      </span>{' '}
      officers
    </span>
  );
}

// Remembers only the username on this device -- never the password.
const REMEMBER_KEY = 'sd_remember_username';

const DEMO_ACCOUNTS = [
  { label: 'State Admin', user: 'admin', icon: Sparkles, tone: 'emerald' },
  { label: 'District Officer (DEO)', user: 'district.raipur', icon: BarChart3, tone: 'sky' },
  { label: 'Block Officer (BEO)', user: 'beo.abhanpur', icon: School, tone: 'violet' },
  { label: 'Cluster (CAC)', user: 'cac.raipur', icon: Layers, tone: 'amber' },
  { label: 'Principal · Raipur', user: 'principal.raipur', icon: School, tone: 'sky' },
  { label: 'Principal · Durg', user: 'principal.durg', icon: School, tone: 'indigo' },
  { label: 'Teacher · Ananya', user: 'teacher.ananya', icon: Award, tone: 'rose' },
];
const DEMO_PASSWORD = 'Admin@123';

const STATS = [
  { value: '33', label: 'Districts', hi: 'ज़िले' },
  { value: '146+', label: 'Blocks', hi: 'ब्लॉक' },
  { value: '59K+', label: 'Schools', hi: 'स्कूल' },
  { value: '56L+', label: 'Students', hi: 'विद्यार्थी' },
];

const rise = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};
const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.1 } } };

function Field({ id, label, icon: Icon, children, focused, filled, invalid }) {
  return (
    <div className={`sd-field ${focused ? 'is-focused' : ''} ${filled ? 'is-filled' : ''} ${invalid ? 'is-invalid' : ''}`}>
      <Icon className="sd-field-icon" size={18} aria-hidden="true" />
      {children}
      <label htmlFor={id} className="sd-field-label">{label}</label>
    </div>
  );
}

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const uid = useId();

  const [username, setUsername] = useState(() => {
    try { return localStorage.getItem(REMEMBER_KEY) || ''; } catch { return ''; }
  });
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => {
    try { return Boolean(localStorage.getItem(REMEMBER_KEY)); } catch { return false; }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [focus, setFocus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [demoOpen, setDemoOpen] = useState(false);

  useEffect(() => { document.title = 'Sign in · Shiksha Drishti'; }, []);

  const fail = (msg) => { setError(msg); setShakeKey((k) => k + 1); };

  const handleSubmit = useCallback(async (e) => {
    e?.preventDefault();
    if (!username.trim() || !password) {
      fail('Please enter your username and password. / कृपया यूज़रनेम और पासवर्ड दर्ज करें।');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(username.trim().toLowerCase(), password);
      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, username.trim().toLowerCase());
        else localStorage.removeItem(REMEMBER_KEY);
      } catch { /* private mode: nothing to remember */ }
      navigate('/dashboard');
    } catch (err) {
      fail(err.response?.data?.error || err.message || 'Sign-in failed. Please check your username and password.');
    } finally {
      setLoading(false);
    }
  }, [username, password, remember, login, navigate]);

  const applyDemo = (acc) => {
    setUsername(acc.user);
    setPassword(DEMO_PASSWORD);
    setError('');
  };

  const trackCaps = (e) => setCapsOn(Boolean(e.getModifierState?.('CapsLock')));

  // Pointer parallax on the brand side: the illustration, orbits and chips
  // shift a little against the pointer, at different depths.
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 60, damping: 18 });
  const sy = useSpring(py, { stiffness: 60, damping: 18 });
  const coreX = useTransform(sx, (v) => v * 14);
  const coreY = useTransform(sy, (v) => v * 14);
  const chipX = useTransform(sx, (v) => v * -26);
  const chipY = useTransform(sy, (v) => v * -26);
  const orbitX = useTransform(sx, (v) => v * 6);
  const orbitY = useTransform(sy, (v) => v * 6);
  const onBrandMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    px.set(((e.clientX - r.left) / r.width - 0.5) * 2);
    py.set(((e.clientY - r.top) / r.height - 0.5) * 2);
  };
  const onBrandLeave = () => { px.set(0); py.set(0); };
  const userId = `${uid}-user`;
  const passId = `${uid}-pass`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="sd-login">
        {/* ── Brand side: deep teal gradient, aurora light, orbiting chips ── */}
        <section className="sd-brand-side" aria-label="About Shiksha Drishti" onMouseMove={onBrandMove} onMouseLeave={onBrandLeave}>
          <div className="sd-aurora" aria-hidden="true">
            <span className="a1" /><span className="a2" /><span className="a3" />
          </div>
          <span className="sd-lines" aria-hidden="true" />
          <div className="sd-particles" aria-hidden="true"><LoginParticles variant="network" className="sd-particles-canvas" /></div>

          <motion.div className="sd-brand-inner" variants={stagger} initial="hidden" animate="show">
            <motion.div variants={rise} className="sd-brand-top">
              <span className="sd-logo-ring"><img src={cgLogo} alt="Government of Chhattisgarh" /></span>
              <div>
                <div className="sd-brand-name">Shiksha Drishti</div>
                <div className="sd-brand-sub">शिक्षा दृष्टि · Samagra Shiksha Chhattisgarh</div>
              </div>
            </motion.div>

            <motion.div variants={rise} className="sd-hero-text">
              <span className="sd-pill"><span className="sd-live" /> <RotatingLevel /></span>
              <h2 aria-label="हर बच्चे की सीख, एक नज़र में।">
                <RevealWords text="हर बच्चे की सीख," delay={0.15} />
                <br />
                <RevealWords text="एक नज़र में।" className="sd-gold" delay={0.5} />
              </h2>
              <p>From the state down to every classroom — assessments, report cards and learning outcomes in one place.</p>
            </motion.div>

            <motion.div variants={rise} className="sd-visual">
              <motion.span className="sd-orbit-wrap" style={{ x: orbitX, y: orbitY }} aria-hidden="true">
                <span className="sd-orbit o1"><span className="sd-orbit-dot" /></span>
                <span className="sd-orbit o2"><span className="sd-orbit-dot amber" /></span>
              </motion.span>
              <motion.div className="sd-visual-core" style={{ x: coreX, y: coreY }}>
                <span className="sd-core-glow" aria-hidden="true" />
                <img src={lessonSvg} alt="" />
              </motion.div>
              <motion.div className="sd-chip-layer" style={{ x: chipX, y: chipY }} aria-hidden="true">
                <div className="sd-chip ch1"><CheckCircle2 size={14} /> Student progress</div>
                <div className="sd-chip ch2"><BarChart3 size={14} /> Live scorecards</div>
                <div className="sd-chip ch3"><Layers size={14} /> District rankings</div>
              </motion.div>
            </motion.div>

            <motion.ul variants={rise} className="sd-stats">
              {STATS.map((s, i) => (
                <motion.li key={s.label} whileHover={{ y: -3 }} style={{ '--i': i }}>
                  <CountUp text={s.value} />
                  <span>{s.label}</span>
                </motion.li>
              ))}
            </motion.ul>
          </motion.div>
        </section>

        {/* ── Form side ─────────────────────────────────────────────── */}
        <main className="sd-form-side">
          <div className="sd-particles soft" aria-hidden="true"><LoginParticles variant="bubbles" className="sd-particles-canvas" /></div>
          <span className="sd-tricolor" aria-hidden="true" />
          <motion.div className="sd-form-wrap" variants={stagger} initial="hidden" animate="show">
            <motion.div variants={rise} className="sd-mobile-brand">
              <img src={cgLogo} alt="" />
              <span>Shiksha Drishti</span>
            </motion.div>

            <motion.div variants={rise} className="sd-heading">
              <span className="sd-kicker"><Sparkles size={14} /> Vidya Samiksha Kendra</span>
              <h1>Welcome back</h1>
              <p>Sign in to your account · अपने खाते में साइन इन करें</p>
            </motion.div>

            <AnimatePresence>
              {error && (
                <motion.div
                  key={shakeKey}
                  className="sd-alert"
                  role="alert"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, x: [0, -8, 8, -5, 5, 0] }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.45 }}
                >
                  <AlertCircle size={18} aria-hidden="true" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.form variants={rise} className="sd-form" onSubmit={handleSubmit} noValidate>
              <Field id={userId} label="Username / Official ID" icon={User} focused={focus === 'user'} filled={Boolean(username)} invalid={Boolean(error) && !username}>
                <input
                  id={userId} className="sd-input" type="text" value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  onFocus={() => setFocus('user')} onBlur={() => setFocus(null)}
                  autoComplete="username" autoCapitalize="none" spellCheck={false}
                  autoFocus={!username} placeholder=" "
                />
              </Field>

              <Field id={passId} label="Password" icon={Lock} focused={focus === 'pass'} filled={Boolean(password)} invalid={Boolean(error) && !password}>
                <input
                  id={passId} className="sd-input" type={showPassword ? 'text' : 'password'} value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onFocus={() => setFocus('pass')} onBlur={() => { setFocus(null); setCapsOn(false); }}
                  onKeyUp={trackCaps} onKeyDown={trackCaps}
                  autoComplete="current-password" autoFocus={Boolean(username)} placeholder=" "
                  aria-describedby={capsOn ? `${passId}-caps` : undefined}
                />
                <button
                  type="button" className="sd-eye" onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </Field>

              <AnimatePresence>
                {capsOn && (
                  <motion.div
                    id={`${passId}-caps`} className="sd-caps"
                    initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                  >
                    <KeyRound size={14} aria-hidden="true" /> Caps Lock is on
                  </motion.div>
                )}
              </AnimatePresence>

              <label className="sd-check">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                <span className="sd-check-box" aria-hidden="true" />
                Remember my username
              </label>

              <motion.button
                type="submit" className="sd-submit" disabled={loading}
                whileHover={loading ? undefined : { y: -2 }} whileTap={loading ? undefined : { scale: 0.985 }}
              >
                {loading
                  ? <><Loader2 size={19} className="sd-spin" aria-hidden="true" /> Signing in…</>
                  : <>Sign in <span className="sd-submit-arrow"><ArrowRight size={17} aria-hidden="true" /></span></>}
              </motion.button>
            </motion.form>

            <motion.div variants={rise} className={`sd-demo ${demoOpen ? 'is-open' : ''}`}>
              <button
                type="button" className="sd-demo-toggle" onClick={() => setDemoOpen((v) => !v)}
                aria-expanded={demoOpen} aria-controls={`${uid}-demo`}
              >
                <span>Try a demo account</span>
                <ChevronDown size={16} className="sd-demo-chev" aria-hidden="true" />
              </button>
              <AnimatePresence initial={false}>
                {demoOpen && (
                  <motion.div
                    id={`${uid}-demo`} className="sd-demo-list"
                    initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.25 }}
                  >
                    <div className="sd-demo-grid">
                      {DEMO_ACCOUNTS.map((acc) => {
                        const Icon = acc.icon;
                        const active = username === acc.user;
                        return (
                          <button
                            key={acc.user} type="button"
                            className={`sd-demo-chip tone-${acc.tone} ${active ? 'is-active' : ''}`}
                            onClick={() => applyDemo(acc)} aria-pressed={active}
                          >
                            <Icon size={14} aria-hidden="true" />
                            <span>{acc.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="sd-demo-note">Fills the form — press Sign in to continue.</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            <motion.footer variants={rise} className="sd-foot">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>Secure sign-in · State, District, Block, Cluster, School &amp; Teacher users</span>
            </motion.footer>
          </motion.div>
          <p className="sd-copyright">© Samagra Shiksha Chhattisgarh · Vidya Samiksha Kendra</p>
        </main>
      </div>
    </MotionConfig>
  );
}
