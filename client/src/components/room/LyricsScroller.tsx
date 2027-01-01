import { Button } from '@/components/ui/button'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { cn } from '@/lib/utils'
import { usePlayerStore } from '@/stores/playerStore'
import { expectedPosition, type PlaybackState } from '@music-in-sync/shared'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { lineMotion } from './lyricsMotion'
import {
  lyricsAlignClass,
  lyricsLineClassName,
  lyricsStyles,
  type LyricsAlign,
  type LyricsScrollerLine,
} from './lyricsStyles'

interface LyricsScrollerProps {
  lines: LyricsScrollerLine[]
  align?: LyricsAlign
  playback?: PlaybackState
  clockOffset?: number
  onSeek?: (positionSeconds: number) => void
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

function findActiveIndex(lines: LyricsScrollerLine[], positionMs: number): number {
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index]
    if (line?.timeMs != null && line.timeMs <= positionMs) return index
  }
  return -1
}

function lineDurationMs(
  lines: LyricsScrollerLine[],
  index: number,
  trackDurationMs: number,
): number {
  const line = lines[index]
  if (!line || line.timeMs == null) return LAST_LINE_FALLBACK_MS
  const next = lines[index + 1]
  if (next?.timeMs != null) {
    return Math.max(MIN_LINE_DURATION_MS, next.timeMs - line.timeMs)
  }
  const remaining =
    trackDurationMs > line.timeMs ? trackDurationMs - line.timeMs : LAST_LINE_FALLBACK_MS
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

function centeredScrollTop(
  container: HTMLDivElement,
  line: HTMLElement | null,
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
  return Math.max(0, Math.min(target, container.scrollHeight - container.clientHeight))
}

function closestCenterIndex(
  container: HTMLDivElement,
  lines: LyricsScrollerLine[],
  nodes: Array<HTMLElement | null>,
): number {
  const mid = container.getBoundingClientRect().top + container.clientHeight / 2
  let best = -1
  let bestDist = Infinity
  for (let index = 0; index < lines.length; index++) {
    if (!lines[index]?.text.trim()) continue
    const node = nodes[index]
    if (!node) continue
    const rect = node.getBoundingClientRect()
    const dist = Math.abs(rect.top + rect.height / 2 - mid)
    if (dist < bestDist) {
      bestDist = dist
      best = index
    }
  }
  return best
}

export function LyricsScroller({
  lines,
  align = 'center',
  playback,
  clockOffset = 0,
  onSeek,
}: LyricsScrollerProps) {
  const synced = playback != null
  const containerRef = useRef<HTMLDivElement>(null)
  const lineRefs = useRef<Array<HTMLElement | null>>([])
  const programmaticScrollUntilRef = useRef(0)
  const latestRef = useRef({
    playback,
    clockOffset,
    autoScrollPaused: false,
    reduceMotion: false,
    lines,
    synced,
  })
  const [autoScrollPaused, setAutoScrollPaused] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [plainActiveIndex, setPlainActiveIndex] = useState(() =>
    lines.findIndex((line) => line.text.trim().length > 0),
  )
  const reduceMotion = usePrefersReducedMotion()
  const trackDurationSec = usePlayerStore((s) => s.duration)
  const trackDurationMs =
    Number.isFinite(trackDurationSec) && trackDurationSec > 0 ? trackDurationSec * 1000 : 0

  useEffect(() => {
    latestRef.current = {
      playback,
      clockOffset,
      autoScrollPaused,
      reduceMotion,
      lines,
      synced,
    }
  }, [playback, clockOffset, autoScrollPaused, reduceMotion, lines, synced])

  useEffect(() => {
    if (!synced) return
    let frame = 0

    const loop = () => {
      const timestamp = Date.now()
      const latest = latestRef.current
      if (latest.playback?.isPlaying) {
        setNow(timestamp)
      }

      const container = containerRef.current
      if (container && latest.playback && !latest.autoScrollPaused) {
        const positionMs =
          expectedPosition(latest.playback, timestamp + latest.clockOffset) * 1000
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
          container.scrollTop = latest.reduceMotion ? target : current + delta * SCROLL_LERP
        }
      }

      frame = requestAnimationFrame(loop)
    }

    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [synced])

  function updatePlainActive() {
    const container = containerRef.current
    if (!container) return
    const next = closestCenterIndex(container, lines, lineRefs.current)
    if (next >= 0) setPlainActiveIndex(next)
  }

  useLayoutEffect(() => {
    if (synced) return
    const container = containerRef.current
    if (!container) return
    container.scrollTop = 0
    const next = closestCenterIndex(container, lines, lineRefs.current)
    if (next >= 0) setPlainActiveIndex(next)

    const observer = new ResizeObserver(() => {
      const current = closestCenterIndex(container, lines, lineRefs.current)
      if (current >= 0) setPlainActiveIndex(current)
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [lines, synced])

  const positionMs = playback ? expectedPosition(playback, now + clockOffset) * 1000 : 0
  const activeIndex = synced ? findActiveIndex(lines, positionMs) : plainActiveIndex

  function pauseAutoScroll() {
    if (synced) setAutoScrollPaused(true)
  }

  function handleScroll() {
    if (!synced) {
      updatePlainActive()
      return
    }
    if (performance.now() < programmaticScrollUntilRef.current) return
    pauseAutoScroll()
  }

  function jumpToCurrent() {
    setAutoScrollPaused(false)
  }

  function seekToLine(timeMs: number) {
    setAutoScrollPaused(false)
    onSeek?.(timeMs / 1000)
  }

  return (
    <div className="lyrics-scroll-frame relative h-full w-full">
      {synced && autoScrollPaused && (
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
        aria-label={synced ? 'Synced lyrics' : 'Lyrics'}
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
        className={cn(lyricsStyles.scroller, lyricsAlignClass(align))}
      >
        {lines.map((line, index) => {
          const empty = !line.text.trim()
          const active = index === activeIndex
          const motion = empty
            ? { opacity: 0, transform: 'none' }
            : lineMotion(index, activeIndex, reduceMotion)
          const durationMs = lineDurationMs(lines, index, trackDurationMs)
          const progress =
            synced && line.timeMs != null
              ? lineProgress(positionMs, line.timeMs, durationMs, index, activeIndex)
              : 0
          const filled = reduceMotion ? activeIndex >= 0 && index <= activeIndex : false
          const clipRight = reduceMotion ? (filled ? 0 : 100) : (1 - progress) * 100
          const interactive = synced && line.timeMs != null
          const className = lyricsLineClassName({
            align,
            active,
            empty,
            interactive,
          })
          const style = {
            opacity: motion.opacity,
            transform: motion.transform,
            transition: reduceMotion ? undefined : lyricsStyles.transition,
          }

          if (interactive) {
            return (
              <button
                key={`${line.timeMs}-${index}`}
                ref={(node) => {
                  lineRefs.current[index] = node
                }}
                type="button"
                data-lyric-line=""
                aria-current={active ? 'true' : undefined}
                onClick={() => seekToLine(line.timeMs!)}
                className={className}
                style={style}
              >
                <span className="relative inline-block max-w-full whitespace-pre-wrap">
                  <span className="text-foreground/60">{line.text}</span>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 text-foreground"
                    style={{ clipPath: `inset(0 ${clipRight}% 0 0)` }}
                  >
                    {line.text}
                  </span>
                </span>
              </button>
            )
          }

          return (
            <p
              key={`${index}-${line.text}`}
              ref={(node) => {
                lineRefs.current[index] = node
              }}
              aria-current={active ? 'true' : undefined}
              className={cn(className, active ? 'text-foreground' : 'text-muted-foreground')}
              style={style}
            >
              {empty ? '\u00a0' : line.text}
            </p>
          )
        })}
      </div>
    </div>
  )
}
