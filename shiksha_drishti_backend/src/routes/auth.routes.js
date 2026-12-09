const express = require('express');
const router = express.Router();
const asyncHandler = require('../utils/asyncHandler');
const authenticate = require('../middleware/auth');
const { login, ssoLogin, logout, me } = require('../controllers/auth.controller');

router.post('/login', asyncHandler(login));
// Browser sign-in with a VSK account: redeems the one-time /sso/authorize code.
router.post('/sso', asyncHandler(ssoLogin));
router.post('/logout', authenticate, asyncHandler(logout));
router.get('/me', authenticate, asyncHandler(me));

module.exports = router;
