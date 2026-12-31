import { cn } from '@/lib/utils'

interface AudioVisualizerProps {
  playing: boolean
  className?: string
}

const BARS = [
  { height: '55%', duration: '0.8s', delay: '-0.2s' },
  { height: '100%', duration: '0.65s', delay: '-0.45s' },
  { height: '75%', duration: '0.9s', delay: '-0.1s' },
]

export function AudioVisualizer({ playing, className }: AudioVisualizerProps) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex h-5 items-end justify-center gap-[3px]', className)}
    >
      {BARS.map((bar, index) => (
        <span
          key={index}
          className="w-[3px] origin-bottom rounded-full bg-foreground animate-[audio-visualizer_0.8s_ease-in-out_infinite]"
          style={{
            height: bar.height,
            animationDuration: bar.duration,
            animationDelay: bar.delay,
            animationPlayState: playing ? 'running' : 'paused',
          }}
        />
      ))}
    </span>
  )
}
