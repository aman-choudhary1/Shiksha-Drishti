const ApiResponse = require('../utils/apiResponse');

/**
 * Authentication middleware for Administrator endpoints
 * Accepts API key via 'x-api-key' header or 'Authorization: Bearer <key>'
 */
function requireAdminAuth(req, res, next) {
  const configuredKey = process.env.ADMIN_API_KEY || 'vsk_admin_secret_key_2026';
  
  const headerApiKey = req.headers['x-api-key'];
  const authHeader = req.headers['authorization'];
  let bearerToken = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    bearerToken = authHeader.substring(7).trim();
  }

  const providedKey = headerApiKey || bearerToken;

  if (!providedKey) {
    return ApiResponse.error(
      res,
      'Authentication required. Provide an administrative API key via x-api-key or Authorization Bearer header.',
      401
    );
  }

  if (providedKey !== configuredKey) {
    return ApiResponse.error(
      res,
      'Invalid administrative credentials or insufficient authorization.',
      403
    );
  }

  req.admin = { role: 'admin', authorizedAt: new Date() };
  next();
}

/**
 * Optional admin auth for endpoints that behave differently for public vs admin
 * (e.g. including or suppressing correct answers)
 */
function optionalAdminAuth(req, res, next) {
  const configuredKey = process.env.ADMIN_API_KEY || 'vsk_admin_secret_key_2026';
  const headerApiKey = req.headers['x-api-key'];
  const authHeader = req.headers['authorization'];
  let bearerToken = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    bearerToken = authHeader.substring(7).trim();
  }

  const providedKey = headerApiKey || bearerToken;
  if (providedKey && providedKey === configuredKey) {
    req.isAdmin = true;
  } else {
    req.isAdmin = false;
  }
  next();
}

module.exports = {
  requireAdminAuth,
  optionalAdminAuth,
};
