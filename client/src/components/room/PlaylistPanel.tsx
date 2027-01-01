import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import { GripVertical, ListMusic, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { AudioVisualizer } from '@/components/player/AudioVisualizer'
import { Badge } from '@/components/ui/badge'
import { CoverImage } from '@/components/player/CoverImage'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useDialogStore } from '@/stores/dialogStore'
import { useRoomStore } from '@/stores/roomStore'

interface QueueListProps {
  scrollAreaClassName?: string
}

export function QueueList({ scrollAreaClassName = 'h-fit' }: QueueListProps) {
  const open = useDialogStore((s) => s.open)
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const playlist = room?.playlist ?? []
  const currentSongId = room?.playback.songId ?? null
  const isPlaying = room?.playback.isPlaying ?? false
  const send = useRoomStore((s) => s.send)
  const canControl = !room || room.controlMode === 'all' || room.hostId === clientId
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)

  function move(from: number, to: number) {
    const song = playlist[from]
    if (!song || to < 0 || to >= playlist.length || from === to) return
    send({ type: 'playlist:move', songId: song.id, toIndex: to })
  }

  if (playlist.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 rounded-2xl bg-muted/80 p-4 py-12 text-center ring-1 ring-foreground/5">
        <p className="text-sm text-muted-foreground">
          The queue is empty. Search or paste a YouTube Music link to start.
        </p>
        <Button variant="secondary" size="sm" onClick={() => open('addSong')}>
          <Plus className="size-4" />
          Add a song
        </Button>
      </div>
    )
  }

  return (
    <ScrollArea className={scrollAreaClassName}>
      <ol className="space-y-1.5 rounded-2xl bg-muted/70 p-1.5 ring-1 ring-foreground/5">
        {playlist.map((song, index) => {
          const isCurrent = song.id === currentSongId
          return (
            <li
              key={song.id}
              draggable={canControl}
              onDragStart={() => canControl && setDraggedIndex(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                if (draggedIndex !== null) move(draggedIndex, index)
                setDraggedIndex(null)
              }}
              onDragEnd={() => setDraggedIndex(null)}
              className={`group flex items-center gap-1 rounded-xl p-1.5 transition-colors lg:gap-2 ${
                isCurrent
                  ? 'bg-background shadow-sm ring-1 ring-foreground/10'
                  : 'hover:bg-background/70'
              }`}
            >
              <span className="w-4 shrink-0 text-center text-xs text-muted-foreground">{index + 1}</span>
              <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground/60" />
              <button
                type="button"
                className="relative flex size-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                aria-label={
                  isCurrent ? `Restart ${song.title}` : `Play ${song.title} now`
                }
                title={isCurrent ? `Restart ${song.title}` : `Play ${song.title} now`}
                onClick={() => send({ type: 'playback', action: 'jump', songId: song.id })}
                disabled={!canControl}
              >
                <CoverImage
                  thumbnails={song.thumbnail}
                  size="sm"
                  alt=""
                  draggable={false}
                  className={`size-10 rounded-lg object-cover transition-opacity ${
                    isCurrent ? 'opacity-35' : ''
                  }`}
                />
                {isCurrent && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <AudioVisualizer playing={isPlaying} />
                  </span>
                )}
              </button>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-medium ${isCurrent ? 'font-bold' : ''}`}>
                  {song.title}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {song.artist}
                  {song.duration ? ` · ${song.duration}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                {/*<Button
                  size="icon"
                  variant="ghost"
                  aria-label="Move up"
                  disabled={!canControl || index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowUp className="size-3" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Move down"
                  disabled={!canControl || index === playlist.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowDown className="size-3" />
                </Button>*/}
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="Remove song"
                  disabled={!canControl}
                  onClick={() => send({ type: 'playlist:remove', songId: song.id })}
                >
                  <X />
                </Button>
              </div>
            </li>
          )
        })}
      </ol>
    </ScrollArea>
  )
}

export function PlaylistPanel() {
  const open = useDialogStore((s) => s.open)
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const playlistLength = room?.playlist.length ?? 0
  const canControl = !room || room.controlMode === 'all' || room.hostId === clientId

  return (
    <Card className="flex max-h-[50dvh] flex-col overflow-hidden rounded-[1.25rem] py-3 shadow-[0_18px_40px_color-mix(in_oklch,var(--foreground)_6%,transparent)]">
      <CardHeader className="flex shrink-0 items-center justify-between gap-2 space-y-0 pr-3">
        <div className="min-w-0">
          <LandingEyebrow>Shared queue</LandingEyebrow>
          <div className="mt-2 flex items-center gap-2">
            <ListMusic className="size-5 text-primary" />
            <CardTitle className="font-heading tracking-tight">Queue</CardTitle>
            <Badge variant="secondary">{playlistLength}</Badge>
          </div>
        </div>
        <Button size="sm" onClick={() => open('addSong')} disabled={!canControl}>
          <Plus className="size-4" />
          Add
        </Button>
      </CardHeader>

      <CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden px-2">
        <QueueList scrollAreaClassName="min-h-0 flex-1" />
      </CardContent>
    </Card>
  )
}
