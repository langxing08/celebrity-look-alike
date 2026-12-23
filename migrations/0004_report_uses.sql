-- Deep reports a buyer has opened. One row per buyer per calendar month;
-- 'lifetime' marks the single redemption of a one-time Full Report. The free
-- tier never appears here (the server keeps no usage ledger for it).
CREATE TABLE IF NOT EXISTS shipsite_report_uses (
  buyer_key TEXT NOT NULL,
  month TEXT NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (buyer_key, month)
);
