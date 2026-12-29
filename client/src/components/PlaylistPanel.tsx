import { ArrowDown, ArrowUp, GripVertical, ListMusic, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { CoverImage } from '@/components/CoverImage'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useRoomStore } from '@/stores/roomStore'

interface PlaylistPanelProps {
  onAddClick: () => void
}

export function PlaylistPanel({ onAddClick }: PlaylistPanelProps) {
  const playlist = useRoomStore((s) => s.room?.playlist ?? [])
  const currentSongId = useRoomStore((s) => s.room?.playback.songId ?? null)
  const send = useRoomStore((s) => s.send)
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)

  function move(from: number, to: number) {
    const song = playlist[from]
    if (!song || to < 0 || to >= playlist.length || from === to) return
    send({ type: 'playlist:move', songId: song.id, toIndex: to })
  }

  return (
    <Card className="flex h-full min-h-96 flex-col">
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <div className="flex items-center gap-2">
          <ListMusic className="size-5 text-primary" />
          <CardTitle className="font-heading">Queue</CardTitle>
          <Badge variant="secondary">{playlist.length}</Badge>
        </div>
        <Button size="sm" onClick={onAddClick}>
          <Plus className="size-4" />
          Add
        </Button>
      </CardHeader>

      <CardContent className="flex-1 overflow-hidden px-2 pb-3">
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
          <ScrollArea className="h-[calc(100vh-15rem)] min-h-64 pr-2">
            <ol className="space-y-1">
              {playlist.map((song, index) => {
                const isCurrent = song.id === currentSongId
                return (
                  <li
                    key={song.id}
                    draggable
                    onDragStart={() => setDraggedIndex(index)}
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
                    <CoverImage
                      src={song.thumbnail}
                      alt=""
                      className="size-10 shrink-0 rounded object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm font-medium ${isCurrent ? 'text-primary' : ''}`}>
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
                        disabled={index === 0}
                        onClick={() => move(index, index - 1)}
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label="Move down"
                        disabled={index === playlist.length - 1}
                        onClick={() => move(index, index + 1)}
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7 text-muted-foreground hover:text-destructive"
                        aria-label="Remove song"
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
