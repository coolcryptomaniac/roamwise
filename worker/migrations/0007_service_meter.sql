-- Tiered quota for metered outside services (worker/lib/metered-services.js): one row per day, per scope
-- ('u:<uid>' for a traveller, 'provider' for the whole app) and per service. D1 rather than KV because
-- every metered call writes, and D1's free tier allows 100,000 writes a day (KV: 1,000).
CREATE TABLE IF NOT EXISTS service_usage (
  day TEXT NOT NULL,
  scope TEXT NOT NULL,
  service TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, scope, service)
);
