import CreateRoomCard from '@/components/home/CreateRoomCard'
import JoinRoomCard from '@/components/home/JoinRoomCard'
import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import NameCard from '@/components/home/NameCard'

export default function HomeStart() {
  return (
    <section id="start" className="scroll-mt-[6.5rem] bg-[color-mix(in_oklch,var(--muted)_72%,var(--background))] max-md:scroll-mt-32">
      <div className="mx-auto w-full max-w-5xl px-4 py-16 md:py-24">
        <LandingEyebrow dots="both" className="flex w-full justify-center">
          Start listening
        </LandingEyebrow>
        <h2 className="mt-4 text-center font-heading text-[clamp(2.2rem,7vw,4.6rem)] leading-[0.95] font-extrabold tracking-[-0.04em] uppercase">Open a room</h2>
        <p className="mx-auto mt-4 max-w-xl text-center text-muted-foreground">
          Pick a name for this browser, then create a room or join with a code.
        </p>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <NameCard />
          </div>
          <CreateRoomCard />
          <JoinRoomCard />
        </div>
      </div>
    </section>
  )
}
