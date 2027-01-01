import { QueueList } from '@/components/room/PlaylistPanel'
import { DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useDialog } from '@/hooks/useDialog'
import { useRoomStore } from '@/stores/roomStore'
import { Plus } from 'lucide-react'
import { Button } from '../ui/button'
import { Switch } from '../ui/switch'

export function QueueDialog({ id: _id }: { id: string }) {
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const canControl = !room || room.controlMode === 'all' || room.hostId === clientId
  const { open } = useDialog()
  const send = useRoomStore((s) => s.send)

  if (!room) return null

  return (
    <>
      <DialogHeader className="shrink-0 pr-8">
        <DialogTitle>Queue ({room.playlist.length})</DialogTitle>
      </DialogHeader>

      <div className='flex justify-between gap-2'>
        <Button size="sm" variant='outline' className={"text-xs h-5.5 p-1.5"} onClick={() => open('addSong')} disabled={!canControl}>
          <Plus className="size-3" />
          Add
        </Button>
        <label className='flex items-center gap-2 text-xs'>
          AutoPlay
          <Switch
            size='sm'
            checked={room.autoplay}
            onCheckedChange={(checked) =>
              send({ type: 'playback:settings', autoplay: checked })
            }
          />
        </label>
      </div>

      <QueueList scrollAreaClassName="min-h-0 flex-1 " />
    </>
  )
}
