PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS sessions (
 id TEXT PRIMARY KEY, pin_hash TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_exp ON sessions(expires);
CREATE TABLE IF NOT EXISTS clients (
 token_hash TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
 side TEXT NOT NULL CHECK(side IN ('owner','guest')), kind TEXT NOT NULL CHECK(kind IN ('text','code','file')),
 title TEXT NOT NULL, body TEXT NOT NULL, name TEXT, mime TEXT, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_session ON messages(session_id,id);
CREATE TABLE IF NOT EXISTS rates (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_codes (
 hash TEXT PRIMARY KEY, challenge TEXT NOT NULL, client TEXT NOT NULL, redirect TEXT NOT NULL,
 resource TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_tokens (
 hash TEXT PRIMARY KEY, kind TEXT NOT NULL, client TEXT NOT NULL, resource TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_forms (hash TEXT PRIMARY KEY, params TEXT NOT NULL, expires INTEGER NOT NULL);
