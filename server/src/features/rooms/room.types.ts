import type { ServerMessage } from '@music-in-sync/shared'
import type { StoredRoom } from './store/room.store'

export type SendFn = (message: ServerMessage) => void

export interface SocketSession {
  roomCode: string | null
  clientId: string | null
  send: SendFn
  close: () => void
}

export interface Connection {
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
export interface PendingSeek {
  /** Anchor time of the paused seek broadcast; clients echo it to ack. */
  anchorServerTime: number
  target: number
  resumePlaying: boolean
  createdAt: number
  expected: Set<string>
  arrived: Set<string>
}

/** Runtime room: the persisted room state plus this process's live sockets. */
export interface Room extends StoredRoom {
  connections: Map<string, Connection>
}
