import type { PlaybackState, Song } from '@music-in-sync/shared'

/** Seek barrier persisted with the room (in memory as Sets, JSON arrays in Redis). */
export interface StoredPendingSeek {
  anchorServerTime: number
  target: number
  resumePlaying: boolean
  createdAt: number
  expected: Set<string>
  arrived: Set<string>
}

/**
 * Persistent half of a room. Live socket connections and per-connection sync
 * diagnostics stay in RoomManager and are never stored.
 */
export interface StoredRoom {
  code: string
  hostId: string
  playlist: Song[]
  playback: PlaybackState
  autoplay: boolean
  loopQueue: boolean
  maxMembers: number
  controlMode: 'all' | 'host'
  pendingSeek: StoredPendingSeek | null
  wasPlayingBeforeEmpty: boolean
  emptySince: number | null
  updatedAt: number
}

export type StoreKind = 'redis' | 'memory'

export interface RoomStore {
  readonly kind: StoreKind
  load(code: string): Promise<StoredRoom | null>
  save(room: StoredRoom): Promise<void>
  remove(code: string): Promise<void>
  exists(code: string): Promise<boolean>
}
