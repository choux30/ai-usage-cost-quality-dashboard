# Deployment handoff

The repository includes a standalone demo and a local full-stack application. These notes cover a separate hosted deployment.

The simplest hosted layout uses one container for React and FastAPI plus a separate PostgreSQL 16 database. Build from the repository root using backend/Dockerfile and pass a fresh public READER_KEY as a build argument. Supply the same READER_KEY, a private DATABASE_URL and DEMO_SEED=1 to the running service. Omit WRITER_KEY on public demos. Rebuild when rotating the reader. Serve container port 8000 over HTTPS. For a host that expects its own port, override the start command accordingly. Use a direct PostgreSQL connection that supports transactions and COPY. Initial startup applies migrations and seeds only when no versions exist.

For a separate static origin, proxy API paths to the service. A cross-origin API instead needs an explicit trusted origin allowlist and preflight handling for X-API-Key and Content-Type. This build defaults to same-origin requests.

## Before any public launch

- Use a fresh synthetic-only instance. Exclude .env files and any local databases from version control.
- Run the workflow against the exact intended commit. Check the unauthenticated browser demo in a clean session. Check that an unauthenticated API request fails and that the reader cannot write.
- Follow the README tour, repeat a cold start and document measured startup delay. Confirm that version stamps, the synthetic label, invoice warning and chart table are visible.
- Verify VoiceOver, keyboard focus, high zoom and Safari on the target device. Add a live URL and actual CI evidence only after those checks.

For an offline rebuild, use a dedicated new synthetic-only database. From backend with dependencies and DATABASE_URL configured, run `python -m app.export ../seed.json`. From frontend run `npm ci` then `node build.mjs ../seed.json ../Relay.html`. Inspect the database before exporting. The exporter blocks usage imports, but cannot establish that arbitrary manual database edits or other stored records are safe to share.
