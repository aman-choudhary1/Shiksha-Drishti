-- ==========================================================================
-- 009_vsk_sso.sql
-- Sign in with a VSK (attendance) account. One sd_users row per VSK
-- identity, keyed by its IdP subject (teacher:<code> / sysuser:<id>).
-- Also applied at start-up by src/services/attendanceSso.js ensureSchema().
-- ==========================================================================

ALTER TABLE sd_users ADD COLUMN IF NOT EXISTS sso_sub TEXT;
ALTER TABLE sd_users ADD COLUMN IF NOT EXISTS sso_read_only BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sd_users_sso_sub ON sd_users (sso_sub);
