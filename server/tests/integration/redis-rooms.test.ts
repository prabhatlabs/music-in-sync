import { afterAll, describe, expect, test } from 'bun:test'
import type { RedisClient } from 'bun'
import { ROOM } from '@music-in-sync/shared'
import { getRedisConfig } from '../../src/config/env'
import { RedisRoomStore } from '../../src/features/rooms/store/redis-room.store'
import { roomKey } from '../../src/features/rooms/store/room-key'
import { connectRedisClient, redisUrlFromConfig } from '../../src/infra/redis/client'
import { storedRoomFixture } from '../support/rooms'

// Optional Redis roundtrip: runs when Redis is configured and reachable.
const redisConfig = getRedisConfig()
const redisUrl = redisConfig ? redisUrlFromConfig(redisConfig) : null
let client: RedisClient | undefined
if (redisUrl) {
  try {
    client = await connectRedisClient(redisUrl)
  } catch {
    client = undefined
  }
}

describe('RedisRoomStore (integration)', () => {
  const redisTest = client ? test : test.skip
  const code = `T${Date.now().toString(36).toUpperCase().slice(-5)}`
  let store: RedisRoomStore | undefined

  afterAll(async () => {
    if (client && store) {
      await store.remove(code)
      store.close()
    }
  })

  redisTest('roundtrips a room through Redis and manages its expiry', async () => {
    store = new RedisRoomStore(client!)
    const room = storedRoomFixture({ code })

    await store.save(room)
    expect(await store.exists(code)).toBe(true)
    expect(await client!.ttl(roomKey(code))).toBe(-1)

    const loaded = await store.load(code)
    expect(loaded).toEqual(room)
    expect(loaded?.pendingSeek?.expected).toBeInstanceOf(Set)
    expect(loaded?.pendingSeek?.arrived).toBeInstanceOf(Set)

    // Emptying the room applies the grace TTL; rejoining clears it.
    await store.save({ ...room, emptySince: Date.now() })
    const ttl = await client!.ttl(roomKey(code))
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(ROOM.emptyTtlMs / 1000)

    await store.save(room)
    expect(await client!.ttl(roomKey(code))).toBe(-1)

    await store.remove(code)
    expect(await store.exists(code)).toBe(false)
    expect(await store.load(code)).toBeNull()
  })
})
