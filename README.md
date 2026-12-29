# Music in Sync

A shared YouTube Music in-sync player: create a room, share the code, and everyone hears the same song at the same position. No database, no sessions, no login.

## Stack

- **Bun workspaces**: `client`, `server`, `shared`
- **Client**: Vite + React + TypeScript, Zustand, Tailwind CSS v4, shadcn/ui (preset `b1wCeKmolM`), YouTube IFrame Player API
- **Server**: Bun + Hono + WebSocket, in-memory rooms
- **Shared**: TypeScript protocol/domain types

## Getting started

```bash
bun install
bun run dev
```

- Client: http://localhost:5173 (Vite proxies `/api` and `/ws` to the server)
- Server: http://localhost:3000 (`PORT` env var to override)

Other scripts: `bun run typecheck`, `bun run build`.

## How sync works

- Rooms live in server memory, keyed by a 6-character code. Empty rooms are cleaned up after 60 seconds. A per-tab `clientId` in `sessionStorage` identifies peers; the creator is host and host status transfers if they leave.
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
