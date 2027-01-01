import CreateRoomCard from '@/components/home/CreateRoomCard'
import JoinRoomCard from '@/components/home/JoinRoomCard'
import NameCard from '@/components/home/NameCard'

export default function HomeStart() {
  return (
    <section id="start" className="landing-section landing-band">
      <div className="mx-auto w-full max-w-5xl px-4 py-16 md:py-24">
        <p className="landing-eyebrow flex w-full items-center justify-center">
          <span className="landing-eyebrow-dot" />
          Start listening
          <span className="landing-eyebrow-dot" />
        </p>
        <h2 className="landing-section-title mt-4 text-center">Open a room</h2>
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
