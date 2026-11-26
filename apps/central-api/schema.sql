PRAGMA journal_mode=WAL;
PRAGMA synchronous=FULL;
CREATE TABLE IF NOT EXISTS residents (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, mobile TEXT, mobile_verified_at TEXT);
CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS links (id TEXT PRIMARY KEY, device_id TEXT NOT NULL, session_id TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, resident_id TEXT, status TEXT NOT NULL, expires_at INTEGER NOT NULL, activated_at INTEGER, admission_until INTEGER);
CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, device_id TEXT NOT NULL, session_id TEXT NOT NULL, resident_id TEXT NOT NULL, operation_id TEXT UNIQUE NOT NULL, event_id TEXT UNIQUE NOT NULL, fingerprint TEXT NOT NULL, weight_grams REAL NOT NULL, occurred_at INTEGER NOT NULL, status TEXT NOT NULL, points INTEGER, receipt TEXT);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS resident_history ON transactions(resident_id, occurred_at);
CREATE TABLE IF NOT EXISTS device_link_requests (device_id TEXT NOT NULL, request_id TEXT NOT NULL, response TEXT NOT NULL, PRIMARY KEY(device_id,request_id));

CREATE INDEX IF NOT EXISTS links_session ON links(device_id, session_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS links_active_session ON links(session_id) WHERE status='active';
