import { describe, expect, test } from 'bun:test'
import type { ServerMessage } from '@music-in-sync/shared'
import { MemoryRoomStore } from '../../../src/features/rooms/store/memory-room.store'
import { ROOM } from '@music-in-sync/shared'
import { RoomManager } from '../../../src/features/rooms/room-manager'
import type { SocketSession } from '../../../src/features/rooms/room.types'

function makeSession(): { session: SocketSession; sent: ServerMessage[] } {
  const sent: ServerMessage[] = []
  const session: SocketSession = {
    roomCode: null,
    clientId: null,
    send: (message) => sent.push(message),
    close: () => {},
  }
  return { session, sent }
}

async function join(
  rooms: RoomManager,
  session: SocketSession,
  roomCode: string,
  clientId: string,
  name = 'Guest',
): Promise<void> {
  await rooms.handleMessage(
    session,
    JSON.stringify({ type: 'join', roomCode, clientId, name }),
  )
}

describe('RoomManager persistence', () => {
  test('persists playlist/playback and hydrates a cold room from the store', async () => {
    const store = new MemoryRoomStore()
    const rooms = new RoomManager(store)
    const { session } = makeSession()

    await join(rooms, session, 'ROOM01', 'host-client-01', 'Host')
    await rooms.handleMessage(
      session,
      JSON.stringify({
        type: 'playlist:add',
        videoId: 'dQw4w9WgXcQ',
        title: 'Never Gonna Give You Up',
        artist: 'Rick Astley',
      }),
    )

    const before = await rooms.getState('ROOM01')
    expect(before?.members.map((m) => m.id)).toEqual(['host-client-01'])
    expect(before?.playlist).toHaveLength(1)
    expect(before?.playback.songId).toBe(before?.playlist[0]!.id)

    // Simulate a fresh server process reading from the same store.
    const restarted = new RoomManager(store)
    const after = await restarted.getState('ROOM01')
    expect(after).not.toBeNull()
    expect(after?.playlist).toEqual(before?.playlist)
    expect(after?.playback).toEqual(before?.playback)
    expect(after?.hostId).toBe('host-client-01')
    // Live members are process-local: empty until someone rejoins.
    expect(after?.members).toEqual([])
    // The cold room starts its empty-room grace window now.
    expect((await store.load('ROOM01'))?.emptySince).not.toBeNull()
  })

  test('persists settings, playback, and queue changes', async () => {
    const store = new MemoryRoomStore()
    const rooms = new RoomManager(store)
    const { session } = makeSession()

    await join(rooms, session, 'ROOM02', 'host-client-01', 'Host')
    await rooms.handleMessage(
      session,
      JSON.stringify({
        type: 'playlist:add',
        videoId: 'dQw4w9WgXcQ',
        title: 'One',
        artist: 'Artist',
      }),
    )
    await rooms.handleMessage(
      session,
      JSON.stringify({
        type: 'playlist:add',
        videoId: '9bZkp7q19f0',
        title: 'Two',
        artist: 'Artist',
      }),
    )
    await rooms.handleMessage(
      session,
      JSON.stringify({ type: 'playback', action: 'seek', position: 30 }),
    )
    await rooms.handleMessage(
      session,
      JSON.stringify({ type: 'playback:settings', autoplay: false, loopQueue: true }),
    )

    const restarted = new RoomManager(store)
    const state = await restarted.getState('ROOM02')
    expect(state?.autoplay).toBe(false)
    expect(state?.loopQueue).toBe(true)
    expect(state?.playback.position).toBe(30)
    expect(state?.playback.isPlaying).toBe(false)
  })

  test('leaving persists emptySince and expired rooms are not hydrated', async () => {
    const store = new MemoryRoomStore()
    const rooms = new RoomManager(store)
    const { session } = makeSession()

    await join(rooms, session, 'ROOM03', 'host-client-01', 'Host')
    await rooms.leaveSession(session)

    const restarted = new RoomManager(store)
    // Still within grace: readable.
    expect(await restarted.getState('ROOM03')).not.toBeNull()

    // Expired while the server was down: treated as gone and removed.
    const stale = await store.load('ROOM03')
    expect(stale).not.toBeNull()
    await store.save({ ...stale!, emptySince: Date.now() - ROOM.emptyTtlMs - 1 })

    const next = new RoomManager(store)
    expect(await next.getState('ROOM03')).toBeNull()
    expect(await store.exists('ROOM03')).toBe(false)
  })

  test('rejoining an empty grace room clears its expiry', async () => {
    const store = new MemoryRoomStore()
    const rooms = new RoomManager(store)
    const host = makeSession()
    const guest = makeSession()

    await join(rooms, host.session, 'ROOM04', 'host-client-01', 'Host')
    await join(rooms, guest.session, 'ROOM04', 'guest-client-1', 'Guest')
    await rooms.leaveSession(host.session)

    // The host is required: leaving while others are present closes the room.
    const state = await rooms.getState('ROOM04')
    expect(state).toBeNull()
    expect(await store.exists('ROOM04')).toBe(false)

    await rooms.leaveSession(guest.session)
    await join(rooms, host.session, 'ROOM04', 'host-client-01', 'Host')
    expect((await store.load('ROOM04'))?.emptySince).toBeNull()
  })
})
