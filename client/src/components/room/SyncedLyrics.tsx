import {
  expectedPosition,
  type LyricLine,
  type PlaybackState,
} from '@music-in-sync/shared'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface SyncedLyricsProps {
  lines: LyricLine[]
  playback: PlaybackState
  clockOffset: number
  onSeek: (positionSeconds: number) => void
}

function isScrollKey(key: string): boolean {
  return ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(key)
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
  const [autoScrollPaused, setAutoScrollPaused] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const timer = setInterval(tick, 200)
    return () => clearInterval(timer)
  }, [
    playback.songId,
    playback.anchorServerTime,
    playback.position,
    playback.isPlaying,
    clockOffset,
  ])

  const positionMs = expectedPosition(playback, now + clockOffset) * 1000
  let activeIndex = -1
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index]
    if (line && line.timeMs <= positionMs) {
      activeIndex = index
      break
    }
  }

  useEffect(() => {
    if (autoScrollPaused) return
    const container = containerRef.current
    if (!container) return

    if (activeIndex < 0) {
      if (container.scrollTop !== 0) {
        programmaticScrollUntilRef.current = performance.now() + 150
        container.scrollTop = 0
      }
      return
    }

    const line = lineRefs.current[activeIndex]
    if (!line) return
    const containerRect = container.getBoundingClientRect()
    const lineRect = line.getBoundingClientRect()
    const target =
      container.scrollTop +
      (lineRect.top - containerRect.top) -
      container.clientHeight / 2 +
      lineRect.height / 2
    const clamped = Math.max(
      0,
      Math.min(target, container.scrollHeight - container.clientHeight),
    )
    if (Math.abs(container.scrollTop - clamped) > 1) {
      programmaticScrollUntilRef.current = performance.now() + 150
      container.scrollTop = clamped
    }
  }, [activeIndex, autoScrollPaused, lines])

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
    <div className="space-y-2">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Click a line to seek everyone</p>
        {autoScrollPaused && (
          <Button size="xs" variant="secondary" onClick={jumpToCurrent}>
            Jump to current
          </Button>
        )}
      </div>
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
        className="h-80 overflow-y-auto rounded-lg bg-muted/30 px-2 py-28 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {lines.map((line, index) => {
          const active = index === activeIndex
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
                'block w-full rounded-md px-3 py-1.5 text-left text-sm leading-6 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                active
                  ? 'bg-primary/10 font-semibold text-primary'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {line.text}
            </button>
          )
        })}
      </div>
    </div>
  )
}
