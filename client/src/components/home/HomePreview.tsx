import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import { AudioVisualizer } from '@/components/player/AudioVisualizer'
import { LyricsScroller } from '@/components/room/LyricsScroller'
import { toSyncedScrollerLines } from '@/components/room/lyricsStyles'
import { AmbienceGlow } from '@/components/room/player/AmbienceGlow'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Slider } from '@/components/ui/slider'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ThemePalette } from '@/lib/imageColors'
import { expectedPosition, type LyricLine, type PlaybackState } from '@music-in-sync/shared'
import {
  Headphones,
  ListMusic,
  Music2,
  Pause,
  Repeat,
  SkipBack,
  SkipForward,
  Users,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

const PREVIEW_PALETTE: ThemePalette = {
  base: 'var(--card)',
  stops: [
    'color-mix(in srgb, var(--primary) 78%, #ffb38a)',
    'color-mix(in srgb, #f0a35e 70%, var(--primary))',
    'color-mix(in srgb, #8b7cff 62%, var(--primary))',
  ],
  stopPositions: ['18%', '52%', '84%'],
  shares: [0.46, 0.32, 0.22],
  glow: 'color-mix(in srgb, var(--primary) 70%, #ffb38a)',
  foreground: 'var(--foreground)',
}

const PREVIEW_LINES: LyricLine[] = [
  { timeMs: 0, text: 'Hold the same second' },
  { timeMs: 3200, text: 'Every room hears it together' },
  { timeMs: 6400, text: 'Queue the next song' },
  { timeMs: 9600, text: 'The line in the middle stays lit' },
  { timeMs: 12800, text: 'Seek once, everyone follows' },
  { timeMs: 16000, text: 'Stay with the chorus' },
  { timeMs: 19200, text: 'No accounts, just the code' },
  { timeMs: 22400, text: 'Listen in sync' },
]

const QUEUE = [
  { title: 'Night Drive', artist: 'Shared room', duration: '3:41' },
  { title: 'Afterglow', artist: 'Added by Ari', duration: '4:02' },
  { title: 'City Lights', artist: 'Added by Ken', duration: '3:18' },
] as const

const MEMBERS = [
  { name: 'You', host: true },
  { name: 'Ari', host: false },
  { name: 'Ken', host: false },
] as const

const LOOP_MS = 25600
const TRACK_DURATION_S = 221

function previewPlayback(startedAt: number, playing: boolean): PlaybackState {
  return {
    songId: 'preview',
    videoId: 'preview',
    isPlaying: playing,
    position: 0,
    anchorServerTime: startedAt,
    updatedBy: null,
  }
}

export default function HomePreview() {
  const reduceMotion = usePrefersReducedMotion()
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const playback = useMemo(
    () => previewPlayback(startedAt, !reduceMotion),
    [startedAt, reduceMotion],
  )
  const lines = useMemo(() => toSyncedScrollerLines(PREVIEW_LINES), [])
  const playing = !reduceMotion
  const [now, setNow] = useState(() => Date.now())
  const position = Math.min(TRACK_DURATION_S, Math.max(0, expectedPosition(playback, now)))

  useEffect(() => {
    if (reduceMotion) return
    const timer = window.setInterval(() => setStartedAt(Date.now()), LOOP_MS)
    return () => window.clearInterval(timer)
  }, [reduceMotion])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    const loop = () => {
      setNow(Date.now())
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 md:pb-32">
      <div className="mb-8 md:mb-12 flex flex-col items-center text-center">
        <LandingEyebrow dots="both">Inside a room</LandingEyebrow>
        <p className="mt-3 max-w-xl text-sm text-muted-foreground md:text-base">
          Shared player, synced lyrics, queue, and members — with the same ambience that follows
          the track.
        </p>
      </div>

      <div className="relative isolate" aria-hidden="true">
        <div className="relative z-10 grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-5">
          <div className="relative flex flex-col">
            <Badge variant="success" className="absolute top-2 left-2 z-50">
              In sync · 18ms
            </Badge>

            <Card className="gap-3 overflow-visible p-0 shadow-[0_18px_40px_color-mix(in_oklch,var(--foreground)_6%,transparent)] md:gap-4">
              <div className="relative isolate h-[22rem] w-full rounded-t-2xl md:h-[28rem]">
                <AmbienceGlow palette={PREVIEW_PALETTE} playing={playing} opacity={1} />
                <div className="relative z-10 flex h-full w-full flex-col overflow-hidden rounded-t-2xl px-2 py-3 md:px-3 md:py-4">
                  <div className="min-h-0 flex-1 overflow-hidden rounded-xl">
                    <LyricsScroller
                      lines={lines}
                      playback={playback}
                      clockOffset={0}
                      align="center"
                      onSeek={() => {}}
                    />
                  </div>
                </div>
              </div>

              <div className="relative z-10 space-y-3 p-3 pt-0 md:p-5 md:pt-0">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground md:size-20 lg:size-24">
                    <Music2 className="size-6" />
                  </div>
                  <div className="min-w-0">
                    <LandingEyebrow>Now playing</LandingEyebrow>
                    <h2 className="truncate font-heading text-lg font-semibold tracking-tight md:text-xl">
                      Night Drive
                    </h2>
                    <p className="truncate text-sm text-muted-foreground">
                      Shared room · added by you
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Slider value={[position]} max={TRACK_DURATION_S} step={1} />
                  <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
                    <span>{formatTime(position)}</span>
                    <span>{formatTime(TRACK_DURATION_S)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 md:gap-3">
                  <span className="flex size-10 items-center justify-center text-primary">
                    <Repeat className="size-5" />
                  </span>
                  <span className="flex size-10 items-center justify-center text-muted-foreground">
                    <SkipBack className="size-5" />
                  </span>
                  <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Pause className="size-5" />
                  </span>
                  <span className="flex size-10 items-center justify-center text-muted-foreground">
                    <SkipForward className="size-5" />
                  </span>
                  <span className="flex size-10 items-center justify-center text-primary">
                    <ListMusic className="size-5" />
                  </span>
                </div>
                <p className="text-center text-xs text-muted-foreground">You are host.</p>
              </div>
            </Card>

            <Card className="mt-4 gap-3 rounded-[1.25rem] p-3 shadow-[0_18px_40px_color-mix(in_oklch,var(--foreground)_6%,transparent)] md:gap-4 md:p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-heading text-lg font-semibold tracking-tight">Lyrics</h2>
                  <p className="truncate text-xs text-muted-foreground">
                    Night Drive · Shared room
                  </p>
                </div>
                <Badge variant="outline" className="shrink-0">
                  Synced
                </Badge>
              </div>
            </Card>
          </div>

          <div className="flex flex-col gap-4 z-50">
            <Card className="flex flex-col overflow-hidden rounded-[1.25rem] py-3 shadow-[0_18px_40px_color-mix(in_oklch,var(--foreground)_6%,transparent)]">
              <CardHeader className="space-y-0 pr-3">
                <LandingEyebrow>Shared queue</LandingEyebrow>
                <div className="mt-2 flex items-center gap-2">
                  <ListMusic className="size-5 text-primary" />
                  <CardTitle className="font-heading tracking-tight">Queue</CardTitle>
                  <Badge variant="secondary">{QUEUE.length}</Badge>
                </div>
              </CardHeader>
              <CardContent className="px-2">
                <ol className="space-y-1.5 rounded-2xl bg-muted/70 p-1.5 ring-1 ring-foreground/5">
                  {QUEUE.map((item, index) => {
                    const current = index === 0
                    return (
                      <li
                        key={item.title}
                        className={cn(
                          'flex items-center gap-2 rounded-xl p-1.5',
                          current && 'bg-background shadow-sm ring-1 ring-foreground/10',
                        )}
                      >
                        <span className="w-4 shrink-0 text-center text-xs text-muted-foreground">
                          {index + 1}
                        </span>
                        <div className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/15 text-primary">
                          <Music2 className={cn('size-4', current && 'opacity-35')} />
                          {current && (
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                              <AudioVisualizer playing={playing} />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{item.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {item.artist} · {item.duration}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </CardContent>
            </Card>

            <Card className="flex flex-col overflow-hidden rounded-[1.25rem] py-3 shadow-[0_18px_40px_color-mix(in_oklch,var(--foreground)_6%,transparent)]">
              <CardHeader className="space-y-0 pr-3">
                <LandingEyebrow>In the room</LandingEyebrow>
                <div className="mt-2 flex items-center gap-2">
                  <Users className="size-5 text-primary" />
                  <CardTitle className="font-heading tracking-tight">Members</CardTitle>
                  <Badge variant="secondary">3 / 5</Badge>
                </div>
              </CardHeader>
              <CardContent className="px-3">
                <ul className="space-y-2">
                  {MEMBERS.map((member) => (
                    <li key={member.name} className="flex items-center justify-between gap-2 text-sm">
                      <span>{member.name}</span>
                      {member.host && <Badge variant="outline">Host</Badge>}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Headphones className="size-3.5" />
                  Audio-only keeps the same room clock
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
