-- Shop art inbox: finished artwork the founder makes in ChatGPT (or any tool he owns rights to) and
-- uploads from /shop/art/. The art-inbox workflow turns each 'new' row into a print file + mockup through
-- the same QC as the shop engine, registers it in shop_designs (status 'review') and marks the row.
CREATE TABLE IF NOT EXISTS shop_art_inbox (
  id TEXT PRIMARY KEY,                 -- art-YYYYMMDD-xxxxxx
  r2_key TEXT NOT NULL,                -- roamwise-media key of the uploaded image (shop/inbox/<id>)
  title TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  product_type TEXT NOT NULL,          -- oversized-tee | hoodie | tote
  collection TEXT NOT NULL DEFAULT 'kumaon',
  placement TEXT NOT NULL DEFAULT 'back',
  source TEXT NOT NULL DEFAULT 'chatgpt',
  status TEXT NOT NULL DEFAULT 'new',  -- new | made | rejected
  design_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS shop_art_inbox_status ON shop_art_inbox (status, created_at);
