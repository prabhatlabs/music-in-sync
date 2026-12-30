import { Music2 } from 'lucide-react'

export default function HomeHero() {
  return (
    <div className="text-center">
      <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Music2 className="size-7" />
      </div>
      <h1 className="font-heading text-4xl font-bold tracking-tight">Music in Sync</h1>
      <p className="mt-2 text-muted-foreground">
        One shared queue, one shared play button. No accounts, just a room code.
      </p>
    </div>
  )
}
