import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import { Headphones, ListMusic, Mic2, Shield, Timer } from 'lucide-react'

const FEATURES = [
  {
    step: '/ 1 /',
    title: 'Shared playback',
    body: 'The room owns play, pause, and seek. Everyone follows the same playback clock, so the song stays aligned across tabs.',
    icon: Timer,
  },
  {
    step: '/ 2 /',
    title: 'Shared queue',
    body: 'Anyone allowed to control the room can add, reorder, or remove songs. The next track is the same for every listener.',
    icon: ListMusic,
  },
  {
    step: '/ 3 /',
    title: 'Synced lyrics',
    body: 'When timed lyrics are available, the active line follows the room. Click a line to seek together, if you can control playback.',
    icon: Mic2,
  },
  {
    step: '/ 4 /',
    title: 'Audio-only mode',
    body: 'Switch from video to a lyrics stage when you want a quieter player. The track keeps playing in the same room.',
    icon: Headphones,
  },
  {
    step: '/ 5 /',
    title: 'Host or everyone',
    body: 'Choose host-only controls, or let every member play, pause, seek, and manage the queue. Capacity stays yours to set.',
    icon: Shield,
  },
] as const

export default function HomeFeatures() {
  return (
    <section id="features" className="scroll-mt-[6.5rem] max-md:scroll-mt-32">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 md:py-24">
        <LandingEyebrow>What the room does</LandingEyebrow>
        <h2 className="mt-4 font-heading text-[clamp(2.2rem,7vw,4.6rem)] leading-[0.95] font-extrabold tracking-[-0.04em] uppercase">Built for listening together</h2>
        <div className="mt-12 space-y-8 md:space-y-10">
          {FEATURES.map((feature) => {
            const Icon = feature.icon
            return (
              <article
                key={feature.title}
                className="grid items-center gap-6 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 md:grid-cols-[auto_1fr_auto] md:gap-8 md:p-7"
              >
                <p className="font-mono text-sm tracking-[0.25em] text-muted-foreground">{feature.step}</p>
                <div>
                  <h3 className="font-heading text-xl font-semibold tracking-tight md:text-2xl">
                    {feature.title}
                  </h3>
                  <p className="mt-2 max-w-2xl text-muted-foreground">{feature.body}</p>
                </div>
                <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground md:size-14">
                  <Icon className="size-6" />
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
