import { Users } from 'lucide-react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useRoomStore } from '@/stores/roomStore'

export default function CreateRoomCard() {
  const navigate = useNavigate()
  const createRoom = useRoomStore((s) => s.createRoom)
  const creating = useRoomStore((s) => s.creatingRoom)

  async function handleCreateRoom() {
    const roomCode = await createRoom()
    if (roomCode) navigate(`/room/${roomCode}`)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Start a room</CardTitle>
        <CardDescription>Share the code or link with friends to listen together.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          className="w-full"
          size="lg"
          onClick={() => void handleCreateRoom()}
          disabled={creating}
        >
          <Users className="size-4" />
          {creating ? 'Creating…' : 'Create a room'}
        </Button>
      </CardContent>
    </Card>
  )
}
