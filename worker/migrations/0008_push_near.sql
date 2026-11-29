-- "Near you" suggestions (worker/handlers/near-push.js). One row per opted-in signed-in person: a COARSE
-- location (rounded to 0.1 degree, about 10 km) that their own app sent after they switched on
-- "Suggestions near me", plus what was last sent so nobody gets more than their plan's weekly picks.
-- Switching it off deletes the row. D1, not KV: free tier allows 100,000 writes a day (KV: 1,000).
CREATE TABLE IF NOT EXISTS push_near (
  uid TEXT PRIMARY KEY,
  la REAL NOT NULL,
  lo REAL NOT NULL,
  updated INTEGER NOT NULL,
  last_sent INTEGER NOT NULL DEFAULT 0,
  week TEXT NOT NULL DEFAULT '',
  week_n INTEGER NOT NULL DEFAULT 0,
  last_kind TEXT NOT NULL DEFAULT '',
  last_offer INTEGER NOT NULL DEFAULT 0,
  seen TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS push_near_due ON push_near (last_sent);
