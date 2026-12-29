import type {
  ClientMessage,
  Member,
  PlaybackState,
  RoomState,
  ServerMessage,
  Song,
} from '@music-in-sync/shared'
import { VIDEO_ID_PATTERN, expectedPosition } from '@music-in-sync/shared'
import { z } from 'zod'
import { fetchMetadata } from './youtube'

export type SendFn = (message: ServerMessage) => void

export interface SocketSession {
  roomCode: string | null
  clientId: string | null
  send: SendFn
}

interface Connection {
  clientId: string
  name: string
  send: SendFn
  /** Server-clock ms of this client's last sync report (0 = none). */
  lastReportAt: number
  /** Last measured drift (expected − reported) in seconds, or null. */
  lastDrift: number | null
  /** Server-clock ms of the last targeted correction sent (rate limit). */
  lastCorrectAt: number
}

interface Room {
  code: string
  hostId: string
  connections: Map<string, Connection>
  playlist: Song[]
  playback: PlaybackState
  wasPlayingBeforeEmpty: boolean
  emptySince: number | null
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const ROOM_GRACE_MS = 60_000
// Targeted corrections: at most one unicast per client per interval, and
// only when the reported drift is gross — routine sub-second drift is the
// client's own anchor-apply/recovery job. Reports never move the global
// anchor; they only tell us this one client needs re-syncing.
const REPORT_CORRECT_MIN_INTERVAL_MS = 5_000
const REPORT_DRIFT_PLAYING_S = 3.0
const REPORT_DRIFT_PAUSED_S = 1.5

const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('join'),
    roomCode: z.string().min(4).max(8),
    clientId: z.string().min(8).max(64),
    name: z.string().max(24),
  }),
  z.object({
    type: z.literal('playback'),
    action: z.enum(['play', 'pause', 'seek', 'next', 'prev']),
    position: z.number().finite().min(0).max(86400).optional(),
  }),
  z.object({
    type: z.literal('playlist:add'),
    videoId: z.string().regex(VIDEO_ID_PATTERN),
    title: z.string().max(200).optional(),
    artist: z.string().max(120).optional(),
    thumbnail: z.string().url().optional(),
    duration: z.string().max(20).nullable().optional(),
  }),
  z.object({ type: z.literal('playlist:remove'), songId: z.string().uuid() }),
  z.object({
    type: z.literal('playlist:move'),
    songId: z.string().uuid(),
    toIndex: z.number().int().min(0).max(1000),
  }),
  z.object({ type: z.literal('track:ended'), songId: z.string().uuid() }),
  z.object({ type: z.literal('ping'), clientTime: z.number().finite() }),
  z.object({
    type: z.literal('sync:report'),
    songId: z.string().uuid().nullable(),
    videoId: z.string().regex(VIDEO_ID_PATTERN).nullable(),
    position: z.number().finite().min(0).max(86400),
    paused: z.boolean(),
  }),
])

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

export class RoomManager {
  private rooms = new Map<string, Room>()

  createCode(): string {
    let code = generateRoomCode()
    while (this.rooms.has(code)) code = generateRoomCode()
    return code
  }

  getState(code: string): RoomState | null {
    const room = this.rooms.get(code.toUpperCase())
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
      this.join(code, message.clientId, message.name, send)
      session.roomCode = code
      session.clientId = message.clientId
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
          this.handlePlayback(room, connection, message)
          return
        case 'playlist:add':
          await this.handleAdd(room, connection, message)
          return
        case 'playlist:remove':
          this.handleRemove(room, connection, message.songId)
          return
        case 'playlist:move':
          this.handleMove(room, message.songId, message.toIndex)
          return
        case 'track:ended':
          if (room.playback.songId === message.songId && room.playback.isPlaying) {
            this.advance(room, message.songId, connection.clientId, true)
            this.broadcastState(room)
          }
          return
      }
    } catch (error) {
      console.error('[rooms] handler error', error)
      send({ type: 'error', message: 'Could not process that request.' })
    }
  }

  leaveSession(session: SocketSession): void {
    if (session.roomCode && session.clientId) {
      this.leave(session.roomCode, session.clientId, session.send)
    }
    session.roomCode = null
    session.clientId = null
  }

  private leave(roomCode: string, clientId: string, send: SendFn): void {
    const room = this.rooms.get(roomCode)
    if (!room) return
    const connection = room.connections.get(clientId)
    if (!connection || connection.send !== send) return
    room.connections.delete(clientId)

    if (room.connections.size === 0) {
      room.emptySince = Date.now()
      return
    }

    if (room.hostId === clientId) {
      room.hostId = room.connections.keys().next().value!
    }
    this.broadcastState(room)
  }

  tick(): void {
    const now = Date.now()
    for (const [code, room] of this.rooms) {
      if (room.connections.size === 0) {
        if (room.emptySince !== null && now - room.emptySince > ROOM_GRACE_MS) {
          this.rooms.delete(code)
        }
        continue
      }
      const tick: ServerMessage = {
        type: 'sync:tick',
        playback: room.playback,
        serverTime: now,
      }
      for (const connection of room.connections.values()) connection.send(tick)
    }
  }

  private join(
    code: string,
    clientId: string,
    name: string,
    send: SendFn,
  ): void {
    const displayName = name.trim().slice(0, 24) || 'Guest'
    let room = this.rooms.get(code)
    if (!room) {
      room = {
        code,
        hostId: clientId,
        connections: new Map(),
        playlist: [],
        playback: stoppedPlayback(null),
        wasPlayingBeforeEmpty: false,
        emptySince: null,
      }
      this.rooms.set(code, room)
    }

    room.emptySince = null
    if (!room.connections.has(clientId) && !room.connections.has(room.hostId)) {
      room.hostId = clientId
    }

    room.connections.set(clientId, {
      clientId,
      name: displayName,
      send,
      lastReportAt: 0,
      lastDrift: null,
      lastCorrectAt: 0,
    })
    const state = this.snapshot(room)
    send({ type: 'room:state', room: state })
    this.broadcastState(room, clientId)
  }

  private handleReport(
    room: Room,
    connection: Connection,
    message: Extract<ClientMessage, { type: 'sync:report' }>,
  ): void {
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

  private handlePlayback(
    room: Room,
    connection: Connection,
    message: Extract<ClientMessage, { type: 'playback' }>,
  ): void {
    const now = Date.now()
    const playback = room.playback
    const currentIndex = playback.songId
      ? room.playlist.findIndex((s) => s.id === playback.songId)
      : -1
    const current = currentIndex >= 0 ? room.playlist[currentIndex] : undefined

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
        room.playback = {
          ...playback,
          isPlaying: playback.isPlaying,
          position: message.position ?? 0,
          anchorServerTime: now,
          updatedBy: connection.clientId,
        }
        break
      }
      case 'next': {
        if (room.playlist.length === 0) return
        const nextIndex = currentIndex + 1
        if (nextIndex >= room.playlist.length) {
          room.wasPlayingBeforeEmpty = playback.isPlaying
          room.playback = stoppedPlayback(connection.clientId)
          break
        }
        const next = room.playlist[nextIndex]!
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
        const prevIndex = Math.max(0, currentIndex - 1)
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

    this.broadcastState(room)
  }

  private async handleAdd(
    room: Room,
    connection: Connection,
    message: Extract<ClientMessage, { type: 'playlist:add' }>,
  ): Promise<void> {
    let metadata: { title: string; artist: string; thumbnail: string }
    if (message.title) {
      metadata = {
        title: message.title,
        artist: message.artist ?? 'YouTube',
        thumbnail:
          message.thumbnail ??
          `https://i.ytimg.com/vi/${message.videoId}/mqdefault.jpg`,
      }
    } else {
      try {
        metadata = await fetchMetadata(message.videoId)
      } catch {
        metadata = {
          title: message.videoId,
          artist: 'YouTube',
          thumbnail: `https://i.ytimg.com/vi/${message.videoId}/mqdefault.jpg`,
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

    this.broadcastState(room)
  }

  private handleRemove(room: Room, connection: Connection, songId: string): void {
    const index = room.playlist.findIndex((s) => s.id === songId)
    if (index < 0) return

    const wasCurrent = room.playback.songId === songId
    const wasPlaying = room.playback.isPlaying
    room.playlist.splice(index, 1)

    if (wasCurrent) {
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

    this.broadcastState(room)
  }

  private handleMove(room: Room, songId: string, toIndex: number): void {
    const fromIndex = room.playlist.findIndex((s) => s.id === songId)
    if (fromIndex < 0) return
    const target = Math.max(0, Math.min(toIndex, room.playlist.length - 1))
    if (fromIndex === target) return

    const [song] = room.playlist.splice(fromIndex, 1)
    room.playlist.splice(target, 0, song!)
    // Playback tracks songId, so moving items never interrupts the current track.
    this.broadcastState(room)
  }

  private advance(
    room: Room,
    fromSongId: string,
    updatedBy: string,
    autoPlay: boolean,
  ): void {
    const index = room.playlist.findIndex((s) => s.id === fromSongId)
    const next = index >= 0 ? room.playlist[index + 1] : undefined
    if (!next) {
      room.wasPlayingBeforeEmpty = autoPlay
      room.playback = stoppedPlayback(updatedBy)
      return
    }
    room.playback = {
      songId: next.id,
      videoId: next.videoId,
      isPlaying: autoPlay,
      position: 0,
      anchorServerTime: Date.now(),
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
