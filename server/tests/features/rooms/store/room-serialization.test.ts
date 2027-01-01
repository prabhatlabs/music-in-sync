import { describe, expect, test } from 'bun:test'
import { ROOM } from '@music-in-sync/shared'
import {
  deserializeRoom,
  emptyRoomTTLMs,
  serializeRoom,
} from '../../../../src/features/rooms/store/room-serialization'
import { storedRoomFixture } from '../../../support/rooms'

describe('room serialization', () => {
  test('roundtrips Maps/Sets and preserves order', () => {
    const room = storedRoomFixture()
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
    const room = storedRoomFixture({ pendingSeek: null })
    expect(deserializeRoom(serializeRoom(room))).toEqual(room)
  })

  test('rejects unreadable payloads', () => {
    expect(deserializeRoom('not json')).toBeNull()
    expect(deserializeRoom('null')).toBeNull()
    expect(deserializeRoom('{"code":"ABC123"}')).toBeNull()
  })

  test('hydrates missing or out-of-range capacity from shared room config', () => {
    const { maxMembers: _missing, ...withoutCapacity } = storedRoomFixture()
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
    expect(emptyRoomTTLMs(storedRoomFixture())).toBeNull()
    const ttl = emptyRoomTTLMs(storedRoomFixture({ emptySince: Date.now() }))
    expect(ttl).not.toBeNull()
    expect(ttl!).toBeGreaterThan(0)
    expect(ttl!).toBeLessThanOrEqual(ROOM.emptyTtlMs)
    expect(emptyRoomTTLMs(storedRoomFixture({ emptySince: 0 }))).toBe(0)
  })
})
