-- The site's own tables: the contact form's messages, admin's sessions, and its settings (the announcement).

-- up

CREATE TYPE message_status AS ENUM ('new', 'read', 'archived');

-- What people sent through the contact form (`POST /api/contact`, the site's form and the SSH app's).
CREATE TABLE contact_messages (
    id          uuid           PRIMARY KEY DEFAULT uuidv7(),
    created_at  timestamptz    NOT NULL DEFAULT NOW(),
    updated_at  timestamptz    NOT NULL DEFAULT NOW(),
    name        text           NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    email       citext         NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
    message     text           NOT NULL CHECK (length(message) BETWEEN 1 AND 5000),
    status      message_status NOT NULL DEFAULT 'new',
    ip_address  inet,
    user_agent  text
);
CREATE INDEX contact_messages_status ON contact_messages (status, id DESC);
SELECT core.attach_updated_at_trigger('public', 'contact_messages');
-- The server takes messages, reads them, marks them read or archived (nothing else of one changes), and deletes them.
GRANT SELECT, INSERT, DELETE ON TABLE contact_messages TO raineworks_server;
GRANT UPDATE (status) ON TABLE contact_messages TO raineworks_server;

-- Who's signed in to admin. The token is never stored: only its SHA-256, so a copy of the table signs no one in.
-- Expired rows are swept (`db.sessions.prune`).
CREATE TABLE admin_sessions (
    id            uuid        PRIMARY KEY DEFAULT uuidv7(),
    created_at    timestamptz NOT NULL DEFAULT NOW(),
    token_hash    text        NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    email         citext      NOT NULL,
    name          text,
    expires_at    timestamptz NOT NULL,
    last_seen_at  timestamptz NOT NULL DEFAULT NOW(),
    ip_address    inet,
    user_agent    text
);
CREATE INDEX admin_sessions_expires_at ON admin_sessions (expires_at);
GRANT SELECT, INSERT, DELETE ON TABLE admin_sessions TO raineworks_server;
GRANT UPDATE (last_seen_at) ON TABLE admin_sessions TO raineworks_server;

-- The site's settings admin changes, by key (`announcement`), each a JSON value its reader validates.
CREATE TABLE site_settings (
    key         text        PRIMARY KEY CHECK (key ~ '^[a-z]+(?:_[a-z]+)*$'),
    value       jsonb       NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT NOW(),
    updated_at  timestamptz NOT NULL DEFAULT NOW(),
    updated_by  citext      NOT NULL
);
SELECT core.attach_updated_at_trigger('public', 'site_settings');
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE site_settings TO raineworks_server;

-- down

DROP TABLE site_settings;
DROP TABLE admin_sessions;
DROP TABLE contact_messages;
DROP TYPE message_status;
