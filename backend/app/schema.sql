CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP -- UTC
);

-- A signed-in browser. It keeps the token, and this has only its hash.
CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    expires_at INTEGER NOT NULL -- Unix time
);

CREATE TABLE documents (
    id TEXT PRIMARY KEY, -- a UUID that the browser makes
    user_id INTEGER NOT NULL REFERENCES users (id),
    kind TEXT NOT NULL, -- the id of the agreement in the documents directory
    edits TEXT NOT NULL, -- the details that the user gave, as JSON
    started_on TEXT NOT NULL, -- the date for details that default to "today"
    updated_at TEXT NOT NULL -- UTC
);

CREATE INDEX documents_by_user ON documents (user_id, updated_at);
