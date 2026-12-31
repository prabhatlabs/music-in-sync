import type {
  ClientMessage,
  Member,
  PlaybackState,
  RoomState,
  ServerMessage,
  Song,
  Thumbnail,
} from '@music-in-sync/shared'
import { expectedPosition } from '@music-in-sync/shared'
import type { RoomStore, StoredRoom } from '../data'
import { defaultThumbnails, fetchMetadata } from '../youtube'
import { clientMessageSchema } from './schema'
import {
  CODE_ALPHABET,
  ROOM_GRACE_MS,
  REPORT_CORRECT_MIN_INTERVAL_MS,
  REPORT_DRIFT_PLAYING_S,
  REPORT_DRIFT_PAUSED_S,
  SEEK_BARRIER_TIMEOUT_MS,
} from './constants'
import type { SendFn, SocketSession } from './types'

export type { SendFn, SocketSession } from './types'

interface Connection {
  clientId: string
  name: string
  send: SendFn
  close: () => void
  /** Server-clock ms of this client's last sync report (0 = none). */
  lastReportAt: number
  /** Last measured drift (expected − reported) in seconds, or null. */
  lastDrift: number | null
  /** Server-clock ms of the last targeted correction sent (rate limit). */
  lastCorrectAt: number
}

/** A seek issued while playing: the room stays paused at the target until
 *  every expected client reports it has converged there (or the barrier
 *  times out), then playback resumes for everyone at once. */
interface PendingSeek {
  /** Anchor time of the paused seek broadcast; clients echo it to ack. */
  anchorServerTime: number
  target: number
  resumePlaying: boolean
  createdAt: number
  expected: Set<string>
  arrived: Set<string>
}

/** Runtime room: the persisted room state plus this process's live sockets. */
interface Room extends StoredRoom {
  connections: Map<string, Connection>
}

function generateRoomCode(): string {
  let code = ''
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  }
  return code
}

function stoppedPlayback(updatedBy: string | null): PlaybackState {
  return {
    songId: null,
    videoId: null,
    isPlaying: false,
    position: 0,
    anchorServerTime: Date.now(),
    updatedBy,
  }
}

function clampMaxMembers(value: unknown): number {
  const n = typeof value === 'number' ? value : 10
  return Math.max(2, Math.min(20, Math.round(n)))
}

function createRoom(
  code: string,
  hostId: string,
  maxMembers = 10,
  controlMode: 'all' | 'host' = 'all',
): Room {
  return {
    code,
    hostId,
    connections: new Map(),
    playlist: [],
    playback: stoppedPlayback(null),
    autoplay: true,
    loopQueue: false,
    maxMembers: clampMaxMembers(maxMembers),
    controlMode: controlMode === 'host' ? 'host' : 'all',
    pendingSeek: null,
    wasPlayingBeforeEmpty: false,
    emptySince: null,
    updatedAt: Date.now(),
  }
}

/** Only the persistent half of a room is handed to the store. */
function toStoredRoom(room: Room): StoredRoom {
  return {
    code: room.code,
    hostId: room.hostId,
    playlist: room.playlist,
    playback: room.playback,
    autoplay: room.autoplay,
    loopQueue: room.loopQueue,
    maxMembers: room.maxMembers,
    controlMode: room.controlMode,
    pendingSeek: room.pendingSeek,
    wasPlayingBeforeEmpty: room.wasPlayingBeforeEmpty,
    emptySince: room.emptySince,
    updatedAt: room.updatedAt,
  }
}

export class RoomManager {
  private rooms = new Map<string, Room>()
  /** In-flight cold loads, so concurrent requests share one store read. */
  private loading = new Map<string, Promise<Room | null>>()
  private ticking = false

  constructor(private readonly store: RoomStore) {}

  async createCode(): Promise<string> {
    let code = generateRoomCode()
    while (this.rooms.has(code) || (await this.existsStored(code))) {
      code = generateRoomCode()
    }
    return code
  }

  async getState(code: string): Promise<RoomState | null> {
    const room = await this.loadRoom(code.toUpperCase())
    return room ? this.snapshot(room) : null
  }

  async handleMessage(session: SocketSession, raw: string): Promise<void> {
    const send = session.send
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      send({ type: 'error', message: 'Invalid message JSON.' })
      return
    }

    const result = clientMessageSchema.safeParse(parsed)
    if (!result.success) {
      send({ type: 'error', message: 'Invalid message.' })
      return
    }

    const message: ClientMessage = result.data
    if (message.type === 'join') {
      const code = message.roomCode.toUpperCase()
      const result = await this.join(code, message.clientId, message.name, send, session.close, message.create)
      if (result.ok) {
        session.roomCode = code
        session.clientId = message.clientId
      } else {
        send({ type: 'join:rejected', message: result.message })
      }
      return
    }

    const roomCode = session.roomCode
    const clientId = session.clientId
    const room = roomCode ? this.rooms.get(roomCode) : undefined
    const connection = clientId ? room?.connections.get(clientId) : undefined
    if (!room || !connection) {
      send({ type: 'error', message: 'Join a room first.' })
      return
    }

    try {
      switch (message.type) {
        case 'ping':
          send({ type: 'pong', clientTime: message.clientTime, serverTime: Date.now() })
          return
        case 'sync:report':
          this.handleReport(room, connection, message)
          return
        case 'playback':
          await this.handlePlayback(room, connection, message)
          return
        case 'playback:settings':
          await this.handlePlaybackSettings(room, connection, message)
          return
        case 'room:policy':
          await this.handleRoomPolicy(room, connection, message.controlMode)
          return
        case 'member:remove':
          await this.handleRemoveMember(room, connection, message.clientId)
          return
        case 'playlist:add':
          await this.handleAdd(room, connection, message)
          return
        case 'playlist:remove':
          await this.handleRemove(room, connection, message.songId)
          return
        case 'playlist:move':
          await this.handleMove(room, connection, message.songId, message.toIndex)
          return
        case 'track:ended': {
          const accepted =
            room.playback.songId === message.songId && room.playback.isPlaying
          console.log(
            `[rooms] track:ended ${accepted ? 'accepted' : 'ignored'} room=${room.code} songId=${message.songId} autoplay=${room.autoplay} loop=${room.loopQueue} current=${room.playback.songId} playing=${room.playback.isPlaying}`,
          )
          if (accepted) {
            this.advance(room, message.songId, connection.clientId)
            await this.persist(room)
            this.broadcastState(room)
          }
          return
        }
        case 'seek:arrived':
          await this.handleSeekArrived(room, connection, message.anchorServerTime)
          return
      }
    } catch (error) {
      console.error('[rooms] handler error', error)
      send({ type: 'error', message: 'Could not process that request.' })
    }
  }

  async leaveSession(session: SocketSession): Promise<void> {
    if (session.roomCode && session.clientId) {
      await this.leave(session.roomCode, session.clientId, session.send)
    }
    session.roomCode = null
    session.clientId = null
  }

  async tick(): Promise<void> {
    if (this.ticking) return
    this.ticking = true
    try {
      const now = Date.now()
      for (const [code, room] of [...this.rooms]) {
        if (room.connections.size === 0) {
          if (room.emptySince !== null && now - room.emptySince > ROOM_GRACE_MS) {
            this.rooms.delete(code)
            await this.removeStored(code)
          }
          continue
        }
        // Seek barrier backstop: resume even if a client never arrives
        // (locked, embed-blocked, stalled tab). It sync-corrects afterwards.
        if (
          room.pendingSeek &&
          now - room.pendingSeek.createdAt >= SEEK_BARRIER_TIMEOUT_MS
        ) {
          await this.resumePendingSeek(room)
        }
        const tick: ServerMessage = {
          type: 'sync:tick',
          playback: room.playback,
          serverTime: now,
        }
        for (const connection of room.connections.values()) connection.send(tick)
      }
    } finally {
      this.ticking = false
    }
  }

  /** Cached room, else hydrate it from the store (single in-flight read per code). */
  private async loadRoom(code: string): Promise<Room | null> {
    const cached = this.rooms.get(code)
    if (cached) return cached

    const pending = this.loading.get(code)
    if (pending) return pending

    const load = this.hydrateRoom(code).finally(() => this.loading.delete(code))
    this.loading.set(code, load)
    return load
  }

  private async hydrateRoom(code: string): Promise<Room | null> {
    let stored: StoredRoom | null
    try {
      stored = await this.store.load(code)
    } catch (error) {
      console.error(`[rooms] could not load room ${code}`, error)
      return null
    }
    if (!stored) return null

    // The grace timer may have elapsed while the server was down.
    if (stored.emptySince !== null && Date.now() - stored.emptySince > ROOM_GRACE_MS) {
      await this.removeStored(code)
      return null
    }

    const room: Room = { ...stored, connections: new Map() }
    this.rooms.set(code, room)

    // A room stored without emptySince was occupied when the previous process
    // stopped. It has no live connections here, so its grace window starts now.
    if (room.emptySince === null) {
      room.emptySince = Date.now()
      await this.persist(room)
    }
    return room
  }

  private async existsStored(code: string): Promise<boolean> {
    try {
      return await this.store.exists(code)
    } catch (error) {
      console.error(`[rooms] could not check room ${code} in store`, error)
      return false
    }
  }

  private async persist(room: Room): Promise<void> {
    room.updatedAt = Date.now()
    try {
      await this.store.save(toStoredRoom(room))
    } catch (error) {
      console.error(`[rooms] could not persist room ${room.code}`, error)
    }
  }

  private async removeStored(code: string): Promise<void> {
    try {
      await this.store.remove(code)
    } catch (error) {
      console.error(`[rooms] could not remove room ${code}`, error)
    }
  }

  private async handleRoomPolicy(
    room: Room,
    connection: Connection,
    controlMode: 'all' | 'host',
  ): Promise<void> {
    if (connection.clientId !== room.hostId) {
      connection.send({ type: 'error', message: 'Only the host can change room controls.' })
      return
    }
    room.controlMode = controlMode === 'host' ? 'host' : 'all'
    await this.persist(room)
    this.broadcastState(room)
  }

  private async handleRemoveMember(
    room: Room,
    connection: Connection,
    targetClientId: string,
  ): Promise<void> {
    if (connection.clientId !== room.hostId) {
      connection.send({ type: 'error', message: 'Only the host can remove members.' })
      return
    }
    if (targetClientId === room.hostId) {
      connection.send({ type: 'error', message: 'The host cannot remove themselves.' })
      return
    }
    const target = room.connections.get(targetClientId)
    if (!target) {
      connection.send({ type: 'error', message: 'That member is no longer in the room.' })
      return
    }

    room.connections.delete(targetClientId)
    let resumedPendingSeek = false
    if (room.pendingSeek) {
      room.pendingSeek.expected.delete(targetClientId)
      room.pendingSeek.arrived.delete(targetClientId)
      if (room.pendingSeek.arrived.size >= room.pendingSeek.expected.size) {
        await this.resumePendingSeek(room)
        resumedPendingSeek = true
      }
    }
    if (!resumedPendingSeek) {
      await this.persist(room)
      this.broadcastState(room)
    }

    target.send({ type: 'room:removed', message: 'You were removed from the room.' })
    target.close()
  }

  private canControl(room: Room, clientId: string): boolean {
    return room.controlMode === 'all' || room.hostId === clientId
  }

  private async leave(roomCode: string, clientId: string, send: SendFn): Promise<void> {
    const room = this.rooms.get(roomCode)
    if (!room) return
    const connection = room.connections.get(clientId)
    if (!connection || connection.send !== send) return
    room.connections.delete(clientId)

    if (room.connections.size === 0) {
      room.pendingSeek = null
      room.emptySince = Date.now()
      await this.persist(room)
      return
    }

    // The host is required for this room. If they leave while others are
    // still present, end the room for everyone instead of transferring host.
    if (room.hostId === clientId) {
      for (const connection of [...room.connections.values()]) {
        connection.send({ type: 'room:removed', message: 'The host left the room.' })
        connection.close()
      }
      room.connections.clear()
      room.pendingSeek = null
      this.rooms.delete(room.code)
      await this.removeStored(room.code)
      return
    }

    // A leaver no longer blocks a pending seek barrier (and leaving may
    // complete it). resumePendingSeek broadcasts the resumed state itself.
    if (room.pendingSeek) {
      room.pendingSeek.expected.delete(clientId)
      room.pendingSeek.arrived.delete(clientId)
      if (room.pendingSeek.arrived.size >= room.pendingSeek.expected.size) {
        await this.resumePendingSeek(room)
        return
      }
    }
    await this.persist(room)
    this.broadcastState(room)
  }

  private async join(
    code: string,
    clientId: string,
    name: string,
    send: SendFn,
    close: () => void,
    create?: { maxMembers?: number; controlMode?: 'all' | 'host' },
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    const displayName = name.trim().slice(0, 24) || 'Guest'
    let room = await this.loadRoom(code)
    let created = false
    if (!room) {
      const existing = this.rooms.get(code)
      if (existing) {
        room = existing
      } else {
        room = createRoom(
          code,
          clientId,
          create?.maxMembers,
          create?.controlMode,
        )
        this.rooms.set(code, room)
        created = true
      }
    }

    // Capacity is checked before adding a genuinely new member. A reconnecting
    // member with the same clientId does not consume an extra slot.
    if (!room.connections.has(clientId) && room.connections.size >= room.maxMembers) {
      return { ok: false, message: 'This room is full.' }
    }

    room.emptySince = null
    if (!room.connections.has(clientId) && !room.connections.has(room.hostId)) {
      room.hostId = clientId
    }

    room.connections.set(clientId, {
      clientId,
      name: displayName,
      send,
      close,
      lastReportAt: 0,
      lastDrift: null,
      lastCorrectAt: 0,
    })
    await this.persist(room)
    const state = this.snapshot(room)
    send({ type: 'room:state', room: state })
    this.broadcastState(room, clientId)
    return { ok: true }
  }

  private handleReport(
    room: Room,
    connection: Connection,
    message: Extract<ClientMessage, { type: 'sync:report' }>,
  ): void {
    // Per-connection sync diagnostics are ephemeral and deliberately not persisted.
    const now = Date.now()
    connection.lastReportAt = now
    const playback = room.playback
    if (!playback.songId) {
      connection.lastDrift = null
      return
    }

    const expected = expectedPosition(playback, now)
    const drift = expected - message.position
    connection.lastDrift = drift

    const wrongVideo =
      message.videoId !== playback.videoId || message.songId !== playback.songId
    const pausedMismatch = playback.isPlaying === message.paused
    const driftLimit = playback.isPlaying ? REPORT_DRIFT_PLAYING_S : REPORT_DRIFT_PAUSED_S
    const grossDrift = Math.abs(drift) > driftLimit

    if (!wrongVideo && !pausedMismatch && !grossDrift) return
    if (now - connection.lastCorrectAt < REPORT_CORRECT_MIN_INTERVAL_MS) return

    connection.lastCorrectAt = now
    connection.send({ type: 'sync:correct', playback, serverTime: now })
  }

  private async handlePlaybackSettings(
    room: Room,
    connection: Connection,
    message: Extract<ClientMessage, { type: 'playback:settings' }>,
  ): Promise<void> {
    if (!this.canControl(room, connection.clientId)) {
      connection.send({ type: 'error', message: 'Only the host can change playback settings.' })
      return
    }
    if (message.autoplay === undefined && message.loopQueue === undefined) return
    if (message.autoplay !== undefined) room.autoplay = message.autoplay
    if (message.loopQueue !== undefined) room.loopQueue = message.loopQueue
    await this.persist(room)
    this.broadcastState(room)
  }

  private async handleSeekArrived(
    room: Room,
    connection: Connection,
    anchorServerTime: number,
  ): Promise<void> {
    const pending = room.pendingSeek
    if (!pending || pending.anchorServerTime !== anchorServerTime) return
    if (!pending.expected.has(connection.clientId) || pending.arrived.has(connection.clientId)) {
      return
    }
    pending.arrived.add(connection.clientId)
    if (pending.arrived.size >= pending.expected.size) {
      await this.resumePendingSeek(room)
    } else {
      await this.persist(room)
    }
  }

  private async resumePendingSeek(room: Room): Promise<void> {
    const pending = room.pendingSeek
    if (!pending) return
    room.pendingSeek = null
    room.playback = {
      ...room.playback,
      isPlaying: true,
      position: pending.target,
      anchorServerTime: Date.now(),
    }
    await this.persist(room)
    this.broadcastState(room)
  }

  private async handlePlayback(
    room: Room,
    connection: Connection,
    message: Extract<ClientMessage, { type: 'playback' }>,
  ): Promise<void> {
    if (!this.canControl(room, connection.clientId)) {
      connection.send({ type: 'error', message: 'Only the host can control playback.' })
      return
    }
    const now = Date.now()
    const playback = room.playback
    const currentIndex = playback.songId
      ? room.playlist.findIndex((s) => s.id === playback.songId)
      : -1
    const current = currentIndex >= 0 ? room.playlist[currentIndex] : undefined

    // Any transport action other than seek supersedes a pending seek barrier.
    if (message.action !== 'seek') room.pendingSeek = null

    switch (message.action) {
      case 'play': {
        const song = current ?? room.playlist[0]
        if (!song) {
          connection.send({ type: 'error', message: 'Add a song to the playlist first.' })
          return
        }
        room.playback = {
          songId: song.id,
          videoId: song.videoId,
          isPlaying: true,
          position: song.id === playback.songId ? expectedPosition(playback, now) : 0,
          anchorServerTime: now,
          updatedBy: connection.clientId,
        }
        break
      }
      case 'pause': {
        if (!playback.songId) return
        room.playback = {
          ...playback,
          isPlaying: false,
          position: expectedPosition(playback, now),
          anchorServerTime: now,
          updatedBy: connection.clientId,
        }
        break
      }
      case 'seek': {
        if (!playback.songId) return
        const target = message.position ?? 0
        // Seeking while playing pauses the whole room at the target until
        // every connected client reports it has converged there (see
        // handleSeekArrived / tick timeout), then playback resumes together.
        // Seeking while paused (or while a barrier is already pending with
        // resume intent) just moves the paused anchor. A re-seek supersedes
        // the pending barrier but preserves its resume intent.
        const resumePlaying = room.pendingSeek
          ? room.pendingSeek.resumePlaying
          : playback.isPlaying
        const anchorServerTime = Math.max(now, playback.anchorServerTime + 1)
        room.playback = {
          ...playback,
          isPlaying: false,
          position: target,
          anchorServerTime,
          updatedBy: connection.clientId,
        }
        room.pendingSeek = resumePlaying
          ? {
              anchorServerTime,
              target,
              resumePlaying: true,
              createdAt: now,
              expected: new Set(room.connections.keys()),
              arrived: new Set(),
            }
          : null
        break
      }
      case 'next': {
        if (room.playlist.length === 0) return
        const nextIndex = currentIndex + 1
        if (nextIndex >= room.playlist.length && !room.loopQueue) {
          room.wasPlayingBeforeEmpty = playback.isPlaying
          room.playback = stoppedPlayback(connection.clientId)
          break
        }
        const next = room.playlist[nextIndex >= room.playlist.length ? 0 : nextIndex]!
        room.playback = {
          songId: next.id,
          videoId: next.videoId,
          isPlaying: true,
          position: 0,
          anchorServerTime: now,
          updatedBy: connection.clientId,
        }
        break
      }
      case 'jump': {
        const target = message.songId
          ? room.playlist.find((s) => s.id === message.songId)
          : undefined
        if (!target) {
          connection.send({ type: 'error', message: 'That song is not in the queue.' })
          return
        }
        room.playback = {
          songId: target.id,
          videoId: target.videoId,
          isPlaying: true,
          position: 0,
          anchorServerTime: now,
          updatedBy: connection.clientId,
        }
        break
      }
      case 'prev': {
        if (room.playlist.length === 0) return
        if (current && expectedPosition(playback, now) > 3) {
          room.playback = {
            ...playback,
            position: 0,
            anchorServerTime: now,
            updatedBy: connection.clientId,
          }
          break
        }
        const prevIndex =
          currentIndex === 0 && room.loopQueue
            ? room.playlist.length - 1
            : Math.max(0, currentIndex - 1)
        const prev = room.playlist[prevIndex]!
        room.playback = {
          songId: prev.id,
          videoId: prev.videoId,
          isPlaying: true,
          position: 0,
          anchorServerTime: now,
          updatedBy: connection.clientId,
        }
        break
      }
    }

    await this.persist(room)
    this.broadcastState(room)
  }

  private async handleAdd(
    room: Room,
    connection: Connection,
    message: Extract<ClientMessage, { type: 'playlist:add' }>,
  ): Promise<void> {
    if (!this.canControl(room, connection.clientId)) {
      connection.send({ type: 'error', message: 'Only the host can add songs.' })
      return
    }
    let metadata: { title: string; artist: string; thumbnail: Thumbnail[] }
    if (message.title) {
      metadata = {
        title: message.title,
        artist: message.artist ?? 'YouTube',
        thumbnail: message.thumbnail ?? defaultThumbnails(message.videoId),
      }
    } else {
      try {
        metadata = await fetchMetadata(message.videoId)
      } catch {
        metadata = {
          title: message.videoId,
          artist: 'YouTube',
          thumbnail: defaultThumbnails(message.videoId),
        }
      }
    }

    // The room may have been cleared while metadata was loading.
    if (!this.rooms.has(room.code)) return

    const song: Song = {
      id: crypto.randomUUID(),
      videoId: message.videoId,
      title: metadata.title,
      artist: metadata.artist,
      thumbnail: metadata.thumbnail,
      duration: message.duration ?? null,
      addedBy: connection.name,
    }
    room.playlist.push(song)

    if (!room.playback.songId) {
      room.playback = {
        songId: song.id,
        videoId: song.videoId,
        isPlaying: room.wasPlayingBeforeEmpty,
        position: 0,
        anchorServerTime: Date.now(),
        updatedBy: connection.clientId,
      }
    }

    await this.persist(room)
    this.broadcastState(room)
  }

  private async handleRemove(
    room: Room,
    connection: Connection,
    songId: string,
  ): Promise<void> {
    if (!this.canControl(room, connection.clientId)) {
      connection.send({ type: 'error', message: 'Only the host can remove songs.' })
      return
    }
    const index = room.playlist.findIndex((s) => s.id === songId)
    if (index < 0) return

    const wasCurrent = room.playback.songId === songId
    const wasPlaying = room.playback.isPlaying
    room.playlist.splice(index, 1)

    if (wasCurrent) {
      // The song a pending seek barrier was converging on is gone.
      room.pendingSeek = null
      const replacement = room.playlist[index] ?? room.playlist[index - 1] ?? null
      if (replacement) {
        room.playback = {
          songId: replacement.id,
          videoId: replacement.videoId,
          isPlaying: wasPlaying,
          position: 0,
          anchorServerTime: Date.now(),
          updatedBy: connection.clientId,
        }
      } else {
        room.wasPlayingBeforeEmpty = wasPlaying
        room.playback = stoppedPlayback(connection.clientId)
      }
    }

    await this.persist(room)
    this.broadcastState(room)
  }

  private async handleMove(
    room: Room,
    connection: Connection,
    songId: string,
    toIndex: number,
  ): Promise<void> {
    if (!this.canControl(room, connection.clientId)) {
      connection.send({ type: 'error', message: 'Only the host can reorder songs.' })
      return
    }
    const fromIndex = room.playlist.findIndex((s) => s.id === songId)
    if (fromIndex < 0) return
    const target = Math.max(0, Math.min(toIndex, room.playlist.length - 1))
    if (fromIndex === target) return

    const [song] = room.playlist.splice(fromIndex, 1)
    room.playlist.splice(target, 0, song!)
    // Playback tracks songId, so moving items never interrupts the current track.
    await this.persist(room)
    this.broadcastState(room)
  }

  private advance(room: Room, fromSongId: string, updatedBy: string): void {
    const now = Date.now()
    const index = room.playlist.findIndex((s) => s.id === fromSongId)
    const current = index >= 0 ? room.playlist[index] : undefined
    if (!current) {
      room.playback = stoppedPlayback(updatedBy)
      return
    }

    // Autoplay off: stay on the ended song, paused and rewound to the start.
    // (Manual next/prev/jump still move around the queue as usual.)
    if (!room.autoplay) {
      room.playback = {
        songId: current.id,
        videoId: current.videoId,
        isPlaying: false,
        position: 0,
        anchorServerTime: now,
        updatedBy,
      }
      return
    }

    const next = room.playlist[index + 1] ?? (room.loopQueue ? room.playlist[0] : undefined)
    if (!next) {
      room.wasPlayingBeforeEmpty = true
      room.playback = stoppedPlayback(updatedBy)
      return
    }
    room.playback = {
      songId: next.id,
      videoId: next.videoId,
      isPlaying: true,
      position: 0,
      anchorServerTime: now,
      updatedBy,
    }
  }

  private snapshot(room: Room): RoomState {
    const members: Member[] = [...room.connections.values()].map((c) => ({
      id: c.clientId,
      name: c.name,
      isHost: c.clientId === room.hostId,
    }))
    return {
      code: room.code,
      hostId: room.hostId,
      members,
      playlist: room.playlist,
      playback: room.playback,
      autoplay: room.autoplay,
      loopQueue: room.loopQueue,
      maxMembers: room.maxMembers,
      controlMode: room.controlMode,
      serverTime: Date.now(),
    }
  }

  private broadcastState(room: Room, excludeClientId?: string): void {
    const state: ServerMessage = { type: 'room:state', room: this.snapshot(room) }
    for (const connection of room.connections.values()) {
      if (connection.clientId !== excludeClientId) connection.send(state)
    }
  }
}
