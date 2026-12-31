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

// A YouTube seekTo() re-buffers for seconds; while that happens the actual
// position freezes but the expected position keeps advancing. Seeking again
// during that window just restarts buffering, so after any seek we wait out
// a settle window before considering another one. This is what previously
// caused the infinite correction loop: seek -> freeze -> drift grows ->
// seek again -> freeze forever.
const SEEK_SETTLE_MS = 8_000
// Same-anchor ticks (1s) never seek for small drift; only a gross miss gets
// one recovery seek, at most this often. Aligned with SEEK_SETTLE_MS: the
// settle window already prevents seek storms, so no extra delay beyond it.
const RECOVERY_COOLDOWN_MS = 8_000
const ANCHOR_THRESHOLD_PLAYING = 1.0
const ANCHOR_THRESHOLD_PAUSED = 0.35
const RECOVERY_DRIFT_PLAYING = 2.0
const RECOVERY_DRIFT_PAUSED = 2.0
const PLAYPAUSE_MIN_INTERVAL_MS = 2_000
// A YouTube seekTo() freezes the actual position while buffering (~1-2s),
// during which the expected position keeps advancing — landing exactly on
// the target would leave the tab permanently behind by the freeze length.
// Lead the seek target by a typical freeze so tabs land in sync instead.
const SEEK_LEAD_S = 0.75
// YouTube embed errors that block playback outright (others are transient).
const EMBED_BLOCKED_CODES = new Set([101, 150, 100, 2])
// Drift reporting: stay silent while healthy; report when off-anchor so
// the server can targetedly correct this tab. A tech that still reports
// "seeking" long after our last seek is treated as unstuck for play/pause.
const REPORT_MIN_INTERVAL_MS = 3_000
const REPORT_DRIFT_THRESHOLD_S = 1.0
const SEEKING_STALE_MS = 3_000
const FORCED_GROSS_PLAYING_S = 6.0
const FORCED_GROSS_PAUSED_S = 3.0
// The youtube tech drops its ENDED state change if a player error latched
// earlier in the track, so the 'ended' event can't be the only end-of-track
// signal: updateTime() also reports the track ended once the room anchor's
// expected position (or the local position) is within this many seconds of
// the duration (the server dedupes across clients).
const TRACK_END_EPSILON_S = 1.5
// How close the local position must be to a paused seek target before this
// client acks arrival for the seek barrier.
const SEEK_ARRIVAL_TOLERANCE_S = 0.75
// Player events within this window of our own play/pause/seek are expected
// (the anchor acting through us) rather than unexpected local changes.
const UNEXPECTED_ACTION_WINDOW_MS = 1_500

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
    const inSettle = now - lastSeekAt < SEEK_SETTLE_MS
    const playerSeeking = instance.seeking()

    // Seek exactly once per new anchor (user play/pause/seek/next/...).
    // Repeated ticks for the same anchor fall through to gross-drift
    // recovery only, so a buffering stall can never retrigger seeks.
    // A new anchor arriving during the settle window is deferred, not
    // dropped: appliedAnchorKey only advances once it is actually handled.
    // A forced sync (server unicast after this tab reported gross drift)
    // re-applies the anchor immediately; gross forced drift even bypasses
    // the settle window, since the server judged this tab badly off.
    const forced = target.force === true
    const forcedGross =
      forced &&
      Math.abs(diff) > (target.isPlaying ? FORCED_GROSS_PLAYING_S : FORCED_GROSS_PAUSED_S)
    let shouldSeek = false
    const loaded = instance.readyState() > 0
    // Paused-anchor seeks bypass the settle window: seeking while paused
    // does not cause the playing-seek correction loop the settle guards.
    const pausedSeek = !target.isPlaying && isNewAnchor
    if (!skipSeek && ((!inSettle || forcedGross || pausedSeek) && !playerSeeking && loaded)) {
      if (isNewAnchor || forced) {
        const threshold = target.isPlaying ? ANCHOR_THRESHOLD_PLAYING : ANCHOR_THRESHOLD_PAUSED
        shouldSeek = Math.abs(diff) > threshold
        if (!shouldSeek) appliedAnchorKey = target.anchorKey
      } else if (now - lastSeekAt >= RECOVERY_COOLDOWN_MS) {
        const driftLimit = target.isPlaying ? RECOVERY_DRIFT_PLAYING : RECOVERY_DRIFT_PAUSED
        shouldSeek = Math.abs(diff) > driftLimit
      }
    }

    if (shouldSeek) {
      lastSeekAt = now
      appliedAnchorKey = target.anchorKey
      const seekTo = target.position + (target.isPlaying ? SEEK_LEAD_S : 0)
      instance.currentTime(Math.max(0, seekTo))
    }

    // Play/pause follow the anchor on every tick, but never hammer the
    // player: not while a seek is being processed, rate-limited, and
    // never play() into a known embed-blocked error. (paused() is false
    // during BUFFERING in videojs-youtube, so no play spam while loading.)
    const embedBlocked = state.embedError !== null && EMBED_BLOCKED_CODES.has(state.embedError)
    // A tech stuck reporting "seeking" (e.g. a stalled livestream cue) must
    // not block play/pause forever: ignore it once it's clearly stale.
    const seekingStale = now - lastSeekAt > SEEKING_STALE_MS
    if ((!playerSeeking || seekingStale) && !embedBlocked) {
      if (target.isPlaying && instance.paused() && now - lastPlayAt >= PLAYPAUSE_MIN_INTERVAL_MS) {
        lastPlayAt = now
        if (!tryTechPlay()) void instance.play()
      } else if (
        !target.isPlaying &&
        !instance.paused() &&
        now - lastPauseAt >= PLAYPAUSE_MIN_INTERVAL_MS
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
    if (tech.isSeeking && Date.now() - lastSeekAt > SEEKING_STALE_MS) tech.isSeeking = false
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
 *  the client rate limit for event-driven reports. */
function sendSyncReport(force: boolean): void {
  if (!instance) return
  const now = Date.now()
  if (!force && now - lastReportAt < REPORT_MIN_INTERVAL_MS) return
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
  if (drift <= REPORT_DRIFT_THRESHOLD_S && !pausedMismatch) return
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
    if (Math.abs(actual - target.position) > REPORT_DRIFT_THRESHOLD_S) {
      lastSeekAt = Date.now()
      instance.currentTime(
        Math.max(0, target.position + (target.isPlaying ? SEEK_LEAD_S : 0)),
      )
    }
    const state = usePlayerStore.getState()
    if (
      target.isPlaying &&
      state.unlocked &&
      !EMBED_BLOCKED_CODES.has(state.embedError ?? -1)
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
      if (Date.now() - lastPauseAt < UNEXPECTED_ACTION_WINDOW_MS) return
      if (EMBED_BLOCKED_CODES.has(get().embedError ?? -1)) return
      try {
        if (instance?.ended()) return
        const dur = instance?.duration() ?? 0
        const pos = instance?.currentTime() ?? 0
        // At the very end the ended flow owns what happens next.
        if (Number.isFinite(dur) && dur > 0 && pos >= dur - TRACK_END_EPSILON_S) return
      } catch {
        return
      }
      resyncToAnchor()
    })

    player.on('play', () => {
      const target = latestTarget
      if (!target || target.isPlaying || target.songId !== currentSongId) return
      if (get().isScrubbing) return
      if (Date.now() - lastPlayAt < UNEXPECTED_ACTION_WINDOW_MS) return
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
      if (Date.now() - lastSeekAt < UNEXPECTED_ACTION_WINDOW_MS) return
      if (EMBED_BLOCKED_CODES.has(get().embedError ?? -1)) return
      try {
        const actual = instance?.currentTime() ?? 0
        if (Math.abs(actual - target.position) <= REPORT_DRIFT_THRESHOLD_S) return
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
      const embedBlocked = EMBED_BLOCKED_CODES.has(get().embedError ?? -1)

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
        now - lastSourceChangeAt > 2_500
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
        // TRACK_END_EPSILON_S). The room anchor is authoritative: fire when
        // the expected position reaches the end even if this tab's player
        // state/duration reporting is quirky — local paused/ended state is
        // deliberately not gated on. Never while scrubbing (early return).
        if (
          Number.isFinite(duration) &&
          duration > TRACK_END_EPSILON_S * 2 &&
          (target.position >= duration - TRACK_END_EPSILON_S ||
            actual >= duration - TRACK_END_EPSILON_S ||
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
          (!instance.seeking() || now - lastSeekAt > SEEKING_STALE_MS) &&
          now - lastPlayAt >= PLAYPAUSE_MIN_INTERVAL_MS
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
          Math.abs(actual - target.position) > SEEK_ARRIVAL_TOLERANCE_S &&
          (!instance.seeking() || now - lastSeekAt > SEEKING_STALE_MS) &&
          now - lastRecoverySeekAt >= 3_000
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
            Math.abs(actual - target.position) > SEEK_ARRIVAL_TOLERANCE_S &&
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
              Math.abs(actual - target.position) <= SEEK_ARRIVAL_TOLERANCE_S &&
              (!instance.seeking() || now - lastSeekAt > SEEKING_STALE_MS))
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
