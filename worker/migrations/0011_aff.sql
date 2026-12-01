-- Partner (affiliate) offer counters (worker/handlers/aff.js, data/partner-offers.json).
-- One row per day (IST), offer, placement, kind ('view' or 'click') and optional campaign label.
-- Anonymous totals only: no user id, no IP, no question text. D1 rather than KV because every
-- counted view or click writes, and D1's free tier allows 100,000 writes a day (KV: 1,000).
CREATE TABLE IF NOT EXISTS aff_events (
  day TEXT NOT NULL,
  offer TEXT NOT NULL,
  placement TEXT NOT NULL,
  kind TEXT NOT NULL,
  campaign TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, offer, placement, kind, campaign)
);
CREATE INDEX IF NOT EXISTS aff_events_day ON aff_events (day);
