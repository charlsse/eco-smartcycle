-- Additive delivery metadata only. No phone, message, code or credential storage.
CREATE TABLE IF NOT EXISTS textbee_attempts (
 reference TEXT PRIMARY KEY,
 created_at INTEGER NOT NULL,
 outcome TEXT NOT NULL,
 http_status INTEGER,
 batch_id TEXT
);
CREATE INDEX IF NOT EXISTS textbee_attempts_created ON textbee_attempts(created_at);
