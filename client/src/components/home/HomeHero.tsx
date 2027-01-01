import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import { buttonVariants } from '@/components/ui/button'
import { ArrowRight } from 'lucide-react'

export default function HomeHero() {
  return (
    <div className="mx-auto flex w-full max-w-5xl animate-in fade-in slide-in-from-bottom-4 fill-mode-both flex-col items-center px-4 pt-16 pb-10 text-center duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none md:pt-24 md:pb-14">
      <LandingEyebrow dots="both">No accounts, just a room code</LandingEyebrow>
      <h1 className="mt-6 font-heading text-[clamp(3.4rem,12vw,7.5rem)] leading-[0.88] font-extrabold tracking-[-0.05em] uppercase">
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
