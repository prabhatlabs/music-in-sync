import { Music2 } from 'lucide-react'
import { Link } from 'react-router'

export default function HomeFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
        <Link to="/" className="inline-flex items-center gap-2 text-foreground">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Music2 className="size-4" />
          </span>
          <span className="font-heading font-semibold">Music in Sync</span>
        </Link>
        <p>One shared queue. One shared play button. No accounts, just a room code.</p>
      </div>
    </footer>
  )
}
