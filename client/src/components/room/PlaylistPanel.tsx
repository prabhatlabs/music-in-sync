import { ArrowDown, ArrowUp, GripVertical, ListMusic, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { AudioVisualizer } from '@/components/player/AudioVisualizer'
import { Badge } from '@/components/ui/badge'
import { CoverImage } from '@/components/player/CoverImage'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useRoomStore } from '@/stores/roomStore'

interface PlaylistPanelProps {
  onAddClick: () => void
}

export function PlaylistPanel({ onAddClick }: PlaylistPanelProps) {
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

  return (
    <Card className="flex h-fit flex-col py-2 z-50">
      <CardHeader className="flex items-center justify-between gap-2 space-y-0 pr-2">
        <div className="flex items-center gap-2">
          <ListMusic className="size-5 text-primary" />
          <CardTitle className="font-heading">Queue</CardTitle>
          <Badge variant="secondary">{playlist.length}</Badge>
        </div>
        <Button size="sm" onClick={onAddClick} disabled={!canControl}>
          <Plus className="size-4" />
          Add
        </Button>
      </CardHeader>

      <CardContent className="flex-1 overflow-hidden px-2">
        {playlist.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">
              The queue is empty. Search or paste a YouTube Music link to start.
            </p>
            <Button variant="secondary" size="sm" onClick={onAddClick}>
              <Plus className="size-4" />
              Add a song
            </Button>
          </div>
        ) : (
          <ScrollArea className="h-fit">
            <ol className="space-y-1">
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
                    className={`group flex items-center gap-2 rounded-lg border p-2 transition-colors ${
                      isCurrent
                        ? 'border-primary/50 bg-primary/10'
                        : 'border-transparent hover:bg-accent'
                    }`}
                  >
                    <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground/60" />
                    <span className="w-4 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                      {index + 1}
                    </span>
                    <button
                      type="button"
                      className="relative flex size-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
                        className={`size-10 rounded object-cover transition-opacity ${
                          isCurrent ? 'opacity-50' : ''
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
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label="Move up"
                        disabled={!canControl || index === 0}
                        onClick={() => move(index, index - 1)}
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label="Move down"
                        disabled={!canControl || index === playlist.length - 1}
                        onClick={() => move(index, index + 1)}
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7 text-muted-foreground hover:text-destructive"
                        aria-label="Remove song"
                        disabled={!canControl}
                        onClick={() => send({ type: 'playlist:remove', songId: song.id })}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ol>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}
