import { ROOM } from '@music-in-sync/shared'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useRoomStore } from '@/stores/roomStore'

export default function NameCard() {
  const name = useRoomStore((s) => s.name)
  const setName = useRoomStore((s) => s.setName)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your name</CardTitle>
        <CardDescription>Shown next to the songs you add. Stored only in this browser.</CardDescription>
      </CardHeader>
      <CardContent>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={ROOM.name.default}
          maxLength={ROOM.name.maxLength}
        />
      </CardContent>
    </Card>
  )
}
