import { useState, useCallback, useEffect, useId, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import {
  User, Lock, Eye, EyeOff, AlertCircle, Loader2, ShieldCheck,
  ChevronDown, BarChart3, School, Layers, Award, Sparkles, KeyRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import cgLogo from '../../assets/cglogo.png';
import './LoginPage.css';

// three.js is loaded only on screens wide enough to show the map
const CgMap3D = lazy(() => import('./CgMap3D'));
const WIDE = '(min-width: 961px)';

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
  const { login, ssoError } = useAuth();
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
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  const [district, setDistrict] = useState(null);
  const [mapState, setMapState] = useState('loading'); // loading | ready | failed

  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => { document.title = 'Sign in · Shiksha Drishti'; }, []);

  // A VSK browser sign-in that was refused (e.g. this role has no dashboard here).
  useEffect(() => { if (ssoError) setError(ssoError); }, [ssoError]);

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
      // Sent as typed: VSK teacher codes are matched exactly; SD usernames are lower-cased by the API.
      await login(username.trim(), password);
      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, username.trim());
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

  const userId = `${uid}-user`;
  const passId = `${uid}-pass`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="sd-login">
        {/* ── Brand side: the state in 3D ───────────────────────────── */}
        <section className="sd-brand-side" aria-label="Shiksha Drishti">
          <header className="sd-brand-top">
            <span className="sd-logo-ring"><img src={cgLogo} alt="Government of Chhattisgarh" /></span>
            <div>
              <div className="sd-brand-name">Shiksha Drishti</div>
              <div className="sd-brand-sub" lang="hi">शिक्षा दृष्टि</div>
            </div>
          </header>

          <div className="sd-hero">
            <h2 lang="hi">हर बच्चे की सीख,<br />एक नज़र में।</h2>
            <p>Assessments, report cards and learning outcomes for every school in Chhattisgarh, from the state office to the classroom.</p>
          </div>

          {wide && mapState !== 'failed' && (
            <div className={`sd-map ${mapState === 'ready' ? 'is-ready' : ''}`}>
              <Suspense fallback={null}>
                <CgMap3D
                  paused={focus !== null}
                  onHover={setDistrict}
                  onReady={() => setMapState('ready')}
                  onError={() => setMapState('failed')}
                />
              </Suspense>
            </div>
          )}

          {wide && mapState === 'ready' && (
            <div className="sd-map-caption" aria-hidden="true">
              <strong>{district || 'Chhattisgarh'}</strong>
              <span>{district ? 'District of Chhattisgarh' : '33 districts and 146 blocks'}</span>
            </div>
          )}

        </section>

        {/* ── Form side ─────────────────────────────────────────────── */}
        <main className="sd-form-side">
          <span className="sd-tricolor" aria-hidden="true" />
          <motion.div
            className="sd-form-wrap"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="sd-mobile-brand">
              <img src={cgLogo} alt="" />
              <span>Shiksha Drishti</span>
            </div>

            <div className="sd-heading">
              <h1>Sign in</h1>
              <p lang="hi">अपने खाते में प्रवेश करें</p>
            </div>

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

            <form className="sd-form" onSubmit={handleSubmit} noValidate>
              <Field id={userId} label="Username or official ID" icon={User} focused={focus === 'user'} filled={Boolean(username)} invalid={Boolean(error) && !username}>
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

              <button type="submit" className="sd-submit" disabled={loading}>
                {loading
                  ? <><Loader2 size={19} className="sd-spin" aria-hidden="true" /> Signing in…</>
                  : 'Sign in'}
              </button>
            </form>

            <div className={`sd-demo ${demoOpen ? 'is-open' : ''}`}>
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
                    <p className="sd-demo-note">Choosing an account fills the form. Press Sign in to continue.</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <footer className="sd-foot">
              <ShieldCheck size={15} aria-hidden="true" />
              <span>Use your Shiksha Drishti account, or the username / teacher code and password you use for VSK attendance. Only your username is remembered on this device, never your password.</span>
            </footer>
          </motion.div>
          <p className="sd-copyright">© Samagra Shiksha Chhattisgarh, Vidya Samiksha Kendra</p>
        </main>
      </div>
    </MotionConfig>
  );
}
