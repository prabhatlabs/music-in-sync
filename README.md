# Music in Sync

A shared YouTube Music in-sync player: create a room, share the code, and everyone hears the same song at the same position. No accounts, no sessions, no login.

## Stack

- **Bun workspaces**: `client`, `server`, `shared`
- **Client**: Vite + React + TypeScript, Zustand, Tailwind CSS v4, shadcn/ui (preset `b1wCeKmolM`), YouTube IFrame Player API
- **Server**: Bun + Hono + WebSocket, rooms stored in Redis with in-memory fallback
- **Shared**: TypeScript protocol/domain types plus all app configuration, limits, defaults, and timing constants (`shared/src/config.ts`)

## Getting started

```bash
bun install
bun run dev
```

Optional: copy `.env.example` to `.env` to point the server at Redis. Without it, rooms live in server memory only.

- Client: http://localhost:5173 (Vite proxies `/api` and `/ws` to the server)
- Server: http://localhost:3000 (`PORT` env var to override)

Other scripts: `bun run typecheck`, `bun run build`.

## Production

```bash
bun run build:prod   # build the client -> server/public, then bundle the server -> server/dist
bun run start:prod
```

The server then hosts the built client itself at http://localhost:3000 (same origin as `/api` and `/ws`, including deep links like `/room/ABC123`); no separate static host or Vite dev server is needed. If `server/public` has no client build, the server runs API-only. `bun run start:prod` runs the bundled `server/dist/index.js`, so run `build:prod` (or the server `build`) after code changes before restarting.

## How sync works

- Rooms are keyed by a 6-character code. Empty rooms are cleaned up after 60 seconds. A per-tab `clientId` in `sessionStorage` identifies peers; the creator is host and host status transfers if they leave.
- **Persistence**: room state (playlist, playback, settings, host, pending seek) is written to Redis under `mis:room:{CODE}` when `REDIS_HOST`/`REDIS_URL` is configured (see `server/.env.example`), so rooms survive server restarts. Live WebSocket presence stays process-local. Without Redis (unreachable at boot included) the server falls back to in-memory storage automatically; `GET /api/health` reports `{ ok, store: "redis" | "memory" }`.
- The server owns the playback anchor (`songId`, `isPlaying`, `position`, `anchorServerTime`) and broadcasts `sync:tick` every second. Anyone in the room can play, pause, seek, skip, add, reorder, or remove songs.
- Clients estimate clock offset from WebSocket ping/pong and seek only when drift exceeds ~0.75s (0.35s when paused).
- `shared/src/index.ts` defines the message protocol and `expectedPosition()`.

## YouTube Music constraints

- `music.youtube.com` sets `X-Frame-Options: SAMEORIGIN`, so it cannot be embedded. YouTube Music links use standard YouTube video IDs, which are played via the official YouTube IFrame Player API.
- Browsers block unmuted autoplay, so each tab has a one-time **Tap to enable audio** button. After that gesture, playback stays in sync.
- Videos that disallow embedding show a fallback link to open the track on YouTube Music plus a skip button.
- **Audio-only mode** moves the YouTube player off-screen (it stays mounted so playback is not interrupted) and shows album art + controls instead. This intentionally trades YouTube's IFrame API 200×200 visibility requirement for a pure audio UI; switch back to Video mode if playback is throttled.
- **Theme** defaults to the device preference (light/dark) and can be switched via the sun/moon toggle in the header (Light / Dark / System).
- **Search** auto-searches 2 seconds after you stop typing (or press Enter immediately); results scroll inside the dialog so the window never overflows.
- **Seeking** sends a single position update when you release the slider, so other listeners only see the final point.
- Search uses YouTube's public Innertube endpoint (no API key) and link metadata uses YouTube oEmbed. Both are unofficial/keyless and may need maintenance if YouTube changes them.

## Lyrics

- Lyrics for the currently playing track are shown in the main room column. The server proxies lookups through `GET /api/lyrics?title=…&artist=…&duration=…&videoId=…` (the `videoId` is optional and supplied by the client for the current song) so provider requests stay behind a validating, caching, rate-limited endpoint.
- **LRCLIB** is the primary provider. The server normalizes noisy YouTube titles and channel names, tries LRCLIB's signature lookup first, and ranks search candidates when needed. Synced (timestamped) lyrics are used only when the track duration is within ±2 seconds, so lines stay aligned; otherwise plain LRCLIB lyrics are shown. LRCLIB instrumental results stop the lookup immediately.
- **YouTube Music** is an additional best-effort fallback keyed to the currently playing `videoId`. It is tried when LRCLIB has no synced result; timed lyrics are used only when every non-empty line has complete timing, otherwise they are treated as plain. YouTube Music is tried ahead of Lyrics.ovh, and failures or timeouts are ignored so they never break the remaining providers. Its lyrics endpoint is unofficial and may rate-limit or change without notice.
- **JioSaavn** is a plain-text fallback tried after LRCLIB plain lyrics. The server searches JioSaavn, ranks candidates with the same title/artist matching used for LRCLIB, and extracts lyrics baked into the winning song's page HTML. It has no timestamps, and its unofficial search/page endpoints may rate-limit or change without notice; failures are ignored so they never break the remaining providers.
- **Provider priority**: synced lyrics first (LRCLIB → YouTube Music, any script) → Latin-script (English characters) plain lyrics (LRCLIB → JioSaavn → YouTube Music → Lyrics.ovh) → other plain lyrics in the same provider order, then no match. Messy YouTube titles (pipe/dash segments, “Official Video Song” suffixes, actor/movie segments) are parsed into a clean search title plus per-segment artist hints, and matching tolerates misspellings (e.g. `Ghosh` vs `Ghoshal`).
- **Synced view**: the active line follows the room playback clock and auto-scrolls; scrolling manually pauses auto-scroll until **Jump to current** or clicking a line. Clicking a line seeks the whole room using the existing shared seek flow.
- **Lyrics.ovh** is an optional plain-text last-resort fallback. It has no timestamps or duration matching.
- The card reports loading, synced, plain ("Not synced"), instrumental, no-match, and temporary service-unavailable states (with retry cooldown when the provider sends `Retry-After`). The source attribution shows LRCLIB, JioSaavn, YouTube Music, or Lyrics.ovh. Lyrics are derived data and are not persisted in rooms.
- LRCLIB asks clients to identify themselves. Set `LRCLIB_USER_AGENT` in `.env` to include your app version and a project/contact URL (see `.env.example`); the default is `music-in-sync/1.0`.
