-- The server may read which migrations are applied (never change them), so that, running as its own login with no
-- owner's URL to migrate with, it can tell "up to date" from "migrations pending" as it starts (`Migrator.pending`).
-- `core.migrations` is the migrator's own, made before the first migration runs, so it's there to grant on.

-- up

GRANT SELECT ON TABLE core.migrations TO raineworks_server;

-- down

REVOKE ALL ON TABLE core.migrations FROM raineworks_server;
