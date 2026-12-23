-- 0003: Lookalike Plus subscription grants. A one-time Full Report grant keeps
-- period and expires_at NULL (it never lapses); a Plus grant carries its
-- billing period and the instant access ends — grant time plus one period and
-- a few days of grace, so a slightly late renewal webhook never drops a
-- paying subscriber mid-cycle. Apply to preview and production:
--   npx wrangler d1 migrations apply DB --env preview --remote
--   npx wrangler d1 migrations apply DB --env production --remote

ALTER TABLE shipsite_entitlements ADD COLUMN period TEXT;
ALTER TABLE shipsite_entitlements ADD COLUMN expires_at TEXT;
