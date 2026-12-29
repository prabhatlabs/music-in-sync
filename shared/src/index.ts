export const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/

export interface Song {
  id: string
  videoId: string
  title: string
  artist: string
  thumbnail: string
  duration: string | null
  addedBy: string
}

export interface Member {
  id: string
  name: string
  isHost: boolean
}

export interface PlaybackState {
  songId: string | null
  videoId: string | null
  isPlaying: boolean
  /** Playback position in seconds at anchorServerTime (ms epoch). */
  position: number
  anchorServerTime: number
  updatedBy: string | null
}

export interface RoomState {
  code: string
  hostId: string
  members: Member[]
  playlist: Song[]
  playback: PlaybackState
  serverTime: number
}

export interface SearchResult {
  videoId: string
  title: string
  artist: string
  duration: string | null
  thumbnail: string
}

export type ClientMessage =
  | { type: 'join'; roomCode: string; clientId: string; name: string }
  | {
      type: 'playback'
      action: 'play' | 'pause' | 'seek' | 'next' | 'prev'
      position?: number
    }
  | {
      type: 'playlist:add'
      videoId: string
      title?: string
      artist?: string
      thumbnail?: string
      duration?: string | null
    }
  | { type: 'playlist:remove'; songId: string }
  | { type: 'playlist:move'; songId: string; toIndex: number }
  | { type: 'track:ended'; songId: string }
  | { type: 'ping'; clientTime: number }
  /** Client reports its actual playback position so the server can spot
   *  (and targetedly fix) a client that has drifted from the anchor. */
  | {
      type: 'sync:report'
      songId: string | null
      videoId: string | null
      position: number
      paused: boolean
    }

export type ServerMessage =
  | { type: 'room:state'; room: RoomState }
  | { type: 'sync:tick'; playback: PlaybackState; serverTime: number }
  /** Unicast to one client whose report showed it drifted from the anchor:
   *  re-apply this anchor now (forced), without disturbing other clients. */
  | { type: 'sync:correct'; playback: PlaybackState; serverTime: number }
  | { type: 'pong'; clientTime: number; serverTime: number }
  | { type: 'error'; message: string }

export function expectedPosition(
  playback: PlaybackState,
  now: number = Date.now(),
): number {
  if (!playback.songId) return 0
  const elapsed = playback.isPlaying
    ? Math.max(0, now - playback.anchorServerTime) / 1000
    : 0
  return Math.max(0, playback.position + elapsed)
}

export interface VideoMetadata {
  videoId: string
  title: string
  artist: string
  thumbnail: string
}
