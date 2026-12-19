-- Commerce tables: Google sign-in sessions, opaque payment orders, the
-- entitlements the shared idempotent grant writes, and the webhook dedupe.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  sid TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT,
  picture TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_email ON shipsite_sessions (email);

CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  store_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  tier TEXT NOT NULL,
  period TEXT NOT NULL,
  amount_usd TEXT NOT NULL,
  currency TEXT NOT NULL,
  buyer_sid TEXT,
  buyer_email TEXT,
  provider_session_id TEXT,
  provider_order_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_orders_buyer ON shipsite_orders (buyer_email, status);

CREATE TABLE IF NOT EXISTS shipsite_entitlements (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  order_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  amount_usd TEXT,
  currency TEXT,
  buyer_sid TEXT,
  buyer_email TEXT,
  granted_at TEXT NOT NULL,
  UNIQUE (store_id, mode, order_id)
);
CREATE INDEX IF NOT EXISTS idx_shipsite_entitlements_buyer ON shipsite_entitlements (buyer_email);

CREATE TABLE IF NOT EXISTS shipsite_applied_events (
  event_id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);
