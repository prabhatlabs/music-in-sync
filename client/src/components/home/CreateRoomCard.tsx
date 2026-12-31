import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useRoomStore } from '@/stores/roomStore'
import { Users } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Switch } from '../ui/switch'

type RoomModeType = 'all' | 'host';

export default function CreateRoomCard() {
  const navigate = useNavigate()
  const createRoom = useRoomStore((s) => s.createRoom)
  const creating = useRoomStore((s) => s.creatingRoom)
  const [maxMembers, setMaxMembers] = useState(10)
  const [controlMode, setControlMode] = useState<RoomModeType>('all')

  function handleChangeMode(checked) {
    setControlMode(checked ? "all" : "host")
  }

  async function handleCreateRoom() {
    const code = await createRoom({ maxMembers, controlMode })
    if (code) navigate(`/room/${code}`)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Start a room</CardTitle>
        <CardDescription>Share the code or link with friends to listen together.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="room-capacity">
            Maximum people
          </label>
          <Input
            id="room-capacity"
            type="number"
            min={2}
            max={20}
            value={maxMembers}
            onChange={(e) => {
              const next = Number(e.target.value)
              if (Number.isFinite(next)) {
                setMaxMembers(Math.min(20, Math.max(2, Math.round(next))))
              }
            }}
          />
          <p className="text-xs text-muted-foreground">
            Includes you. Choose between 2 and 20.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <label className="text-sm font-medium" htmlFor="room-capacity">
              Allow all to control
            </label>
            <p className="text-xs text-muted-foreground">{controlMode === "all" ? "Host only." : "All members in the room."}</p>
          </div>
          <Switch
            checked={controlMode === "all"}
            onCheckedChange={handleChangeMode}
          />
        </div>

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
