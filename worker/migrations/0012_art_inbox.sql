-- Art inbox (handlers/art-inbox.js): one-time upload tokens, stored as SHA-256 only.
CREATE TABLE IF NOT EXISTS art_inbox_tokens (token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
-- 5 Dec 2026 (founder approved): token for the slogan art redo via ChatGPT, valid 48 h.
INSERT OR REPLACE INTO art_inbox_tokens (token_hash, expires) VALUES ('521fd4a6e3094e106b1ed3e5cf34891d655a8c5b784bdd2c3ef8be2f1148f517', 1796650285000);
