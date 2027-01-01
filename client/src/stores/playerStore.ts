import { PLAYER, isEmbedBlockedError } from '@music-in-sync/shared'
import type videojs from 'video.js'
import { sendIframeCommand } from '@/lib/youtube'
import { create } from 'zustand'
import { useRoomStore } from './roomStore'

type VjsPlayer = ReturnType<typeof videojs>

export interface SyncTarget {
  songId: string | null
  videoId: string | null
  isPlaying: boolean
  /** Expected position (seconds) right now, per the server anchor. */
  position: number
  /** Identifies one server playback anchor; unchanged across sync ticks. */
  anchorKey: string
  /** Server-clock ms of the anchor; echoed back in seek:arrived acks. */
  anchorServerTime: number
  /** Server unicast sync:correct for this tab: re-apply the anchor now. */
  force?: boolean
  /** Manual header force-sync for this tab: like force, but also bypasses the
   *  seek settle window at the (lower) manual threshold. One-shot. */
  manual?: boolean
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
  report: () => void
  /** Manual force-sync for this tab only (header button): re-apply the latest
   *  anchor now, bypassing settle/recovery guards, and report to the server
   *  as a backstop. Returns false when guarded out (cooldown, locked tab,
   *  no track, disconnected, scrubbing, embed-blocked). */
  forceSync: () => boolean
  setEmbedError: (code: number | null) => void
  beginScrub: () => void
  updateScrub: (time: number) => void
  commitScrub: (time: number) => void
  cancelScrub: () => void
  seekTo: (time: number) => void
  toggleAudioOnly: () => void
}

const AUDIO_ONLY_KEY = 'music-in-sync:audio-only'

let instance: VjsPlayer | null = null
let currentSongId: string | null = null
let loadedVideoId: string | null = null
let latestTarget: SyncTarget | null = null
let appliedAnchorKey: string | null = null
let lastSeekAt = 0
let lastPlayAt = 0
let lastPauseAt = 0
let lastReportAt = 0
/** Last manual header force-sync click (anti spam-click loop). */
let lastManualForceAt = 0
/** Key (songId|anchorKey) for which track:ended was already sent, so the
 *  ended-event path and the near-end fallback can't double-report. */
let endedReportedKey: string | null = null
/** Anchor keys for which a seek:arrived ack was already sent. */
let seekAckedKey: string | null = null
/** Anchor keys for which updateTime already issued a fallback paused seek
 *  (locked tabs, where applyTarget does not seek). */
let seekFallbackKey: string | null = null
/** Set when the source just changed: the next applyTarget must not seek,
 *  because currentTime() still describes the previous video until the tech
 *  has processed the new source. Later ticks seek with fresh values. */
let suppressNextSeek = false
/** Last paused-anchor recovery seek issued by updateTime (anti-loop). */
let lastRecoverySeekAt = 0
/** Anchor key for which a wrong-source reload was already issued. */
let wrongSourceReloadKey: string | null = null
/** When the current source was last (re)loaded; wrong-source checks give the
 *  tech a grace window after a load before trusting its reported identity. */
let lastSourceChangeAt = 0

function loadAudioOnly(): boolean {
  return localStorage.getItem(AUDIO_ONLY_KEY) === 'true'
}

function applyTarget(): void {
  const target = latestTarget
  const state = usePlayerStore.getState()
  // Note: no readiness gate here. play()/pause() are safe before the tech
  // is ready (videojs-youtube queues play via playOnReady), and playback
  // must never depend on our own 'ready' flag having fired. Only the seek
  // decision below waits for loaded metadata.
  if (!instance || !target || !state.unlocked || state.isScrubbing) return
  if (target.songId !== currentSongId) return

  // First apply after a source change: currentTime() may still describe the
  // previous video, so skip the seek decision this once (appliedAnchorKey
  // stays unset, so the next tick still treats this as a new anchor).
  const skipSeek = suppressNextSeek
  suppressNextSeek = false

  try {
    const actual = instance.currentTime() ?? 0
    const diff = target.position - actual
    const duration = instance.duration() || 0
    const now = Date.now()
    const isNewAnchor = target.anchorKey !== appliedAnchorKey
    const inSettle = now - lastSeekAt < PLAYER.seekSettleMs
    const playerSeeking = instance.seeking()

    // Seek exactly once per new anchor (user play/pause/seek/next/...).
    // Repeated ticks for the same anchor fall through to gross-drift
    // recovery only, so a buffering stall can never retrigger seeks.
    // A new anchor arriving during the settle window is deferred, not
    // dropped: appliedAnchorKey only advances once it is actually handled.
    // A forced sync (server unicast after this tab reported gross drift)
    // re-applies the anchor immediately; gross forced drift even bypasses
    // the settle window, since the server judged this tab badly off.
    // A manual force-sync (header button) likewise bypasses the settle
    // window — the user explicitly asked — but still respects skipSeek,
    // loaded metadata, and an in-progress seek, and it is one-shot, so it
    // cannot become the poor-network correction loop the settle guards.
    const forced = target.force === true
    const manual = target.manual === true
    const forcedGross =
      forced &&
      Math.abs(diff) > (target.isPlaying ? PLAYER.forcedGrossPlayingS : PLAYER.forcedGrossPausedS)
    let shouldSeek = false
    const loaded = instance.readyState() > 0
    // Paused-anchor seeks bypass the settle window: seeking while paused
    // does not cause the playing-seek correction loop the settle guards.
    const pausedSeek = !target.isPlaying && isNewAnchor
    if (!skipSeek && ((!inSettle || forcedGross || pausedSeek || manual) && !playerSeeking && loaded)) {
      if (isNewAnchor || forced) {
        const threshold = manual
          ? PLAYER.manualForceThresholdS
          : target.isPlaying
            ? PLAYER.anchorThresholdPlayingS
            : PLAYER.anchorThresholdPausedS
        shouldSeek = Math.abs(diff) > threshold
        if (!shouldSeek) appliedAnchorKey = target.anchorKey
      } else if (now - lastSeekAt >= PLAYER.recoveryCooldownMs) {
        const driftLimit = target.isPlaying ? PLAYER.recoveryDriftPlayingS : PLAYER.recoveryDriftPausedS
        shouldSeek = Math.abs(diff) > driftLimit
      }
    }

    if (shouldSeek) {
      lastSeekAt = now
      appliedAnchorKey = target.anchorKey
      const seekTo = target.position + (target.isPlaying ? PLAYER.seekLeadS : 0)
      instance.currentTime(Math.max(0, seekTo))
    }

    // Play/pause follow the anchor on every tick, but never hammer the
    // player: not while a seek is being processed, rate-limited, and
    // never play() into a known embed-blocked error. (paused() is false
    // during BUFFERING in videojs-youtube, so no play spam while loading.)
    const embedBlocked = isEmbedBlockedError(state.embedError)
    // A tech stuck reporting "seeking" (e.g. a stalled livestream cue) must
    // not block play/pause forever: ignore it once it's clearly stale.
    const seekingStale = now - lastSeekAt > PLAYER.seekingStaleMs
    if ((!playerSeeking || seekingStale) && !embedBlocked) {
      if (target.isPlaying && instance.paused() && now - lastPlayAt >= PLAYER.playPauseMinIntervalMs) {
        lastPlayAt = now
        if (!tryTechPlay()) void instance.play()
      } else if (
        !target.isPlaying &&
        !instance.paused() &&
        now - lastPauseAt >= PLAYER.playPauseMinIntervalMs
      ) {
        lastPauseAt = now
        instance.pause()
      }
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

/** Minimal shape of the videojs-youtube tech instance we reach into. The
 *  player-level src()/play() handoff (middleware timeout, then play queued
 *  behind a one-time loadstart that a cue may never fire) can lose the play
 *  call on a source change, leaving the iframe on the old ended video;
 *  driving the tech directly avoids that layer. */
interface YoutubeTechLike {
  isReady_?: boolean
  isSeeking?: boolean
  activeVideoId?: string
  url?: { videoId?: string; listId?: string }
  source?: { src: string }
  errorNumber?: number
  ytPlayer?: {
    loadVideoById: (opts: { videoId: string }) => void
    getVideoData?: () => { video_id?: string }
  }
  play?: () => void
}

function getTech(): YoutubeTechLike | null {
  if (!instance || typeof instance.tech !== 'function') return null
  try {
    return instance.tech(true) as unknown as YoutubeTechLike
  } catch {
    return null
  }
}

function tryTechPlay(): boolean {
  const tech = getTech()
  if (!tech || typeof tech.play !== 'function') return false
  try {
    if (tech.isSeeking && Date.now() - lastSeekAt > PLAYER.seekingStaleMs) tech.isSeeking = false
    tech.play()
    return true
  } catch {
    return false
  }
}

/** Load+play a new video directly on the youtube tech (loadVideoById
 *  autoplays, unlike the cue path instance.src() takes). Returns false when
 *  the tech isn't ready or this song's anchor isn't playing — callers fall
 *  back to instance.src() (cue/standby). */
function tryDirectLoad(videoId: string, songId: string | null): boolean {
  const target = latestTarget
  if (!target?.isPlaying || target.songId !== songId) return false
  if (!usePlayerStore.getState().unlocked) return false
  const tech = getTech()
  if (!tech?.ytPlayer || tech.isReady_ !== true) return false
  try {
    delete tech.errorNumber
    tech.source = { src: `https://www.youtube.com/watch?v=${videoId}` }
    tech.url = { videoId }
    tech.ytPlayer.loadVideoById({ videoId })
    tech.activeVideoId = videoId
    tech.isSeeking = false
    return true
  } catch {
    return false
  }
}

/** Seek locally and broadcast the shared seek. Local pause avoids fighting
 *  the server's seek barrier while other members converge. */
function applySeek(time: number): void {
  lastSeekAt = Date.now()
  if (instance) {
    const actual = instance.currentTime() ?? 0
    if (Math.abs(actual - time) > 0.5) {
      try {
        instance.currentTime(Math.max(0, time))
      } catch {
        // ignore
      }
    }
    lastPauseAt = Date.now()
    try {
      instance.pause()
    } catch {
      // ignore
    }
  }
  useRoomStore.getState().send({ type: 'playback', action: 'seek', position: time })
}

/** Report the current track ended (once per song+anchor), letting the
 *  server auto-advance, rewind-pause, or loop per the room settings. */
function sendTrackEnded(): void {
  if (!currentSongId) return
  const key = `${currentSongId}|${latestTarget?.anchorKey ?? ''}`
  if (endedReportedKey === key) return
  endedReportedKey = key
  useRoomStore.getState().send({ type: 'track:ended', songId: currentSongId })
}

/** Tell the server this tab is off-anchor (drift or play-state mismatch) so
 *  it can unicast a forced correction. Silent while healthy; `force` bypasses
 *  the client rate limit for event-driven reports. `bypassDriftGate` (manual
 *  force-sync only) also sends when local drift looks small — a wrong local
 *  clock offset can hide real drift from this tab while the server sees it
 *  gross; the server still applies its own gross/rate checks before correcting. */
function sendSyncReport(force: boolean, bypassDriftGate = false): void {
  if (!instance) return
  const now = Date.now()
  if (!force && now - lastReportAt < PLAYER.reportMinIntervalMs) return
  if (useRoomStore.getState().status !== 'connected') return
  const target = latestTarget
  if (!target?.songId || target.songId !== currentSongId) return
  if (target.videoId && loadedVideoId && target.videoId !== loadedVideoId) return
  let position: number
  let paused: boolean
  try {
    position = instance.currentTime() ?? 0
    paused = instance.paused()
  } catch {
    return
  }
  const drift = Math.abs(target.position - position)
  const pausedMismatch = target.isPlaying === paused
  if (!bypassDriftGate && drift <= PLAYER.reportDriftThresholdS && !pausedMismatch) return
  lastReportAt = now
  useRoomStore.getState().send({
    type: 'sync:report',
    songId: target.songId,
    videoId: target.videoId,
    position,
    paused,
  })
}

/** Pull the local player back onto the server anchor after an unexpected
 *  local play/pause/seek: seek to the expected position if drifted, resume
 *  playing if the anchor is playing, and report immediately so the server
 *  can unicast a forced correction as backstop. The anchor always wins over
 *  local/native player interactions. */
function resyncToAnchor(): void {
  const target = latestTarget
  if (!instance || !target || target.songId !== currentSongId) return
  try {
    const actual = instance.currentTime() ?? 0
    if (Math.abs(actual - target.position) > PLAYER.reportDriftThresholdS) {
      lastSeekAt = Date.now()
      instance.currentTime(
        Math.max(0, target.position + (target.isPlaying ? PLAYER.seekLeadS : 0)),
      )
    }
    const state = usePlayerStore.getState()
    if (
      target.isPlaying &&
      state.unlocked &&
      !isEmbedBlockedError(state.embedError)
    ) {
      lastPlayAt = Date.now()
      if (!tryTechPlay()) void instance.play()
    }
  } catch {
    // ignore — the updateTime reconciler and server correction remain
  }
  sendSyncReport(true)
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

    player.on('playing', () => {
      // A transient load error must not stick once playback is running.
      set({ embedError: null })
      suppressNextSeek = false
    })

    player.on('loadstart', () => {
      // The tech has begun loading the new source; position reads are fresh.
      suppressNextSeek = false
    })

    player.on('ended', () => {
      sendTrackEnded()
    })

    // Unexpected local play/pause/seek (native surface toggles, media keys,
    // error pauses, ...) — anything not caused by the room anchor through
    // us — resyncs to the anchor immediately instead of waiting for a tick.
    // Our own actions are tagged via lastPlayAt/lastPauseAt/lastSeekAt.
    player.on('pause', () => {
      const target = latestTarget
      if (!target?.isPlaying || target.songId !== currentSongId) return
      if (get().isScrubbing) return
      if (Date.now() - lastPauseAt < PLAYER.unexpectedActionWindowMs) return
      if (isEmbedBlockedError(get().embedError)) return
      try {
        if (instance?.ended()) return
        const dur = instance?.duration() ?? 0
        const pos = instance?.currentTime() ?? 0
        // At the very end the ended flow owns what happens next.
        if (Number.isFinite(dur) && dur > 0 && pos >= dur - PLAYER.trackEndEpsilonS) return
      } catch {
        return
      }
      resyncToAnchor()
    })

    player.on('play', () => {
      const target = latestTarget
      if (!target || target.isPlaying || target.songId !== currentSongId) return
      if (get().isScrubbing) return
      if (Date.now() - lastPlayAt < PLAYER.unexpectedActionWindowMs) return
      lastPauseAt = Date.now()
      try {
        instance?.pause()
      } catch {
        // ignore
      }
      sendSyncReport(true)
    })

    player.on('seeked', () => {
      const target = latestTarget
      if (!target?.songId || target.songId !== currentSongId) return
      if (get().isScrubbing) return
      if (Date.now() - lastSeekAt < PLAYER.unexpectedActionWindowMs) return
      if (isEmbedBlockedError(get().embedError)) return
      try {
        const actual = instance?.currentTime() ?? 0
        if (Math.abs(actual - target.position) <= PLAYER.reportDriftThresholdS) return
      } catch {
        return
      }
      resyncToAnchor()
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
    // Every sync carries the current item's videoId. If it isn't the video
    // currently loaded, (re)load it first — never apply seeks/plays to the
    // wrong video. This also covers song changes racing ahead of the
    // player's prop effect.
    if (target.videoId && target.videoId !== loadedVideoId) {
      loadVideo(target.videoId, target.songId)
      return
    }
    if (target.songId !== currentSongId) return
    applyTarget()
  },

  updateTime: () => {
    if (!instance || get().isScrubbing) return
    try {
      const actual = instance.currentTime() ?? 0
      const duration = instance.duration() ?? 0
      set({ currentTime: actual, duration })
      const target = latestTarget
      const now = Date.now()
      const embedBlocked = isEmbedBlockedError(get().embedError)

      // Wrong-source check: the iframe may still hold a previous video even
      // though our bookkeeping (loadedVideoId) says otherwise. Compare
      // against the tech's ground truth, with a grace window after a load
      // for the cue/load to land, and reload at most once per anchor.
      if (
        target?.songId &&
        target.songId === currentSongId &&
        target.videoId &&
        !embedBlocked &&
        wrongSourceReloadKey !== target.anchorKey &&
        now - lastSourceChangeAt > PLAYER.wrongSourceGraceMs
      ) {
        const tech = getTech()
        let techVideoId: string | undefined
        try {
          techVideoId = tech?.ytPlayer?.getVideoData?.()?.video_id ?? tech?.activeVideoId
        } catch {
          techVideoId = tech?.activeVideoId
        }
        if (techVideoId && techVideoId !== target.videoId) {
          wrongSourceReloadKey = target.anchorKey
          lastSourceChangeAt = now
          suppressNextSeek = true
          let loaded = false
          if (target.isPlaying) loaded = tryDirectLoad(target.videoId, target.songId)
          if (!loaded) {
            try {
              instance.src({
                src: `https://www.youtube.com/watch?v=${target.videoId}`,
                type: 'video/youtube',
              })
            } catch {
              // ignore — the server correction remains as backstop
            }
          }
          return
        }
      }

      if (target?.isPlaying && target.songId === currentSongId) {
        // Near-end fallback for a missed 'ended' event (see
        // PLAYER.trackEndEpsilonS). The room anchor is authoritative: fire when
        // the expected position reaches the end even if this tab's player
        // state/duration reporting is quirky — local paused/ended state is
        // deliberately not gated on. Never while scrubbing (early return).
        if (
          Number.isFinite(duration) &&
          duration > PLAYER.trackEndEpsilonS * 2 &&
          (target.position >= duration - PLAYER.trackEndEpsilonS ||
            actual >= duration - PLAYER.trackEndEpsilonS ||
            instance.ended())
        ) {
          sendTrackEnded()
        } else if (
          // Play watchdog: anchor says playing but this tab is paused (e.g.
          // the next track was cued but its play call raced the source
          // change). Re-issue play, rate-limited like applyTarget. Skipped
          // while a seek is being processed (unless stale), embed-blocked,
          // or before the unlock gesture.
          get().unlocked &&
          !embedBlocked &&
          instance.paused() &&
          !instance.ended() &&
          (!instance.seeking() || now - lastSeekAt > PLAYER.seekingStaleMs) &&
          now - lastPlayAt >= PLAYER.playPauseMinIntervalMs
        ) {
          lastPlayAt = now
          if (!tryTechPlay()) void instance.play()
        }
      } else if (target && !target.isPlaying && target.songId === currentSongId) {
        // Obey a paused anchor immediately — the mirror of the play watchdog
        // above. Pausing to follow the anchor is always safe, so this
        // bypasses the pause rate-limit (unexpected local plays, or our own
        // play racing a newer pause anchor, converge within one tick).
        if (!embedBlocked && !instance.paused()) {
          lastPauseAt = now
          try {
            instance.pause()
          } catch {
            // ignore
          }
        }
        // Paused-anchor drift recovery: if a seek to the paused target was
        // missed or later knocked off, seek back (paused seeks are safe;
        // rate-limited here to avoid fighting the tech's seek handling).
        if (
          get().unlocked &&
          !embedBlocked &&
          Number.isFinite(duration) &&
          duration > 0 &&
          Math.abs(actual - target.position) > PLAYER.seekArrivalToleranceS &&
          (!instance.seeking() || now - lastSeekAt > PLAYER.seekingStaleMs) &&
          now - lastRecoverySeekAt >= PLAYER.pausedRecoveryCooldownMs
        ) {
          lastRecoverySeekAt = now
          lastSeekAt = now
          try {
            instance.currentTime(Math.max(0, target.position))
          } catch {
            // ignore
          }
        }
        // Seek barrier ack: once converged on a paused anchor's position,
        // report arrival (once per anchor; the server only counts acks that
        // match its pending seek). Embed-blocked tabs can never seek/play,
        // so they ack immediately instead of stalling the barrier.
        if (seekAckedKey !== target.anchorKey) {
          if (
            !get().unlocked &&
            Number.isFinite(duration) &&
            duration > 0 &&
            Math.abs(actual - target.position) > PLAYER.seekArrivalToleranceS &&
            seekFallbackKey !== target.anchorKey
          ) {
            // Locked tabs don't seek via applyTarget; issue the paused seek
            // here so this tab can still converge and ack.
            seekFallbackKey = target.anchorKey
            try {
              instance.currentTime(Math.max(0, target.position))
            } catch {
              // ignore — the server barrier timeout resumes regardless
            }
          }
          const arrived =
            embedBlocked ||
            (Number.isFinite(duration) &&
              Math.abs(actual - target.position) <= PLAYER.seekArrivalToleranceS &&
              (!instance.seeking() || now - lastSeekAt > PLAYER.seekingStaleMs))
          if (arrived) {
            seekAckedKey = target.anchorKey
            useRoomStore.getState().send({
              type: 'seek:arrived',
              anchorServerTime: target.anchorServerTime,
            })
          }
        }
      }
    } catch {
      // ignore
    }
  },

  report: () => {
    sendSyncReport(false)
  },

  forceSync: () => {
    const state = get()
    if (!instance || state.isScrubbing || !state.unlocked) return false
    if (isEmbedBlockedError(state.embedError)) return false
    const roomState = useRoomStore.getState()
    if (roomState.status !== 'connected') return false
    const playback = roomState.room?.playback
    if (!playback?.songId || playback.songId !== currentSongId) return false
    const target = latestTarget
    if (!target?.songId || target.songId !== currentSongId) return false
    if (target.videoId && loadedVideoId && target.videoId !== loadedVideoId) return false
    const now = Date.now()
    if (now - lastManualForceAt < PLAYER.manualForceCooldownMs) return false
    lastManualForceAt = now
    // Bump the manual nonce (SyncController turns it into a manual sync with a
    // fresh expected position) and refresh the clock ping in the same call.
    roomState.requestForceSync()
    // Backstop: report the pre-seek position so the server can unicast a
    // forced sync:correct if this tab is still grossly off (e.g. the local
    // snapped using a stale clock offset). This is a unicast to this tab
    // only — the room's playback is never touched.
    sendSyncReport(true, true)
    return true
  },

  setEmbedError: (code) => set({ embedError: code }),

  beginScrub: () => set({ isScrubbing: true, scrubTime: get().currentTime }),

  updateScrub: (time) => set({ scrubTime: time }),

  commitScrub: (time) => {
    const wasScrubbing = get().isScrubbing
    set({ isScrubbing: false, scrubTime: time, currentTime: time })
    // Only broadcast a seek that originated from a real user interaction,
    // and only now that the drag has ended — never mid-scrub. The local
    // player follows immediately (skipped if the Video.js seek bar already
    // seeked to the same spot) so the originator never diverges from the
    // anchor it just broadcast. It also pauses locally right away: the
    // server turns a playing seek into a barrier — the room stays paused at
    // the target until every client reports convergence, then resumes.
    if (wasScrubbing) applySeek(time)
  },

  cancelScrub: () => set({ isScrubbing: false, scrubTime: get().currentTime }),

  seekTo: (time) => {
    const target = Math.max(0, time)
    set({ isScrubbing: false, scrubTime: target, currentTime: target })
    applySeek(target)
  },

  toggleAudioOnly: () => {
    const next = !get().audioOnly
    localStorage.setItem(AUDIO_ONLY_KEY, String(next))
    set({ audioOnly: next })
  },
}))

/**
 * Single owner of "which video is loaded". Called by the player component
 * when its videoId/songId props change, and by sync() whenever a sync's
 * videoId doesn't match what's loaded. Records the ids and, when they
 * changed, points the player at the new video and resets sync state so
 * the new item's anchor is applied exactly once.
 */
export function loadVideo(videoId: string | null, songId: string | null): void {
  const changed = videoId !== loadedVideoId || songId !== currentSongId
  loadedVideoId = videoId
  currentSongId = songId
  if (!changed && instance) return
  if (changed) {
    appliedAnchorKey = null
    endedReportedKey = null
    seekAckedKey = null
    seekFallbackKey = null
    lastSeekAt = 0
    lastPlayAt = 0
    lastPauseAt = 0
    usePlayerStore.setState({ embedError: null, currentTime: 0, duration: 0, drift: 0 })
  }
  if (instance && videoId) {
    suppressNextSeek = true
    lastSourceChangeAt = Date.now()
    // Playing anchor for this song: load+play directly on the tech instead
    // of the cue path (see tryDirectLoad). Paused anchors keep cue/standby.
    if (!tryDirectLoad(videoId, songId)) {
      try {
        instance.src({
          src: `https://www.youtube.com/watch?v=${videoId}`,
          type: 'video/youtube',
        })
      } catch {
        // ignore — sync will retry on the next tick if still mismatched
      }
    }
  }
  applyTarget()
}
