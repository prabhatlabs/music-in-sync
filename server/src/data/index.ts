import { connectRedisClient, redactCredentials, resolveRedisUrl } from './client'
import { MemoryRoomStore } from './memory'
import { RedisRoomStore } from './redis'
import type { RoomStore } from './types'

export type {
  RoomStore,
  StoreKind,
  StoredPendingSeek,
  StoredRoom,
} from './types'
export { MemoryRoomStore } from './memory'
export { RedisRoomStore } from './redis'
export { EMPTY_ROOM_TTL_MS, roomKey } from './keys'

/** Use Redis when configured and reachable; otherwise fall back to in-memory rooms. */
export async function createRoomStore(): Promise<RoomStore> {
  const url = resolveRedisUrl()
  if (!url) {
    console.log('[data] Redis not configured — using in-memory room store')
    return new MemoryRoomStore()
  }

  try {
    const client = await connectRedisClient(url)
    console.log('[data] connected to Redis — rooms persist across restarts')
    return new RedisRoomStore(client)
  } catch (error) {
    console.warn(
      `[data] Redis unavailable (${redactCredentials(error)}) — falling back to in-memory room store`,
    )
    return new MemoryRoomStore()
  }
}
