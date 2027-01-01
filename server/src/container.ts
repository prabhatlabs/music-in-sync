import { getDatabaseUrl, getRedisConfig } from './config/env'
import { createLyricsService, type LyricsService } from './features/lyrics/lyrics.service'
import { MemoryLyricsStore } from './features/lyrics/store/memory-lyrics.store'
import { PostgresLyricsStore } from './features/lyrics/store/postgres-lyrics.store'
import type { LyricsStoreLike } from './features/lyrics/store/lyrics.store'
import { MemoryRoomStore } from './features/rooms/store/memory-room.store'
import { RedisRoomStore } from './features/rooms/store/redis-room.store'
import type { RoomStore } from './features/rooms/store/room.store'
import { createPostgresClient } from './infra/db/client'
import {
  connectRedisClient,
  redactCredentials,
  redisUrlFromConfig,
} from './infra/redis/client'

export interface ServerDeps {
  roomStore: RoomStore
  lyricsStore: LyricsStoreLike
  lyricsService: LyricsService
}

/** Redis when configured and reachable; otherwise fall back to memory. */
export async function createRoomStore(): Promise<RoomStore> {
  const config = getRedisConfig()
  if (!config) {
    console.log('[data] Redis not configured — using in-memory room store')
    return new MemoryRoomStore()
  }

  try {
    const client = await connectRedisClient(redisUrlFromConfig(config))
    console.log('[data] connected to Redis — rooms persist across restarts')
    return new RedisRoomStore(client)
  } catch (error) {
    console.warn(
      `[data] Redis unavailable (${redactCredentials(error)}) — falling back to in-memory room store`,
    )
    return new MemoryRoomStore()
  }
}

/** Postgres when DB is configured; otherwise the in-memory lyrics store. */
export function createLyricsStore(): LyricsStoreLike {
  const url = getDatabaseUrl()
  if (!url) {
    console.log('[lyrics-store] DB not configured — using in-memory lyrics store')
    return new MemoryLyricsStore()
  }
  console.log('[lyrics-store] connected to Postgres — lyrics persist across restarts')
  return new PostgresLyricsStore({ client: createPostgresClient(url) })
}

/** Build every long-lived dependency from env. Called once at startup. */
export async function createServerDeps(): Promise<ServerDeps> {
  const roomStore = await createRoomStore()
  const lyricsStore = createLyricsStore()
  const lyricsService = createLyricsService({ store: lyricsStore })
  return { roomStore, lyricsStore, lyricsService }
}
