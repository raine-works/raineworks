-- The infrastructure every table shares, in the `core` schema: the helpers that keep `updated_at` and refuse changes
-- to what's append-only, the cache (expiring key/value rows: rate limits, SAML's request ids), and the activity log,
-- the append-only trail of what admin did. Application tables go in `public`, in migrations after this one.

-- up

CREATE SCHEMA IF NOT EXISTS core;
CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public;

-- `updated_at` kept by a trigger: queries never set it.
CREATE FUNCTION core.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE FUNCTION core.attach_updated_at_trigger(table_schema text, table_name text) RETURNS void
    LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format(
        'CREATE TRIGGER set_updated_at BEFORE UPDATE ON %I.%I FOR EACH ROW EXECUTE FUNCTION core.set_updated_at()',
        table_schema, table_name
    );
END;
$$;

-- What's append-only refuses every update, delete and truncate, the owner's included. TG_ARGV[0] says what it is.
CREATE FUNCTION core.forbid_changes() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is append-only: % is refused', TG_ARGV[0], TG_OP
        USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE FUNCTION core.attach_append_only_trigger(table_schema text, table_name text, what text) RETURNS void
    LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format(
        'CREATE TRIGGER forbid_changes BEFORE UPDATE OR DELETE ON %I.%I FOR EACH ROW EXECUTE FUNCTION core.forbid_changes(%L)',
        table_schema, table_name, what
    );
    EXECUTE format(
        'CREATE TRIGGER forbid_truncate BEFORE TRUNCATE ON %I.%I FOR EACH STATEMENT EXECUTE FUNCTION core.forbid_changes(%L)',
        table_schema, table_name, what
    );
END;
$$;

-- Expiring key/value rows. Every read filters on `expires_at`; expired rows are swept (`db.cache.prune`).
CREATE TABLE core.cache (
    key         text        PRIMARY KEY,
    value       jsonb       NOT NULL,
    expires_at  timestamptz NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT NOW(),
    updated_at  timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX cache_expires_at ON core.cache (expires_at);
SELECT core.attach_updated_at_trigger('core', 'cache');

-- What admin did: who, what (a dotted action, `message.archive`), to what, and the request it came in. Written in the
-- transaction of the change it records; never changed, deleted or swept.
CREATE TABLE core.activity (
    id           uuid        PRIMARY KEY DEFAULT uuidv7(),
    created_at   timestamptz NOT NULL DEFAULT NOW(),
    actor        citext      NOT NULL,
    action       text        NOT NULL CHECK (action ~ '^[a-z]+(?:[._][a-z]+)+$'),
    target_type  text,
    target_id    text,
    metadata     jsonb       NOT NULL DEFAULT '{}'::jsonb,
    request_id   text,
    ip_address   inet,
    user_agent   text
);
CREATE INDEX activity_created_at ON core.activity (created_at DESC, id DESC);
SELECT core.attach_append_only_trigger('core', 'activity', 'The activity log');

-- down

DROP SCHEMA core CASCADE;
