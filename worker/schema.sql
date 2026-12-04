-- Visitor & click events for masroor.info (no IP addresses are stored)
CREATE TABLE IF NOT EXISTS events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           INTEGER NOT NULL,          -- epoch milliseconds (UTC)
  day          TEXT    NOT NULL,          -- YYYY-MM-DD in the reporting time zone
  hour         INTEGER NOT NULL,          -- 0-23 in the reporting time zone
  type         TEXT    NOT NULL,          -- pageview | click | engage
  name         TEXT,                      -- click target, e.g. click-call
  path         TEXT,
  ref          TEXT,                      -- referring site (host)
  utm_source   TEXT,
  utm_medium   TEXT,
  utm_campaign TEXT,
  country      TEXT,                      -- ISO code, e.g. US
  region       TEXT,                      -- state / province
  city         TEXT,
  lat          REAL,
  lon          REAL,
  browser      TEXT,
  os           TEXT,
  device       TEXT,                      -- mobile | tablet | desktop
  lang         TEXT,
  screen       TEXT,
  dur          INTEGER,                   -- engaged milliseconds (engage events)
  vid          TEXT,                      -- random anonymous visitor id
  sid          TEXT                       -- random per-tab session id
);
CREATE INDEX IF NOT EXISTS idx_events_ts   ON events (ts);
CREATE INDEX IF NOT EXISTS idx_events_type ON events (type, ts);
CREATE INDEX IF NOT EXISTS idx_events_vid  ON events (vid, ts);
