import type { RedisClient } from 'bun'
import { roomKey } from './room-key'
import { deserializeRoom, emptyRoomTTLMs, serializeRoom } from './room-serialization'
import type { RoomStore, StoreKind, StoredRoom } from './room.store'

/** Redis-backed room store. Each room is one JSON blob at `mis:room:{CODE}`. */
export class RedisRoomStore implements RoomStore {
  readonly kind: StoreKind = 'redis'

  constructor(private readonly client: RedisClient) {}

  async load(code: string): Promise<StoredRoom | null> {
    const raw = await this.client.get(roomKey(code))
    if (raw === null) return null
    const room = deserializeRoom(raw)
    if (!room) console.warn(`[data] ignoring unreadable room payload for ${code.toUpperCase()}`)
    return room
  }

  async save(room: StoredRoom): Promise<void> {
    const key = roomKey(room.code)
    const payload = serializeRoom(room)
    const ttlMs = emptyRoomTTLMs(room)
    if (ttlMs === null) {
      // Occupied rooms persist with no expiry (also clears any prior TTL).
      await this.client.set(key, payload)
    } else if (ttlMs > 0) {
      await this.client.set(key, payload, 'PX', ttlMs)
    } else {
      await this.client.del(key)
    }
  }

  async remove(code: string): Promise<void> {
    await this.client.del(roomKey(code))
  }

  async exists(code: string): Promise<boolean> {
    return await this.client.exists(roomKey(code))
  }

  close(): void {
    this.client.close()
  }
}
