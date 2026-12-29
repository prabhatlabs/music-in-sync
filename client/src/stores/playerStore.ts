import type videojs from 'video.js'
import { sendIframeCommand } from '@/lib/youtube'
import { create } from 'zustand'
import { useRoomStore } from './roomStore'

type VjsPlayer = ReturnType<typeof videojs>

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
  audioOnly: boolean
  isScrubbing: boolean
  scrubTime: number
  attach: (instance: VjsPlayer | null) => void
  unlock: () => void
  sync: (target: SyncTarget) => void
  updateTime: () => void
  setEmbedError: (code: number | null) => void
  beginScrub: () => void
  updateScrub: (time: number) => void
  commitScrub: (time: number) => void
  cancelScrub: () => void
  toggleAudioOnly: () => void
}

const AUDIO_ONLY_KEY = 'music-in-sync:audio-only'

let instance: VjsPlayer | null = null
let currentSongId: string | null = null
let latestTarget: SyncTarget | null = null
let pendingSeek: { position: number; until: number } | null = null

function loadAudioOnly(): boolean {
  return localStorage.getItem(AUDIO_ONLY_KEY) === 'true'
}

function applyTarget(): void {
  const target = latestTarget
  const state = usePlayerStore.getState()
  if (!instance || !target || !state.unlocked || state.isScrubbing) return
  if (target.songId !== currentSongId) return

  try {
    const actual = instance.currentTime() ?? 0
    const diff = target.position - actual
    const threshold = target.isPlaying ? 1.5 : 0.35
    const duration = instance.duration() || 0
    const now = Date.now()

    // While a programmatic seek is still settling (YouTube reports stale
    // positions for ~1s), don't issue another seek unless the server target
    // moved beyond the threshold.
    const seekInFlight =
      pendingSeek !== null &&
      now < pendingSeek.until &&
      Math.abs(target.position - pendingSeek.position) <= threshold
    if (!seekInFlight && Math.abs(diff) > threshold) {
      pendingSeek = { position: target.position, until: now + 3000 }
      instance.currentTime(Math.max(0, target.position))
    }
    if (pendingSeek && now >= pendingSeek.until) pendingSeek = null
    if (pendingSeek && Math.abs(actual - pendingSeek.position) <= threshold) pendingSeek = null

    if (target.isPlaying && instance.paused()) {
      void instance.play()
    }
    if (!target.isPlaying && !instance.paused()) {
      instance.pause()
    }
    usePlayerStore.setState({
      drift: Math.abs(diff),
      currentTime: actual,
      duration,
    })
  } catch {
    // Player can briefly be unavailable during video transitions.
  }
}

export const usePlayerStore = create<PlayerStore>((set, get) => ({
  unlocked: false,
  ready: false,
  currentTime: 0,
  duration: 0,
  drift: 0,
  embedError: null,
  audioOnly: loadAudioOnly(),
  isScrubbing: false,
  scrubTime: 0,

  attach: (player) => {
    if (instance === player) return
    instance = player
    set({ ready: false, embedError: null, currentTime: 0, duration: 0 })

    if (!player) return

    player.on('ready', () => {
      set({ ready: true })
      if (get().unlocked) {
        player.muted(false)
        player.volume(1)
        const frame = player.el().querySelector('iframe')
        if (frame) {
          sendIframeCommand(frame, 'unMute')
          sendIframeCommand(frame, 'setVolume', [100])
        }
      }
      applyTarget()
    })

    player.on('ended', () => {
      if (currentSongId) {
        useRoomStore.getState().send({ type: 'track:ended', songId: currentSongId })
      }
    })

    player.on('error', () => {
      const tech = player.tech(true) as { errorNumber?: number } | undefined
      set({ embedError: tech?.errorNumber ?? player.error()?.code ?? -1 })
    })
  },

  unlock: () => {
    set({ unlocked: true })
    // Unmute and play synchronously inside the user gesture so audio is allowed.
    if (instance) {
      instance.muted(false)
      instance.volume(1)
      const frame = instance.el().querySelector('iframe')
      if (frame) {
        sendIframeCommand(frame, 'unMute')
        sendIframeCommand(frame, 'setVolume', [100])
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
    if (!instance || get().isScrubbing) return
    try {
      set({ currentTime: instance.currentTime() ?? 0, duration: instance.duration() ?? 0 })
    } catch {
      // ignore
    }
  },

  setEmbedError: (code) => set({ embedError: code }),

  beginScrub: () => set({ isScrubbing: true, scrubTime: get().currentTime }),

  updateScrub: (time) => set({ scrubTime: time }),

  commitScrub: (time) => {
    const wasScrubbing = get().isScrubbing
    set({ isScrubbing: false, scrubTime: time, currentTime: time })
    // Only broadcast a seek that originated from a real user interaction.
    if (wasScrubbing) {
      useRoomStore.getState().send({ type: 'playback', action: 'seek', position: time })
    }
  },

  cancelScrub: () => set({ isScrubbing: false, scrubTime: get().currentTime }),

  toggleAudioOnly: () => {
    const next = !get().audioOnly
    localStorage.setItem(AUDIO_ONLY_KEY, String(next))
    set({ audioOnly: next })
  },
}))

export function setCurrentSongId(songId: string | null): void {
  currentSongId = songId
  pendingSeek = null
  usePlayerStore.setState({ embedError: null, currentTime: 0, duration: 0 })
  applyTarget()
}
