CREATE TABLE IF NOT EXISTS crm_admin_audit(id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, occurred_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS crm_admin_audit_at ON crm_admin_audit(occurred_at,id);
