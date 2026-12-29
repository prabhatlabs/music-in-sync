import { ArrowRight, Music2, Users } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { ModeToggle } from '@/components/mode-toggle'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useRoomStore } from '@/stores/roomStore'

function enterRoom(code: string): void {
  const normalized = code.trim().toUpperCase()
  window.history.pushState({}, '', `/room/${normalized}`)
  useRoomStore.getState().openRoom(normalized)
}

export function RoomLanding() {
  const name = useRoomStore((s) => s.name)
  const setName = useRoomStore((s) => s.setName)
  const [code, setCode] = useState('')
  const [creating, setCreating] = useState(false)

  async function createRoom() {
    setCreating(true)
    try {
      const res = await fetch('/api/rooms', { method: 'POST' })
      if (!res.ok) throw new Error('Could not create a room.')
      const data = (await res.json()) as { code: string }
      enterRoom(data.code)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create a room.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <main className="relative mx-auto flex min-h-svh w-full max-w-xl flex-col justify-center gap-6 px-4 py-10">
      <div className="absolute top-4 right-4">
        <ModeToggle />
      </div>
      <div className="text-center">
        <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Music2 className="size-7" />
        </div>
        <h1 className="font-heading text-4xl font-bold tracking-tight">Music in Sync</h1>
        <p className="mt-2 text-muted-foreground">
          One shared queue, one shared play button. No accounts, just a room code.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your name</CardTitle>
          <CardDescription>Shown next to the songs you add. Stored only in this browser.</CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Guest"
            maxLength={24}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Start a room</CardTitle>
          <CardDescription>Share the code or link with friends to listen together.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button className="w-full" size="lg" onClick={() => void createRoom()} disabled={creating}>
            <Users className="size-4" />
            {creating ? 'Creating…' : 'Create a room'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Join a room</CardTitle>
          <CardDescription>Enter the 6-character code you received.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (code.trim().length < 4) {
                toast.error('Enter a valid room code.')
                return
              }
              enterRoom(code)
            }}
          >
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABC123"
              maxLength={8}
              className="font-mono uppercase tracking-widest"
            />
            <Button type="submit" variant="secondary">
              Join
              <ArrowRight className="size-4" />
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
