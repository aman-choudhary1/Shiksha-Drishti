const pool = require('../config/db');
const redis = require('../config/redis');
const { comparePassword } = require('../utils/password');
const { signToken, expiryToSeconds } = require('../utils/jwt');
const { auditLog } = require('../utils/audit');
const { v4: uuidv4 } = require('uuid');
const vsk = require('../services/attendanceSso');

const ASSIGNMENTS_SQL = `SELECT ta.id, ta.school_udise, ta.class_id,
            c.class_name, c.class_num,
            s.school_name,
            ay.year_label,
            ay.is_active AS year_is_active,
            (SELECT COUNT(*) FROM sd_students st
             WHERE st.school_udise = ta.school_udise
               AND st.class_id = ta.class_id
               AND st.is_active = true) AS student_count
     FROM sd_teacher_assignments ta
     JOIN sd_classes c ON c.id = ta.class_id
     JOIN sd_schools s ON s.udise_code = ta.school_udise
     JOIN sd_academic_years ay ON ay.id = ta.academic_year_id
     WHERE ta.user_id = $1 AND ta.is_active = true
     ORDER BY ay.is_active DESC, c.class_num`;

const USER_SQL = `SELECT u.*, s.school_name, s.block_name, s.district_name
                  FROM sd_users u
                  LEFT JOIN sd_schools s ON s.udise_code = u.primary_udise`;

/**
 * Starts a session for an sd_users row: single-session key in Redis, JWT,
 * last-login stamp, audit entry. Returns the login response body.
 */
async function issueSession(user, req, action = 'LOGIN') {
  const jti = uuidv4();
  const ttl = expiryToSeconds(process.env.JWT_EXPIRES_IN || '12h');
  await redis.set(`session:${user.id}`, jti, 'EX', ttl);

  const readOnly = Boolean(user.sso_read_only);
  const token = signToken({
    jti,
    user_id: user.id,
    username: user.username,
    full_name: user.full_name,
    role: user.role,
    primary_udise: user.primary_udise,
    scope_type: user.scope_type,
    scope_value: user.scope_value,
    ...(readOnly && { read_only: true }),
  });

  await pool.query(`UPDATE sd_users SET last_login_at = now() WHERE id = $1`, [user.id]);
  await auditLog({ userId: user.id, username: user.username, action, entityType: 'user', entityId: user.id, req });

  const assignRes = await pool.query(ASSIGNMENTS_SQL, [user.id]);

  return {
    token,
    user: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      primary_udise: user.primary_udise,
      school_name: user.school_name,
      block_name: user.block_name,
      district_name: user.district_name,
      scope_type: user.scope_type,
      scope_value: user.scope_value,
      read_only: readOnly,
      vsk_account: Boolean(user.sso_sub),
    },
    assignments: assignRes.rows,
  };
}

function sendSsoError(res, err) {
  if (!(err instanceof vsk.SsoError)) throw err;
  return res.status(err.status).json({ error: err.message, error_code: err.code });
}

async function sessionForVskUser(userId, req, action) {
  const userRes = await pool.query(`${USER_SQL} WHERE u.id = $1`, [userId]);
  const user = userRes.rows[0];
  if (!user.is_active) {
    throw new vsk.SsoError(403, 'Your Shiksha Drishti access has been switched off. Please contact the administrator.', 'SD_ACCOUNT_INACTIVE');
  }
  return issueSession(user, req, action);
}

/**
 * POST /api/auth/login
 * Accepts: { username, password }. username is an SD username, or a VSK
 * (attendance) username / teacher code.
 * Returns: { token, user, assignments } (+ sso_bind_code for a VSK sign-in)
 */
async function login(req, res) {
  const { username, password } = req.body;

  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Username and password are required' });
  }
  const loginId = username.trim();

  await vsk.ensureSchema();
  // Local SD accounts first. VSK-provisioned rows have no password here.
  const userRes = await pool.query(`${USER_SQL} WHERE u.username = $1 AND u.sso_sub IS NULL`, [loginId.toLowerCase()]);
  const local = userRes.rows[0];

  if (local) {
    if (!local.is_active) {
      return res.status(403).json({ error: 'Your account has been deactivated. Please contact the administrator.' });
    }
    if (await comparePassword(password, local.password_hash)) {
      return res.json(await issueSession(local, req));
    }
  }

  // No local account, or its password did not match: try the VSK account.
  if (!vsk.configured()) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  try {
    const { userId, bindCode } = await vsk.loginWithPassword(loginId, password, req.ip);
    const session = await sessionForVskUser(userId, req, 'LOGIN_VSK');
    return res.json({ ...session, sso_bind_code: bindCode || undefined });
  } catch (err) {
    if (local && err instanceof vsk.SsoError && err.status === 401) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    return sendSsoError(res, err);
  }
}

/**
 * POST /api/auth/sso  { code }
 * Browser sign-in: the frontend got a one-time code from the VSK
 * /sso/authorize redirect; redeem it and start an SD session.
 */
async function ssoLogin(req, res) {
  const { code } = req.body || {};
  if (!vsk.configured()) {
    return res.status(503).json({ error: 'VSK sign-in is not enabled on this server', error_code: 'VSK_NOT_CONFIGURED' });
  }
  if (!code || typeof code !== 'string' || code.length > 512) {
    return res.status(400).json({ error: 'code is required' });
  }
  try {
    const { userId } = await vsk.loginWithCode(code, req.ip);
    return res.json(await sessionForVskUser(userId, req, 'LOGIN_VSK_SSO'));
  } catch (err) {
    return sendSsoError(res, err);
  }
}


/**
 * POST /api/auth/logout
 */
async function logout(req, res) {
  if (req.user) {
    await redis.del(`session:${req.user.id}`);
    await auditLog({
      userId: req.user.id,
      username: req.user.username,
      action: 'LOGOUT',
      entityType: 'user',
      entityId: req.user.id,
      req,
    });
  }
  res.json({ message: 'Logged out successfully' });
}

/**
 * GET /api/auth/me
 * Returns current user profile + active academic year assignments
 */
async function me(req, res) {
  const userId = req.user.id;
  await vsk.ensureSchema();

  const userRes = await pool.query(
    `SELECT u.id, u.username, u.full_name, u.email, u.mobile, u.role,
            u.primary_udise, u.scope_type, u.scope_value,
            u.last_login_at, u.created_at,
            u.sso_read_only AS read_only, (u.sso_sub IS NOT NULL) AS vsk_account,
            s.school_name, s.block_name, s.district_name, s.cluster_name,
            s.latitude, s.longitude, s.hos_name
     FROM sd_users u
     LEFT JOIN sd_schools s ON s.udise_code = u.primary_udise
     WHERE u.id = $1`,
    [userId]
  );

  if (!userRes.rowCount) {
    return res.status(404).json({ error: 'User not found' });
  }

  const user = userRes.rows[0];

  // Get active year assignments
  const assignRes = await pool.query(ASSIGNMENTS_SQL, [userId]);

  return res.json({
    user,
    assignments: assignRes.rows,
  });
}

module.exports = { login, ssoLogin, logout, me };
