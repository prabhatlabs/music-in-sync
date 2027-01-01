import type { ControlMode } from './config'

export * from './config'

export const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/

export interface Thumbnail {
  url: string
  width: number
  height: number
  size: "sm" | "lg"
}

export interface Song {
  id: string
  videoId: string
  title: string
  artist: string
  thumbnail: Thumbnail[]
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
  /** When true (default), the next queue item starts playing automatically
   *  when the current track ends; when false the room stays on the ended
   *  song, paused and rewound. Manual next/prev/jump are unaffected. */
  autoplay: boolean
  /** When true, reaching the end of the queue wraps around to the first
   *  song (auto-advance and manual next/prev) instead of stopping/clamping. */
  loopQueue: boolean
  /** Maximum number of simultaneous members, including the host. */
  maxMembers: number
  /** 'all' lets every member control playback and the queue; 'host' restricts
   *  shared controls to the host. */
  controlMode: ControlMode
  serverTime: number
}

export interface RoomCreateOptions {
  maxMembers?: number
  controlMode?: ControlMode
}

export interface SearchResult {
  videoId: string
  title: string
  artist: string
  duration: string | null
  thumbnail: Thumbnail[]
}

export type ClientMessage =
  | {
      type: 'join'
      roomCode: string
      clientId: string
      name: string
      /** Only used when this join creates the room; ignored for existing rooms. */
      create?: RoomCreateOptions
    }
  | {
      type: 'playback'
      action: 'play' | 'pause' | 'seek' | 'next' | 'prev' | 'jump'
      position?: number
      /** Required for action: 'jump' — id of the playlist song to play now. */
      songId?: string
    }
  | { type: 'playback:settings'; autoplay?: boolean; loopQueue?: boolean }
  | { type: 'room:policy'; controlMode: ControlMode }
  | { type: 'member:remove'; clientId: string }
  | {
      type: 'playlist:add'
      videoId: string
      title?: string
      artist?: string
      thumbnail?: Thumbnail[]
      duration?: string | null
    }
  | { type: 'playlist:remove'; songId: string }
  | { type: 'playlist:move'; songId: string; toIndex: number }
  | { type: 'track:ended'; songId: string }
  /** Client has applied a paused seek anchor (position converged). The
   *  server only counts this while a seek barrier is pending for that exact
   *  anchor; when every connected client has arrived it resumes playback. */
  | { type: 'seek:arrived'; anchorServerTime: number }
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
  | { type: 'join:rejected'; message: string }
  | { type: 'room:removed'; message: string }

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
  thumbnail: Thumbnail[]
}

export interface LyricLine {
  /** Start time of the line in milliseconds from the start of the track. */
  timeMs: number
  text: string
}

export type LyricsSource = 'lrclib' | 'jiosaavn' | 'youtube' | 'lyrics.ovh'

export type LyricsResult =
  | {
      status: 'found'
      kind: 'synced'
      source: LyricsSource
      trackName: string
      artistName: string
      syncedLines: LyricLine[]
      plainLyrics: string | null
    }
  | {
      status: 'found'
      kind: 'plain'
      source: LyricsSource
      trackName: string
      artistName: string
      plainLyrics: string
    }
  | {
      status: 'instrumental'
      source: LyricsSource
      trackName: string
      artistName: string
    }
  | { status: 'not-found' }
