-- Vibe Match learning counters (worker/handlers/vibe-events.js, vibe/vibe-core.mjs).
-- One row per day (IST), persona, listing id and kind ('result' | 'click' | 'share').
-- Anonymous totals only: no user id, no IP, no device id, no quiz answers.
CREATE TABLE IF NOT EXISTS vibe_events (
  day TEXT NOT NULL,
  persona TEXT NOT NULL,
  item TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, persona, item, kind)
);
CREATE INDEX IF NOT EXISTS vibe_events_day ON vibe_events (day);
