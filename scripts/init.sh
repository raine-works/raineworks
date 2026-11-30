#!/usr/bin/env bash
# `bun run dev:init` (after `bun install`): sets a clone up for development. Safe to run again: nothing set by hand is
# lost.
#
#   1. the local services (.docker/compose.yaml: PostgreSQL), waiting until they're ready;
#   2. each package's .env.local from its .env.example (scripts/secrets.sh), keeping the values already there;
#   3. the development database's schema (`bun run migrate`);
#   4. the SSH app's development host key (packages/ssh/.dev/host_key, git-ignored), the one `bun run dev` serves with.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

docker compose -f "${ROOT_DIR}/.docker/compose.yaml" up -d --wait
"${ROOT_DIR}/scripts/secrets.sh"
bun run --cwd "${ROOT_DIR}" migrate
bun "${ROOT_DIR}/packages/ssh/scripts/dev-host-key.ts"

echo "Ready: bun run dev"
