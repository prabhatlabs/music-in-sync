import { ROOM, isValidRoomCode, normalizeRoomCode } from '@music-in-sync/shared'
import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useRoomStore } from '@/stores/roomStore'

export default function JoinRoomCard() {
  const navigate = useNavigate()
  const openRoom = useRoomStore((s) => s.openRoom)
  const [code, setCode] = useState('')

  function enterRoom(rawCode: string) {
    const normalized = normalizeRoomCode(rawCode)
    openRoom(normalized)
    navigate(`/room/${normalized}`)
  }

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Join a room</CardTitle>
        <CardDescription>Enter the {ROOM.code.length}-character code you received.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!isValidRoomCode(normalizeRoomCode(code))) {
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
            maxLength={ROOM.code.maxLength}
            className="font-mono uppercase tracking-widest"
          />
          <Button type="submit" variant="secondary">
            Join
            <ArrowRight className="size-4" />
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
