import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { useDialogStore } from '@/stores/dialogStore'
import { AddSongDialog } from '@/components/dialogs/AddSongDialog'
import { MembersDialog } from '@/components/dialogs/MembersDialog'
import { QueueDialog } from '@/components/dialogs/QueueDialog'
import type { OpenDialog } from '@/components/dialogs/types'

function DialogEntry({ dialog }: { dialog: OpenDialog }) {
  const close = useDialogStore((s) => s.close)

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) close(dialog.id)
      }}
    >
      <DialogContent
        className={
          dialog.type === 'members'
            ? 'sm:max-w-md'
            : dialog.type === 'queue'
              ? 'flex max-h-[min(42rem,calc(100svh-2rem))] flex-col overflow-hidden'
              : 'flex max-h-[calc(100svh-2rem)] flex-col overflow-hidden'
        }
      >
        {dialog.type === 'addSong' && <AddSongDialog id={dialog.id} />}
        {dialog.type === 'members' && <MembersDialog id={dialog.id} />}
        {dialog.type === 'queue' && <QueueDialog id={dialog.id} />}
      </DialogContent>
    </Dialog>
  )
}

export function DialogHost() {
  const location = useLocation()
  const stack = useDialogStore((s) => s.stack)
  const closeAll = useDialogStore((s) => s.closeAll)

  useEffect(() => {
    closeAll()
  }, [location.pathname, closeAll])

  return (
    <>
      {stack.map((dialog) => (
        <DialogEntry key={dialog.id} dialog={dialog} />
      ))}
    </>
  )
}
