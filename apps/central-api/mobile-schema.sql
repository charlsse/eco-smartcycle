CREATE UNIQUE INDEX IF NOT EXISTS residents_mobile_unique ON residents(mobile) WHERE mobile IS NOT NULL;
CREATE TABLE IF NOT EXISTS otp_challenges (
 id TEXT PRIMARY KEY, phone TEXT NOT NULL, purpose TEXT NOT NULL, actor_id TEXT, target_id TEXT,
 name TEXT NOT NULL, binding TEXT NOT NULL, ip_hash TEXT NOT NULL, code_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS otp_phone_created ON otp_challenges(phone,created_at);
CREATE INDEX IF NOT EXISTS otp_ip_created ON otp_challenges(ip_hash,created_at);
CREATE INDEX IF NOT EXISTS otp_actor_created ON otp_challenges(actor_id,created_at);
CREATE TABLE IF NOT EXISTS otp_mailbox (challenge_id TEXT PRIMARY KEY, payload TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS resident_passwords (resident_id TEXT PRIMARY KEY, enrolled_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS registration_passwords (challenge_id TEXT PRIMARY KEY, password_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS resident_auth (id TEXT PRIMARY KEY, resident_id TEXT NOT NULL, token_hash TEXT, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS resident_auth_resident ON resident_auth(resident_id);
