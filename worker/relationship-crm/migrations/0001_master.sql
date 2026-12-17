-- Master relationship store, separate from production bookings and People Hub.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS contacts (
 id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 name TEXT NOT NULL, first_name TEXT NOT NULL, role TEXT NOT NULL,
 organization TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
 country TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '',
 social TEXT NOT NULL DEFAULT '', interests TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'prospect',
 owner TEXT NOT NULL DEFAULT '', fit INTEGER NOT NULL DEFAULT 0 CHECK(fit BETWEEN 0 AND 30),
 replied INTEGER NOT NULL DEFAULT 0 CHECK(replied IN (0,1)),
 verified INTEGER NOT NULL DEFAULT 0 CHECK(verified IN (0,1)),
 score INTEGER NOT NULL DEFAULT 0 CHECK(score BETWEEN 0 AND 100),
 score_reason TEXT NOT NULL DEFAULT '', last_contact_at TEXT NOT NULL DEFAULT '',
 next_action_at TEXT NOT NULL DEFAULT '', birthday_md TEXT NOT NULL DEFAULT '',
 birthday_year_planned INTEGER NOT NULL DEFAULT 0,
 birthday_opt_in INTEGER NOT NULL DEFAULT 0 CHECK(birthday_opt_in IN (0,1)),
 updates_opt_in INTEGER NOT NULL DEFAULT 0 CHECK(updates_opt_in IN (0,1)),
 suppressed INTEGER NOT NULL DEFAULT 0 CHECK(suppressed IN (0,1)),
 unsub_token TEXT NOT NULL UNIQUE, last_attempt_day TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contacts_role_page ON contacts(role,id);
CREATE INDEX IF NOT EXISTS contacts_priority ON contacts(suppressed,score DESC,id);
CREATE INDEX IF NOT EXISTS contacts_birthday ON contacts(birthday_md,birthday_opt_in,suppressed,birthday_year_planned,id);
CREATE INDEX IF NOT EXISTS contacts_followup ON contacts(next_action_at,id);
CREATE TABLE IF NOT EXISTS sources (
 id INTEGER PRIMARY KEY, contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 source_type TEXT NOT NULL, source_ref TEXT NOT NULL, observed_at TEXT NOT NULL,
 UNIQUE(contact_id,source_type,source_ref)
);
CREATE TABLE IF NOT EXISTS interactions (
 id INTEGER PRIMARY KEY, contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', source_ref TEXT NOT NULL,
 occurred_at TEXT NOT NULL, UNIQUE(contact_id,kind,source_ref)
);
CREATE INDEX IF NOT EXISTS interactions_recent ON interactions(contact_id,occurred_at DESC,id);
CREATE TABLE IF NOT EXISTS consent_events (
 id INTEGER PRIMARY KEY, contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 category TEXT NOT NULL, granted INTEGER NOT NULL CHECK(granted IN (0,1)),
 evidence TEXT NOT NULL, occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS consent_contact ON consent_events(contact_id,id);
CREATE TABLE IF NOT EXISTS outbox (
 id INTEGER PRIMARY KEY, contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 dedupe_key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('birthday','update')),
 subject TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','approved','sending','sent','rejected','uncertain','cancelled')),
 due_at TEXT NOT NULL, created_at TEXT NOT NULL, claim TEXT NOT NULL DEFAULT '',
 provider_ref TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS outbox_due ON outbox(status,due_at,id);
CREATE INDEX IF NOT EXISTS outbox_contact ON outbox(contact_id,id);
CREATE TABLE IF NOT EXISTS daily_budget(day TEXT PRIMARY KEY, used INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS suppressions(email TEXT PRIMARY KEY COLLATE NOCASE, recorded_at TEXT NOT NULL);
