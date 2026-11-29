-- Multilingual RoamWise (worker/handlers/i18n.js). English is the source on every page; browsers in another
-- language report English strings they could not find (i18n_miss); the hourly cron translates the most-seen
-- ones with Workers AI (free tier, capped) into i18n_strings, which /i18n/dict serves (edge cached).
-- status: 'machine' (AI) or 'reviewed' (fixed by the founder, never overwritten by AI).
CREATE TABLE IF NOT EXISTS i18n_strings (
  lang TEXT NOT NULL,
  h TEXT NOT NULL,
  src TEXT NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'machine',
  created INTEGER NOT NULL,
  PRIMARY KEY (lang, h)
);
CREATE TABLE IF NOT EXISTS i18n_miss (
  lang TEXT NOT NULL,
  h TEXT NOT NULL,
  src TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 1,
  first INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (lang, h)
);
CREATE INDEX IF NOT EXISTS i18n_miss_top ON i18n_miss (n DESC);
