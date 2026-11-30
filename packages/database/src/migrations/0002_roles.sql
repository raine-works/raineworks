-- The server's role, `raineworks_server`: what `@raineworks/server` may do, and nothing else. Its login is made where
-- it runs (docs/database.md) and granted this role; it never owns a table, so it can't change the schema, read or
-- write a table no migration grants it, or change what's append-only. Roles belong to the cluster, not the database,
-- so one that already exists is reused, and refused if it could get round any of this.
--
-- There are no default privileges: every table's migration grants this role exactly what it needs.

-- up

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'raineworks_server') THEN
        CREATE ROLE raineworks_server NOLOGIN;
    END IF;
    IF EXISTS (
        SELECT FROM pg_roles
        WHERE rolname = 'raineworks_server' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)
    ) THEN
        RAISE EXCEPTION 'The role raineworks_server exists with more power than it may have: make it NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB first';
    END IF;
END;
$$;

GRANT USAGE ON SCHEMA core TO raineworks_server;
GRANT USAGE ON SCHEMA public TO raineworks_server;

-- The cache: rate limits and SAML's request ids, each read, counted, claimed and swept.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE core.cache TO raineworks_server;
-- The activity log: read and added to, never changed.
GRANT SELECT, INSERT ON TABLE core.activity TO raineworks_server;

-- down

REVOKE ALL ON TABLE core.activity FROM raineworks_server;
REVOKE ALL ON TABLE core.cache FROM raineworks_server;
REVOKE USAGE ON SCHEMA public FROM raineworks_server;
REVOKE USAGE ON SCHEMA core FROM raineworks_server;
