import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import { Link2, Music2, Users } from 'lucide-react'
import { Switch } from '../ui/switch'

const STEPS = [
  {
    step: '/ 1 /',
    title: 'Create a room',
    body: 'Start a room in one tap. Choose how many people can join, and whether everyone can control playback or only the host.',
    icon: Users,
    mock: (
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Maximum people</span>
          <span>5</span>
        </div>
        <div className="h-2 rounded-full bg-muted">
          <div className="h-full w-2/5 rounded-full bg-primary" />
        </div>
        <div className="flex items-center justify-between rounded-lg bg-muted/80 px-3 py-2 text-sm">
          <span>Allow all to control</span>
          <Switch checked={true} />
        </div>
      </div>
    ),
  },
  {
    step: '/ 2 /',
    title: 'Share the code',
    body: 'Send the six-character code or the invite link. Friends join from any browser. No account, no install.',
    icon: Link2,
    mock: (
      <div className="space-y-3 text-center">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Room code</p>
        <p className="font-mono text-3xl font-semibold tracking-[0.35em]">ABC123</p>
        <p className="rounded-lg bg-muted/80 px-3 py-2 text-xs text-muted-foreground">
          Copy the invite link and drop it in chat
        </p>
      </div>
    ),
  },
  {
    step: '/ 3 /',
    title: 'Listen together',
    body: 'Play, pause, seek, and skip stay aligned. Add songs to the shared queue and follow synced lyrics while the room listens.',
    icon: Music2,
    mock: (
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Music2 className="size-5" />
          </div>
          <div>
            <p className="text-sm font-medium">Night Drive</p>
            <p className="text-xs text-muted-foreground">Shared room · added by you</p>
          </div>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-3/5 rounded-full bg-primary" />
        </div>
        <p className="text-center text-lg font-medium">The line in the middle stays lit</p>
        <p className="text-center text-sm text-muted-foreground">Seek once, everyone follows</p>
      </div>
    ),
  },
] as const

export default function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-[6.5rem] bg-[color-mix(in_oklch,var(--muted)_72%,var(--background))] max-md:scroll-mt-32">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 md:py-24">
        <LandingEyebrow className="justify-center md:justify-start">Three steps</LandingEyebrow>
        <h2 className="mt-4 font-heading text-[clamp(2.2rem,7vw,4.6rem)] leading-[0.95] font-extrabold tracking-[-0.04em] uppercase">How it works</h2>
        <div className="mt-12 space-y-10 md:space-y-16">
          {STEPS.map((item, index) => {
            const Icon = item.icon
            const reverse = index % 2 === 1
            return (
              <article
                key={item.title}
                className={`grid items-center gap-6 md:grid-cols-2 md:gap-12 ${
                  reverse ? 'md:[&>div:first-child]:order-2' : ''
                }`}
              >
                <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10 md:p-6">
                  <div className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
                    <Icon className="size-4 text-primary" />
                    {item.title}
                  </div>
                  {item.mock}
                </div>
                <div>
                  <p className="font-mono text-lg tracking-[0.25em] text-muted-foreground">{item.step}</p>
                  <h3 className="mt-2 font-heading text-2xl font-semibold tracking-tight md:text-3xl">
                    {item.title}
                  </h3>
                  <p className="mt-3 max-w-md text-muted-foreground">{item.body}</p>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
