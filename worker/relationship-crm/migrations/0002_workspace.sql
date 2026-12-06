-- Indexed dashboard filters and small materialized summary; no full-table scan per visit.
CREATE INDEX IF NOT EXISTS crm_name_lookup ON contacts(name COLLATE NOCASE,id);
CREATE INDEX IF NOT EXISTS crm_stage_page ON contacts(stage,id);
CREATE INDEX IF NOT EXISTS crm_role_stage_page ON contacts(role,stage,id);
CREATE INDEX IF NOT EXISTS crm_birthday_calendar ON contacts(birthday_md,id);
CREATE TABLE IF NOT EXISTS crm_contact_counts (
 role TEXT NOT NULL, stage TEXT NOT NULL, suppressed INTEGER NOT NULL,
 verified INTEGER NOT NULL, replied INTEGER NOT NULL, birthday_opt_in INTEGER NOT NULL,
 updates_opt_in INTEGER NOT NULL, n INTEGER NOT NULL CHECK(n>=0),
 PRIMARY KEY(role,stage,suppressed,verified,replied,birthday_opt_in,updates_opt_in)
);
INSERT OR REPLACE INTO crm_contact_counts
 SELECT role,stage,suppressed,verified,replied,birthday_opt_in,updates_opt_in,COUNT(*)
 FROM contacts GROUP BY role,stage,suppressed,verified,replied,birthday_opt_in,updates_opt_in;
CREATE TRIGGER IF NOT EXISTS crm_count_insert AFTER INSERT ON contacts BEGIN
 INSERT INTO crm_contact_counts VALUES(NEW.role,NEW.stage,NEW.suppressed,NEW.verified,NEW.replied,NEW.birthday_opt_in,NEW.updates_opt_in,1)
 ON CONFLICT(role,stage,suppressed,verified,replied,birthday_opt_in,updates_opt_in) DO UPDATE SET n=n+1;
END;
CREATE TRIGGER IF NOT EXISTS crm_count_delete AFTER DELETE ON contacts BEGIN
 UPDATE crm_contact_counts SET n=n-1 WHERE role=OLD.role AND stage=OLD.stage AND suppressed=OLD.suppressed AND verified=OLD.verified AND replied=OLD.replied AND birthday_opt_in=OLD.birthday_opt_in AND updates_opt_in=OLD.updates_opt_in;
END;
CREATE TRIGGER IF NOT EXISTS crm_count_update AFTER UPDATE OF role,stage,suppressed,verified,replied,birthday_opt_in,updates_opt_in ON contacts
WHEN OLD.role!=NEW.role OR OLD.stage!=NEW.stage OR OLD.suppressed!=NEW.suppressed OR OLD.verified!=NEW.verified OR OLD.replied!=NEW.replied OR OLD.birthday_opt_in!=NEW.birthday_opt_in OR OLD.updates_opt_in!=NEW.updates_opt_in
BEGIN
 UPDATE crm_contact_counts SET n=n-1 WHERE role=OLD.role AND stage=OLD.stage AND suppressed=OLD.suppressed AND verified=OLD.verified AND replied=OLD.replied AND birthday_opt_in=OLD.birthday_opt_in AND updates_opt_in=OLD.updates_opt_in;
 INSERT INTO crm_contact_counts VALUES(NEW.role,NEW.stage,NEW.suppressed,NEW.verified,NEW.replied,NEW.birthday_opt_in,NEW.updates_opt_in,1)
 ON CONFLICT(role,stage,suppressed,verified,replied,birthday_opt_in,updates_opt_in) DO UPDATE SET n=n+1;
END;
