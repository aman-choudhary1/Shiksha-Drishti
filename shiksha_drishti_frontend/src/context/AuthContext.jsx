import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../services/api';
import { createVskSso } from '../services/vskSso';

// Sign in with VSK: a browser already signed in to another VSK portal opens
// Shiksha Drishti without a password. Started at module load, before the
// router can drop ?code= from the URL, and only when there is no session here.
const sso = createVskSso('shiksha_drishti');
const ssoStart = localStorage.getItem('sd_token')
  ? null
  : sso.start((code) => authApi.sso(code).then((res) => res.data));

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sd_user')); } catch { return null; }
  });
  const [token, setToken] = useState(() => localStorage.getItem('sd_token'));
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ssoPending, setSsoPending] = useState(Boolean(ssoStart));
  const [ssoError, setSsoError] = useState('');

  const saveSession = useCallback((data) => {
    localStorage.setItem('sd_token', data.token);
    localStorage.setItem('sd_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    setAssignments(data.assignments || []);
  }, []);

  const login = useCallback(async (username, password) => {
    const res = await authApi.login({ username, password });
    saveSession(res.data);
    // A VSK account: remember the sign-in in this browser so the other
    // VSK portals open without a password. No-op for an SD account.
    await sso.bind(res.data.sso_bind_code);
    return res.data.user;
  }, [saveSession]);

  // Finish a browser sign-in started at module load.
  useEffect(() => {
    if (!ssoStart) return undefined;
    let live = true;
    ssoStart
      .then((data) => { if (live && data?.token) saveSession(data); })
      .catch((err) => { if (live) setSsoError(err.response?.data?.error || 'VSK sign-in failed. Please sign in with your password.'); })
      .finally(() => { if (live) { setSsoPending(false); setLoading(false); } });
    return () => { live = false; };
  }, [saveSession]);


  const clearSession = useCallback(() => {
    localStorage.removeItem('sd_token');
    localStorage.removeItem('sd_user');
    setToken(null);
    setUser(null);
    setAssignments([]);
  }, []);

  const logout = useCallback(async () => {
    try {
      const currentToken = localStorage.getItem('sd_token');
      if (currentToken) {
        await authApi.logout();
      }
    } catch {
      /* ignore */
    } finally {
      clearSession();
      // End this browser's VSK sign-in too, so the next portal asks for a password.
      await sso.logout();
    }
  }, [clearSession]);

  // Refresh user profile + assignments
  const refreshMe = useCallback(async () => {
    const currentToken = localStorage.getItem('sd_token');
    if (!currentToken) {
      if (!ssoStart) setLoading(false);
      return;
    }
    try {
      const res = await authApi.me();
      setUser(res.data.user);
      setAssignments(res.data.assignments || []);
      localStorage.setItem('sd_user', JSON.stringify(res.data.user));
    } catch (err) {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => { refreshMe(); }, [refreshMe]);

  // Listen for unauthorized events
  useEffect(() => {
    const handler = () => clearSession();
    window.addEventListener('sd:unauthorized', handler);
    return () => window.removeEventListener('sd:unauthorized', handler);
  }, [clearSession]);

  return (
    <AuthContext.Provider value={{ user, token, assignments, loading, ssoPending, ssoError, login, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
