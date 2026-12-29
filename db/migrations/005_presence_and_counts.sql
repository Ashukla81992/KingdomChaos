-- Presence: when each seated player last polled their room ({"p1": <ms>, ...}).
ALTER TABLE kc_rooms ADD COLUMN IF NOT EXISTS seen JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Daily totals (visits, rooms, joins, finished matches). No account, room or device is stored.
CREATE TABLE IF NOT EXISTS kc_daily (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name)
);
