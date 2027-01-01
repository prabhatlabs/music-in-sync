import type { PlaybackState, Song } from '@music-in-sync/shared'
import { ROOM, ROOM_DEFAULTS, clampMaxMembers } from '@music-in-sync/shared'
import type { StoredPendingSeek, StoredRoom } from './room.store'

type SerializedPendingSeek = Omit<StoredPendingSeek, 'expected' | 'arrived'> & {
  expected: string[]
  arrived: string[]
}

type SerializedRoom = Omit<StoredRoom, 'pendingSeek'> & {
  pendingSeek: SerializedPendingSeek | null
}

/** JSON form written to Redis: Sets become arrays. */
export function serializeRoom(room: StoredRoom): string {
  const pendingSeek = room.pendingSeek
    ? {
        ...room.pendingSeek,
        expected: [...room.pendingSeek.expected],
        arrived: [...room.pendingSeek.arrived],
      }
    : null
  const payload: SerializedRoom = { ...room, pendingSeek }
  return JSON.stringify(payload)
}

/** Parse a stored payload back into the canonical Map/Set-shaped domain object. */
export function deserializeRoom(raw: string): StoredRoom | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(data)) return null

  const { code, hostId, playlist, playback } = data
  if (typeof code !== 'string' || typeof hostId !== 'string') return null
  if (!Array.isArray(playlist) || !isRecord(playback)) return null

  return {
    code,
    hostId,
    playlist: playlist as unknown as Song[],
    playback: playback as unknown as PlaybackState,
    autoplay: typeof data.autoplay === 'boolean' ? data.autoplay : ROOM_DEFAULTS.autoplay,
    loopQueue: typeof data.loopQueue === 'boolean' ? data.loopQueue : ROOM_DEFAULTS.loopQueue,
    maxMembers: clampMaxMembers(data.maxMembers),
    controlMode: data.controlMode === 'host' ? 'host' : ROOM_DEFAULTS.controlMode,
    pendingSeek: parsePendingSeek(data.pendingSeek),
    wasPlayingBeforeEmpty:
      typeof data.wasPlayingBeforeEmpty === 'boolean' ? data.wasPlayingBeforeEmpty : false,
    emptySince: typeof data.emptySince === 'number' ? data.emptySince : null,
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
  }
}

/** Remaining TTL for an empty room, or null when the room has no expiry (occupied). */
export function emptyRoomTTLMs(room: StoredRoom): number | null {
  if (room.emptySince === null) return null
  return Math.max(0, ROOM.emptyTtlMs - (Date.now() - room.emptySince))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePendingSeek(value: unknown): StoredPendingSeek | null {
  if (!isRecord(value)) return null
  const { anchorServerTime, target, resumePlaying, createdAt, expected, arrived } = value
  if (
    typeof anchorServerTime !== 'number' ||
    typeof target !== 'number' ||
    typeof resumePlaying !== 'boolean' ||
    typeof createdAt !== 'number' ||
    !Array.isArray(expected) ||
    !Array.isArray(arrived)
  ) {
    return null
  }
  return {
    anchorServerTime,
    target,
    resumePlaying,
    createdAt,
    expected: new Set(stringItems(expected)),
    arrived: new Set(stringItems(arrived)),
  }
}

function stringItems(values: unknown[]): string[] {
  return values.filter((value): value is string => typeof value === 'string')
}
