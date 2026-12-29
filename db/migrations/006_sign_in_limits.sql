-- Failed sign-in counters. Keys are scrambled, and rows are dropped soon after their window ends.
CREATE TABLE IF NOT EXISTS kc_limits (
  key TEXT PRIMARY KEY,
  count INT NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);
