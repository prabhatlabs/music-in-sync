import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { usePlayerStore } from '@/stores/playerStore'
import {
  expectedPosition,
  type LyricLine,
  type PlaybackState,
} from '@music-in-sync/shared'
import { useEffect, useRef, useState } from 'react'

interface SyncedLyricsProps {
  lines: LyricLine[]
  playback: PlaybackState
  clockOffset: number
  onSeek: (positionSeconds: number) => void
}

const MIN_LINE_DURATION_MS = 400
const LAST_LINE_FALLBACK_MS = 4000
const SCROLL_LERP = 0.16

function isScrollKey(key: string): boolean {
  return ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(key)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function findActiveIndex(lines: LyricLine[], positionMs: number): number {
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index]
    if (line && line.timeMs <= positionMs) return index
  }
  return -1
}

function lineDurationMs(
  lines: LyricLine[],
  index: number,
  trackDurationMs: number,
): number {
  const line = lines[index]
  if (!line) return LAST_LINE_FALLBACK_MS
  const next = lines[index + 1]
  if (next) {
    return Math.max(MIN_LINE_DURATION_MS, next.timeMs - line.timeMs)
  }
  const remaining =
    trackDurationMs > line.timeMs
      ? trackDurationMs - line.timeMs
      : LAST_LINE_FALLBACK_MS
  return Math.max(MIN_LINE_DURATION_MS, remaining)
}

function lineProgress(
  positionMs: number,
  startMs: number,
  durationMs: number,
  index: number,
  activeIndex: number,
): number {
  if (index < activeIndex) return 1
  if (index > activeIndex || activeIndex < 0) return 0
  return clamp((positionMs - startMs) / durationMs, 0, 1)
}

function lineMotion(
  index: number,
  activeIndex: number,
  reduceMotion: boolean,
): { opacity: number; transform: string } {
  if (reduceMotion) {
    return {
      opacity: index === activeIndex ? 1 : 0.55,
      transform: 'none',
    }
  }
  if (activeIndex < 0) {
    return { opacity: 0.42, transform: 'scale(0.96)' }
  }
  const distance = Math.abs(index - activeIndex)
  if (distance === 0) {
    return { opacity: 1, transform: 'scale(1.08)' }
  }
  return {
    opacity: Math.max(0.2, 0.7 - distance * 0.1),
    transform: `scale(${Math.max(0.9, 1.02 - distance * 0.025)})`,
  }
}

function centeredScrollTop(
  container: HTMLDivElement,
  line: HTMLButtonElement | null,
  activeIndex: number,
): number {
  if (activeIndex < 0 || !line) return 0
  const containerRect = container.getBoundingClientRect()
  const lineRect = line.getBoundingClientRect()
  const target =
    container.scrollTop +
    (lineRect.top - containerRect.top) -
    container.clientHeight / 2 +
    lineRect.height / 2
  return Math.max(
    0,
    Math.min(target, container.scrollHeight - container.clientHeight),
  )
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return reduced
}

export function SyncedLyrics({
  lines,
  playback,
  clockOffset,
  onSeek,
}: SyncedLyricsProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([])
  const programmaticScrollUntilRef = useRef(0)
  const latestRef = useRef({
    playback,
    clockOffset,
    autoScrollPaused: false,
    reduceMotion: false,
    lines,
  })
  const [autoScrollPaused, setAutoScrollPaused] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const reduceMotion = usePrefersReducedMotion()
  const trackDurationSec = usePlayerStore((s) => s.duration)
  const trackDurationMs =
    Number.isFinite(trackDurationSec) && trackDurationSec > 0
      ? trackDurationSec * 1000
      : 0

  useEffect(() => {
    latestRef.current = {
      playback,
      clockOffset,
      autoScrollPaused,
      reduceMotion,
      lines,
    }
  }, [playback, clockOffset, autoScrollPaused, reduceMotion, lines])

  useEffect(() => {
    let frame = 0

    const loop = () => {
      const timestamp = Date.now()
      const latest = latestRef.current
      if (latest.playback.isPlaying) {
        setNow(timestamp)
      }

      const container = containerRef.current
      if (container && !latest.autoScrollPaused) {
        const positionMs =
          expectedPosition(
            latest.playback,
            timestamp + latest.clockOffset,
          ) * 1000
        const activeIndex = findActiveIndex(latest.lines, positionMs)
        const target = centeredScrollTop(
          container,
          lineRefs.current[activeIndex] ?? null,
          activeIndex,
        )
        const current = container.scrollTop
        const delta = target - current
        if (Math.abs(delta) > 0.4) {
          programmaticScrollUntilRef.current = performance.now() + 200
          container.scrollTop = latest.reduceMotion
            ? target
            : current + delta * SCROLL_LERP
        }
      }

      frame = requestAnimationFrame(loop)
    }

    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])

  const positionMs = expectedPosition(playback, now + clockOffset) * 1000
  const activeIndex = findActiveIndex(lines, positionMs)

  function pauseAutoScroll() {
    setAutoScrollPaused(true)
  }

  function handleScroll() {
    if (performance.now() < programmaticScrollUntilRef.current) return
    pauseAutoScroll()
  }

  function jumpToCurrent() {
    setAutoScrollPaused(false)
  }

  function seekToLine(timeMs: number) {
    setAutoScrollPaused(false)
    onSeek(timeMs / 1000)
  }

  return (
    <div className="relative h-full w-full">
      {autoScrollPaused && (
        <Button
          className="absolute top-2 right-2 z-10"
          size="xs"
          variant="secondary"
          onClick={jumpToCurrent}
        >
          Jump to current
        </Button>
      )}
      <div
        ref={containerRef}
        role="region"
        aria-label="Synced lyrics"
        tabIndex={0}
        onScroll={handleScroll}
        onWheel={pauseAutoScroll}
        onTouchMove={pauseAutoScroll}
        onPointerDown={(event) => {
          if ((event.target as Element).closest('[data-lyric-line]')) return
          pauseAutoScroll()
        }}
        onKeyDown={(event) => {
          if (isScrollKey(event.key)) pauseAutoScroll()
        }}
        className="lyrics-mask-y lyrics-scroll flex h-full w-full flex-col items-center overflow-y-auto px-4 py-28 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {lines.map((line, index) => {
          const active = index === activeIndex
          const durationMs = lineDurationMs(lines, index, trackDurationMs)
          const progress = lineProgress(
            positionMs,
            line.timeMs,
            durationMs,
            index,
            activeIndex,
          )
          const motion = lineMotion(index, activeIndex, reduceMotion)
          const filled = reduceMotion
            ? activeIndex >= 0 && index <= activeIndex
            : false
          const clipRight = reduceMotion
            ? filled
              ? 0
              : 100
            : (1 - progress) * 100

          return (
            <button
              key={`${line.timeMs}-${index}`}
              ref={(node) => {
                lineRefs.current[index] = node
              }}
              type="button"
              data-lyric-line=""
              aria-current={active ? 'true' : undefined}
              onClick={() => seekToLine(line.timeMs)}
              className={cn(
                'lyric-line relative block w-fit max-w-full rounded-md px-3 py-1.5 text-center text-base leading-7 outline-none hover:bg-background/50 focus-visible:ring-2 focus-visible:ring-ring/50',
                active ? 'font-semibold text-xl' : '',
              )}
              style={{
                opacity: motion.opacity,
                transform: motion.transform,
                transition: reduceMotion
                  ? undefined
                  : 'opacity 280ms ease, transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <span className="relative inline-block max-w-full whitespace-pre-wrap">
                <span
                  className={active ? 'text-foreground/55' : 'text-muted-foreground'}
                >
                  {line.text}
                </span>
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 text-foreground"
                  style={{
                    clipPath: `inset(0 ${clipRight}% 0 0)`,
                  }}
                >
                  {line.text}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
