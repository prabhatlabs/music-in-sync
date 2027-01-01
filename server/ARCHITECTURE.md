# Server architecture

The server is organized **feature-first**: each feature owns its domain logic,
providers, persistence adapters, and HTTP/WebSocket transport. Shared
technology (DB clients, Redis client, env config) lives in `infra/` and
`config/`. Tests live under `tests/` and mirror the `src/` tree.

## Where do I put things?

| I need to… | Go to |
|---|---|
| Add/change an HTTP endpoint | `src/features/<feature>/<feature>.routes.ts` (thin: validate → service → status mapping) |
| Add a WebSocket message handler | `src/features/rooms/rooms.ws.ts` (transport) + `room-manager.ts` (logic) |
| Call an external lyrics API | `src/features/lyrics/providers/` (one client per provider; payload parsing in the adjacent `*-parser.ts`) |
| Change lyrics matching/scoring | `src/features/lyrics/domain/` — `track-candidates.ts` (title cleaning), `track-matching.ts` (scoring), `record-selection.ts` (picking winners), `lyrics-text.ts` |
| Add a DB table or query | `src/features/<feature>/store/` for the adapter; migration in `src/infra/db/migrations/` |
| Get a Postgres/Redis connection | `src/infra/db/client.ts` / `src/infra/redis/client.ts` |
| Read a new env var | `src/config/env.ts`, then wire it in `src/container.ts` |
| Change how dependencies are assembled | `src/container.ts` (the only env → implementation selection point) |
| Add a shared test fake/fixture | `tests/support/` |
| Write a test needing real Postgres/Redis | `tests/integration/` (env-gated, skipped otherwise) |
| Write unit tests | mirror the source path under `tests/features/…` |

## Layout

```
src/
  index.ts            entrypoint: build deps, serve, tick rooms
  app.ts              HTTP app assembly (routes + WebSocket)
  container.ts        wiring: env-based store selection, service construction
  health.routes.ts    GET /api/health
  config/env.ts       PORT, DB, Redis env parsing
  features/
    lyrics/           domain/ providers/ store/ lyrics.service.ts lyrics.routes.ts
    rooms/            room-manager.ts room-factory.ts room.protocol.ts room.types.ts store/ rooms.routes.ts rooms.ws.ts
    media/            media.routes.ts image-proxy.ts youtube/
  infra/
    db/               Postgres client factory, migrate runner, migrations/
    redis/            Redis client factory (no env reading)
tests/                mirrors src/ + support/ + integration/
```

## Dependency rules

- `domain/` imports only `@music-in-sync/shared` and sibling domain files —
  no Hono, no `postgres`, no Redis.
- Providers and store adapters implement feature-facing interfaces and
  receive clients/config by injection; they never read env themselves.
- Routes/WS import the feature's public surface (`index.ts` barrel or
  sibling files), never providers or store implementations.
- `infra/` never imports `features/`.
- `container.ts` is the composition root: the only file that chooses
  Postgres vs memory, Redis vs memory, based on env.

## Naming

- Files carry their role: `*.service.ts`, `*.routes.ts`, `*.store.ts`,
  `*.protocol.ts`. Feature-root files are prefixed (`lyrics.service.ts`);
  subfolder files are short (`providers/lrclib.ts`).
- Keep folders to roughly 8 files; add a subfolder by responsibility
  (e.g. `providers/`, `store/`) rather than a generic `utils/` or `data/`.
- Maximum depth below `src/` is 3 (`features/lyrics/providers/lrclib.ts`).

## Tests

- Unit tests mirror source: `src/features/lyrics/lyrics.service.ts` →
  `tests/features/lyrics/lyrics.service.test.ts`.
- `tests/support/` holds shared fakes/fixtures (provider fakes, room
  fixtures) — import from there instead of redefining per test file.
- `tests/integration/` holds tests that need a real database, gated by
  env (`LYRICS_TEST_DATABASE_URL` for Postgres; Redis config for Redis).
