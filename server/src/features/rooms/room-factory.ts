import type { ControlMode, PlaybackState } from '@music-in-sync/shared'
import { ROOM, ROOM_DEFAULTS, clampMaxMembers } from '@music-in-sync/shared'
import type { Room } from './room.types'
import type { StoredRoom } from './store/room.store'

export function generateRoomCode(): string {
  let code = ''
  for (let i = 0; i < ROOM.code.length; i++) {
    code +=
      ROOM.code.characters[Math.floor(Math.random() * ROOM.code.characters.length)]
  }
  return code
}

export function stoppedPlayback(updatedBy: string | null): PlaybackState {
  return {
    songId: null,
    videoId: null,
    isPlaying: false,
    position: 0,
    anchorServerTime: Date.now(),
    updatedBy,
  }
}

export function createRoom(
  code: string,
  hostId: string,
  maxMembers: number = ROOM_DEFAULTS.maxMembers,
  controlMode: ControlMode = ROOM_DEFAULTS.controlMode,
): Room {
  return {
    code,
    hostId,
    connections: new Map(),
    playlist: [],
    playback: stoppedPlayback(null),
    autoplay: ROOM_DEFAULTS.autoplay,
    loopQueue: ROOM_DEFAULTS.loopQueue,
    maxMembers: clampMaxMembers(maxMembers),
    controlMode: controlMode === 'host' ? 'host' : ROOM_DEFAULTS.controlMode,
    pendingSeek: null,
    wasPlayingBeforeEmpty: false,
    emptySince: null,
    updatedAt: Date.now(),
  }
}

/** Only the persistent half of a room is handed to the store. */
export function toStoredRoom(room: Room): StoredRoom {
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
