-- RoamWise Match (worker/handlers/match-swipe.js): blocks/reports and priority likes.
-- Likes themselves stay in Firestore matchInterest (the existing mutual-yes contact rules read them);
-- daily/weekly allowances use service_usage (0007). D1 free tier: 100,000 writes a day.
CREATE TABLE IF NOT EXISTS match_blocks (
  uid TEXT NOT NULL,
  key TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  by_key TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  PRIMARY KEY (uid, key)
);
CREATE INDEX IF NOT EXISTS match_blocks_key ON match_blocks (key);
CREATE TABLE IF NOT EXISTS match_priority (
  from_key TEXT NOT NULL,
  to_key TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (from_key, to_key)
);
CREATE INDEX IF NOT EXISTS match_priority_to ON match_priority (to_key);
