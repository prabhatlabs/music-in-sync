import { afterAll, describe, expect, test } from 'bun:test'
import type { RedisClient } from 'bun'
import { connectRedisClient, redisUrlFromConfig } from '../../../../src/infra/redis/client'
import { getRedisConfig } from '../../../../src/config/env'
import { ROOM } from '@music-in-sync/shared'
import { roomKey } from '../../../../src/features/rooms/store/room-key'
import { MemoryRoomStore } from '../../../../src/features/rooms/store/memory-room.store'
import {
  deserializeRoom,
  emptyRoomTTLMs,
  serializeRoom,
} from '../../../../src/features/rooms/store/room-serialization'
import { RedisRoomStore } from '../../../../src/features/rooms/store/redis-room.store'
import type { StoredRoom } from '../../../../src/features/rooms/store/room.store'

function sampleRoom(overrides: Partial<StoredRoom> = {}): StoredRoom {
  return {
    code: 'ABC123',
    hostId: 'host-1',
    playlist: [
      {
        id: 'song-1',
        videoId: 'dQw4w9WgXcQ',
        title: 'Song',
        artist: 'Artist',
        thumbnail: [{ url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg', width: 320, height: 180, size: 'sm' }],
        duration: '3:33',
        addedBy: 'Host',
      },
    ],
    playback: {
      songId: 'song-1',
      videoId: 'dQw4w9WgXcQ',
      isPlaying: true,
      position: 12.5,
      anchorServerTime: 1_700_000_000_000,
      updatedBy: 'host-1',
    },
    autoplay: true,
    loopQueue: false,
    maxMembers: ROOM.members.max,
    controlMode: 'all',
    pendingSeek: {
      anchorServerTime: 1_700_000_000_500,
      target: 42,
      resumePlaying: true,
      createdAt: 1_700_000_000_500,
      expected: new Set(['client-a', 'client-b']),
      arrived: new Set(['client-a']),
    },
    wasPlayingBeforeEmpty: false,
    emptySince: null,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }
}

describe('room serialization', () => {
  test('roundtrips Maps/Sets and preserves order', () => {
    const room = sampleRoom()
    const raw = serializeRoom(room)
    const json = JSON.parse(raw)

    // Wire format uses JSON arrays, not Sets.
    expect(json.pendingSeek.expected).toEqual(['client-a', 'client-b'])
    expect(json.pendingSeek.arrived).toEqual(['client-a'])

    const restored = deserializeRoom(raw)
    expect(restored).toEqual(room)
    expect(restored?.pendingSeek?.expected).toBeInstanceOf(Set)
    expect(restored?.pendingSeek?.arrived).toBeInstanceOf(Set)
    expect([...(restored?.pendingSeek?.arrived ?? [])]).toEqual(['client-a'])
  })

  test('roundtrips a room without pending seek', () => {
    const room = sampleRoom({ pendingSeek: null })
    expect(deserializeRoom(serializeRoom(room))).toEqual(room)
  })

  test('rejects unreadable payloads', () => {
    expect(deserializeRoom('not json')).toBeNull()
    expect(deserializeRoom('null')).toBeNull()
    expect(deserializeRoom('{"code":"ABC123"}')).toBeNull()
  })

  test('hydrates missing or out-of-range capacity from shared room config', () => {
    const { maxMembers: _missing, ...withoutCapacity } = sampleRoom()
    expect(deserializeRoom(JSON.stringify(withoutCapacity))?.maxMembers).toBe(
      ROOM.members.default,
    )
    expect(deserializeRoom(JSON.stringify({ ...withoutCapacity, maxMembers: 999 }))?.maxMembers).toBe(
      ROOM.members.max,
    )
    expect(deserializeRoom(JSON.stringify({ ...withoutCapacity, maxMembers: 1 }))?.maxMembers).toBe(
      ROOM.members.min,
    )
  })

  test('empty rooms get a TTL, occupied rooms do not', () => {
    expect(emptyRoomTTLMs(sampleRoom())).toBeNull()
    const ttl = emptyRoomTTLMs(sampleRoom({ emptySince: Date.now() }))
    expect(ttl).not.toBeNull()
    expect(ttl!).toBeGreaterThan(0)
    expect(ttl!).toBeLessThanOrEqual(ROOM.emptyTtlMs)
    expect(emptyRoomTTLMs(sampleRoom({ emptySince: 0 }))).toBe(0)
  })
})

describe('MemoryRoomStore', () => {
  test('saves, loads, exists, removes and clones', async () => {
    const store = new MemoryRoomStore()
    const room = sampleRoom({ code: 'MEMORY' })

    await store.save(room)
    expect(await store.exists('memory')).toBe(true)

    // Mutating the input after save must not change the stored copy.
    room.autoplay = false
    const loaded = await store.load('MEMORY')
    expect(loaded?.autoplay).toBe(true)
    expect(loaded?.pendingSeek?.expected).toBeInstanceOf(Set)
    expect(loaded?.pendingSeek?.expected.has('client-b')).toBe(true)

    await store.remove('MEMORY')
    expect(await store.exists('MEMORY')).toBe(false)
    expect(await store.load('MEMORY')).toBeNull()
  })
})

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

describe('RedisRoomStore', () => {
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
    const room = sampleRoom({ code })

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
