import { Badge } from '@/components/ui/badge'
import { Headphones, ListMusic, Music2, Pause, Radio, SkipForward } from 'lucide-react'

const QUEUE = [
  { title: 'Night Drive', artist: 'Shared queue', active: true },
  { title: 'Afterglow', artist: 'Added by a friend', active: false },
  { title: 'City Lights', artist: 'Up next', active: false },
] as const

export default function HomePreview() {
  return (
    <div className="mx-auto w-full max-w-5xl animate-in fade-in slide-in-from-bottom-4 fill-mode-both px-4 pb-16 delay-[80ms] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none md:pb-24">
      <div
        className="overflow-hidden rounded-2xl bg-card shadow-lg ring-1 ring-foreground/10"
        aria-hidden="true"
      >
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3 md:px-5">
          <div className="flex items-center gap-2 text-sm">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Music2 className="size-4" />
            </span>
            <div>
              <p className="font-heading font-semibold leading-tight">Room preview</p>
              <p className="text-xs text-muted-foreground">Everyone hears this together</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono tracking-widest">
              ABC123
            </Badge>
            <Badge>
              <Radio className="size-3" />
              Synced
            </Badge>
          </div>
        </div>

        <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] md:p-5">
          <div className="space-y-4">
            <div className="relative h-52 overflow-hidden rounded-xl bg-linear-to-br from-primary via-primary/85 to-rose-950 md:h-64">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgb(255_255_255_/_18%),transparent_42%),radial-gradient(circle_at_80%_80%,rgb(0_0_0_/_22%),transparent_46%)]" />
              <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/55 to-transparent px-4 pt-12 pb-4">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs text-white/80">Now playing</p>
                    <p className="font-heading text-lg font-semibold text-white md:text-xl">
                      Night Drive
                    </p>
                    <p className="text-sm text-white/75">Shared room playback</p>
                  </div>
                  <div className="flex size-12 items-center justify-center rounded-full bg-background/90 text-foreground shadow">
                    <Pause className="size-5" />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full w-2/5 rounded-full bg-primary" />
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>1:24</span>
                <span className="inline-flex items-center gap-1">
                  <Headphones className="size-3.5" />
                  Audio or video
                </span>
                <span>3:41</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-muted/70 p-3 ring-1 ring-foreground/5">
            <div className="mb-3 flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-sm font-medium">
                <ListMusic className="size-4" />
                Shared queue
              </p>
              <SkipForward className="size-4 text-muted-foreground" />
            </div>
            <ul className="space-y-2">
              {QUEUE.map((item, index) => (
                <li
                  key={item.title}
                  className={`flex items-center gap-3 rounded-lg px-2 py-2 ${
                    item.active ? 'bg-background ring-1 ring-foreground/10' : ''
                  }`}
                >
                  <span className="w-4 text-xs text-muted-foreground">{index + 1}</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{item.artist}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
