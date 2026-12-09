/**
 * Sign in with a VSK (attendance) account.
 *
 * The attendance API is the identity provider for every VSK portal (see its
 * docs/sso-login-guide.md). Shiksha Drishti is registered there as the web
 * client `shiksha_drishti`. Two ways in:
 *
 *   1. Password: the login form's username / teacher code and password are
 *      forwarded to POST <att>/auth/login. Used when no local sd_users account
 *      matches.
 *   2. Browser sign-in: the frontend picks up a one-time `code` from
 *      <att>/auth/sso/authorize and this backend redeems it at
 *      POST <att>/auth/sso/exchange.
 *
 * Either way the VSK identity is mapped to an SD role and area and kept in
 * sd_users (one row per VSK identity, keyed by sso_sub), so every existing
 * table, FK and scope check keeps working on sd_users.id.
 */
const pool = require('../config/db');

const BASE = (process.env.ATTENDANCE_SSO_URL || '').trim().replace(/\/+$/, '');
const CLIENT_ID = (process.env.ATTENDANCE_SSO_CLIENT_ID || 'shiksha_drishti').trim();
const TIMEOUT_MS = 15000;

class SsoError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const configured = () => Boolean(BASE);

// VSK dashboard roles -> SD role and the scope level that role works at.
const SYSTEM_ROLE_MAP = {
  Developer: { role: 'SUPER_ADMIN', scope: 'state' },
  stateAdmin: { role: 'STATE_ADMIN', scope: 'state' },
  state: { role: 'STATE_ADMIN', scope: 'state' },
  stateProgrammer: { role: 'STATE_ADMIN', scope: 'state' },
  Secretary: { role: 'STATE_ADMIN', scope: 'state' },
  districtAdmin: { role: 'DISTRICT_OFFICER', scope: 'district' },
  DEO: { role: 'DISTRICT_OFFICER', scope: 'district' },
  districtProgrammer: { role: 'DISTRICT_OFFICER', scope: 'district' },
  blockAdmin: { role: 'BLOCK_OFFICER', scope: 'block' },
  BEO: { role: 'BLOCK_OFFICER', scope: 'block' },
  clusterAdmin: { role: 'CAC', scope: 'cluster' },
  CAC: { role: 'CAC', scope: 'cluster' },
};

const DEVICE_CODES = new Set(['DEVICE_UUID_MISSING', 'DEVICE_NOT_REGISTERED', 'DEVICE_ASSIGNED_TO_ANOTHER_USER']);

// ── Schema: two columns on sd_users, added once (also in migrations/009) ──
let schemaReady = null;
function ensureSchema() {
  if (!schemaReady) {
    schemaReady = pool.query(`
      ALTER TABLE sd_users ADD COLUMN IF NOT EXISTS sso_sub TEXT;
      ALTER TABLE sd_users ADD COLUMN IF NOT EXISTS sso_read_only BOOLEAN NOT NULL DEFAULT false;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_sd_users_sso_sub ON sd_users (sso_sub);
    `).catch((err) => { schemaReady = null; throw err; });
  }
  return schemaReady;
}

// ── HTTP to the attendance API ────────────────────────────────────────────
async function post(path, body, ip) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const headers = { 'Content-Type': 'application/json' };
    // Without this every user shares this server's IP and its rate limit.
    if (ip) headers['X-Forwarded-For'] = ip;
    const res = await fetch(`${BASE}${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    let data = {};
    try { data = await res.json(); } catch { /* non-JSON error page */ }
    return { status: res.status, data };
  } catch (err) {
    console.error(`[VSK-SSO] ${path} unreachable:`, err.message);
    throw new SsoError(502, 'VSK sign-in service is not reachable right now. Please try again in a few minutes.', 'VSK_UNREACHABLE');
  } finally {
    clearTimeout(timer);
  }
}

function upstreamError(status, data) {
  const code = data?.error_code;
  if (status === 400 && /client_id/i.test(data?.error || '')) {
    return new SsoError(503, 'VSK sign-in is not enabled for Shiksha Drishti yet. Please use your Shiksha Drishti account.', 'VSK_CLIENT_NOT_REGISTERED');
  }
  if (status === 401) return new SsoError(401, 'Invalid username or password', code || 'AUTH_INVALID');
  if (status === 403 && DEVICE_CODES.has(code)) {
    return new SsoError(403,
      'This account is locked to its registered phone, so it cannot sign in here with a password. Sign in to the VSK attendance dashboard in this browser first, then open Shiksha Drishti. / यह खाता आपके पंजीकृत मोबाइल से जुड़ा है।',
      code);
  }
  if (status === 403 || status === 429) return new SsoError(status, data?.error || 'Sign-in was refused', code);
  console.error('[VSK-SSO] unexpected response', status, data?.error);
  return new SsoError(502, 'VSK sign-in failed. Please try again.', 'VSK_ERROR');
}

// The token's claims, used when the response carries no profile (an older
// exchange returns only { token }). Not verified: it came straight from the
// IdP over our own server-to-server call.
function claimsOf(token) {
  try {
    return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8')) || {};
  } catch {
    return {};
  }
}

// { type, sub, loginId, name, role, scope_type, scope_value, udise, read_only }
function identityFrom(data) {
  const claims = claimsOf(data.token);
  const teacher = data.teacher || (data.identity_type === 'teacher' || claims.teacher_code ? claims : null);
  if (teacher && teacher.teacher_code) {
    return {
      type: 'teacher',
      sub: `teacher:${teacher.teacher_code}`,
      loginId: String(teacher.teacher_code),
      name: teacher.teacher_name || null,
      role: teacher.role,
      udise: teacher.udise_cd ? String(teacher.udise_cd) : null,
    };
  }
  const user = data.user || claims;
  const id = user.id ?? user.system_user_id;
  if (id == null || !user.role) throw new SsoError(502, 'VSK sign-in returned an unexpected answer.', 'VSK_BAD_RESPONSE');
  return {
    type: 'system_user',
    sub: `sysuser:${id}`,
    loginId: String(user.username || id),
    name: user.full_name || null,
    role: user.role,
    scope_type: user.scope_type || null,
    scope_value: user.scope_value != null ? String(user.scope_value) : null,
    read_only: user.access?.access_level === 'read',
  };
}

// VSK identity -> the sd_users columns it gets.
async function mapIdentity(id) {
  if (id.type === 'teacher') {
    if (!id.udise) throw new SsoError(403, 'Your VSK account has no school linked to it.', 'SD_NO_SCHOOL');
    const school = await pool.query('SELECT 1 FROM sd_schools WHERE udise_code = $1', [id.udise]);
    if (!school.rowCount) {
      throw new SsoError(403, `Your school (UDISE ${id.udise}) is not in Shiksha Drishti yet.`, 'SD_SCHOOL_NOT_FOUND');
    }
    // Head masters run their school; every other staff member sees it read-only.
    return {
      role: 'SCHOOL_ADMIN',
      scope_type: 'school',
      scope_value: id.udise,
      primary_udise: id.udise,
      read_only: id.role !== 'headMaster',
    };
  }

  const rule = SYSTEM_ROLE_MAP[id.role];
  if (!rule) {
    throw new SsoError(403, `The VSK role "${id.role}" has no Shiksha Drishti dashboard.`, 'SD_ROLE_NOT_SUPPORTED');
  }
  if (rule.scope !== 'state' && (id.scope_type !== rule.scope || !id.scope_value)) {
    throw new SsoError(403, 'Your VSK account has no area assigned for Shiksha Drishti.', 'SD_NO_SCOPE');
  }
  return {
    role: rule.role,
    scope_type: rule.scope,
    scope_value: rule.scope === 'state' ? null : id.scope_value,
    primary_udise: null,
    read_only: Boolean(id.read_only),
  };
}

// Creates or refreshes the sd_users row for this VSK identity. Role and area
// follow VSK on every sign-in; is_active stays SD's own switch.
async function provisionUser(identity) {
  await ensureSchema();
  const m = await mapIdentity(identity);
  const username = `vsk:${identity.loginId}`.toLowerCase();
  const res = await pool.query(
    `INSERT INTO sd_users (username, password_hash, full_name, role, primary_udise, scope_type, scope_value, is_active, sso_sub, sso_read_only)
     VALUES ($1, '!vsk-sso', $2, $3, $4, $5, $6, true, $7, $8)
     ON CONFLICT (sso_sub) DO UPDATE SET
       full_name = COALESCE($9, sd_users.full_name),
       role = EXCLUDED.role,
       primary_udise = EXCLUDED.primary_udise,
       scope_type = EXCLUDED.scope_type,
       scope_value = EXCLUDED.scope_value,
       sso_read_only = EXCLUDED.sso_read_only,
       updated_at = now()
     RETURNING id`,
    [username, identity.name || identity.loginId, m.role, m.primary_udise, m.scope_type, m.scope_value, identity.sub, m.read_only, identity.name]
  );
  return res.rows[0].id;
}

/** Password sign-in through VSK. Returns { userId, bindCode }. */
async function loginWithPassword(loginId, password, ip) {
  const { status, data } = await post('/auth/login', { teacher_code: loginId, password, client_id: CLIENT_ID }, ip);
  if (status !== 200 || !data.token) throw upstreamError(status, data);
  const userId = await provisionUser(identityFrom(data));
  return { userId, bindCode: data.sso_bind_code || null };
}

/** Browser sign-in: redeem the one-time code. Returns { userId }. */
async function loginWithCode(code, ip) {
  const { status, data } = await post('/auth/sso/exchange', { client_id: CLIENT_ID, code }, ip);
  if (status === 401) throw new SsoError(401, 'Your VSK sign-in has expired. Please sign in again.', 'SSO_CODE_INVALID');
  if (status !== 200 || !data.token) throw upstreamError(status, data);
  const userId = await provisionUser(identityFrom(data));
  return { userId };
}

module.exports = { configured, ensureSchema, loginWithPassword, loginWithCode, SsoError, CLIENT_ID };
