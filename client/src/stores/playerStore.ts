import { loadYouTubeAPI, sendIframeCommand } from '@/lib/youtube'
import type { YTPlayer } from '@/types/youtube'
import { create } from 'zustand'
import { useRoomStore } from './roomStore'

export interface SyncTarget {
  songId: string | null
  videoId: string | null
  isPlaying: boolean
  position: number
}

interface PlayerStore {
  unlocked: boolean
  ready: boolean
  currentTime: number
  duration: number
  drift: number
  embedError: number | null
  attach: (
    iframe: HTMLIFrameElement | null,
    videoId: string | null,
    songId: string | null,
  ) => void
  unlock: () => void
  sync: (target: SyncTarget) => void
  updateTime: () => void
}

const PLAYING = 1
const BUFFERING = 3

let player: YTPlayer | null = null
let attachedIframe: HTMLIFrameElement | null = null
let currentSongId: string | null = null
let latestTarget: SyncTarget | null = null
let attachGeneration = 0

function applyTarget(): void {
  const target = latestTarget
  if (!player || !target || !usePlayerStore.getState().unlocked) return
  if (target.songId !== currentSongId) return

  try {
    const state = player.getPlayerState()
    const actual = player.getCurrentTime()
    const diff = target.position - actual
    const threshold = target.isPlaying ? 0.75 : 0.35
    if (Math.abs(diff) > threshold) {
      player.seekTo(Math.max(0, target.position), true)
    }
    if (target.isPlaying && state !== PLAYING && state !== BUFFERING) {
      player.playVideo()
    }
    if (!target.isPlaying && (state === PLAYING || state === BUFFERING)) {
      player.pauseVideo()
    }
    usePlayerStore.setState({
      drift: Math.abs(diff),
      currentTime: actual,
      duration: player.getDuration(),
    })
  } catch {
    // Player can briefly be unavailable during video transitions.
  }
}

export const usePlayerStore = create<PlayerStore>((set) => ({
  unlocked: false,
  ready: false,
  currentTime: 0,
  duration: 0,
  drift: 0,
  embedError: null,

  attach: (iframe, videoId, songId) => {
    if (attachedIframe === iframe && currentSongId === songId && player) return
    const generation = ++attachGeneration
    attachedIframe = iframe
    currentSongId = songId
    set({ ready: false, embedError: null, currentTime: 0, duration: 0 })

    if (!iframe || !videoId) {
      player = null
      return
    }

    void loadYouTubeAPI()
      .then((YT) => {
        if (generation !== attachGeneration || attachedIframe !== iframe || currentSongId !== songId) {
          return
        }
        player = new YT.Player(iframe, {
          events: {
            onReady: () => {
              set({ ready: true })
              applyTarget()
            },
            onStateChange: (event) => {
              if (event.data === 0 && currentSongId) {
                useRoomStore.getState().send({ type: 'track:ended', songId: currentSongId })
              }
            },
            onError: (event) => {
              set({ embedError: event.data })
            },
          },
        })
      })
      .catch(() => set({ embedError: -1 }))
  },

  unlock: () => {
    set({ unlocked: true })
    // Send commands synchronously inside the click gesture so audio is allowed.
    if (attachedIframe) {
      sendIframeCommand(attachedIframe, 'unMute')
      sendIframeCommand(attachedIframe, 'setVolume', [100])
      if (latestTarget?.isPlaying) sendIframeCommand(attachedIframe, 'playVideo')
    }
    if (player) {
      try {
        player.unMute()
        player.setVolume(100)
      } catch {
        // ignore
      }
    }
    applyTarget()
  },

  sync: (target) => {
    latestTarget = target
    if (target.songId !== currentSongId) return
    applyTarget()
  },

  updateTime: () => {
    if (!player) return
    try {
      set({ currentTime: player.getCurrentTime(), duration: player.getDuration() })
    } catch {
      // ignore
    }
  },
}))
