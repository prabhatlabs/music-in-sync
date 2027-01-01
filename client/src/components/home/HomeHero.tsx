import { buttonVariants } from '@/components/ui/button'
import { ArrowRight } from 'lucide-react'

export default function HomeHero() {
  return (
    <div className="landing-enter mx-auto flex w-full max-w-5xl flex-col items-center px-4 pt-16 pb-10 text-center md:pt-24 md:pb-14">
      <p className="landing-eyebrow">
        <span className="landing-eyebrow-dot" />
        No accounts, just a room code
        <span className="landing-eyebrow-dot" />
      </p>
      <h1 className="landing-heading mt-6">
        Listen
        <br />
        in sync
      </h1>
      <p className="mt-6 max-w-xl text-base text-muted-foreground md:text-lg">
        One shared queue, one shared play button. Create a room, share the code, and everyone
        hears the same song at the same moment.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <a href="#start" className={buttonVariants({ size: 'lg' })}>
          Create a room
          <ArrowRight className="size-4" />
        </a>
        <a href="#start" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
          Join a room
        </a>
      </div>
    </div>
  )
}
