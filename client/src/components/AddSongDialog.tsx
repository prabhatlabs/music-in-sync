import type { SearchResult } from '@music-in-sync/shared'
import { Link2, Loader2, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { fetchSongMetadata, searchSongs } from '@/lib/api'

export interface AddSongPayload {
  videoId: string
  title?: string
  artist?: string
  thumbnail?: string
  duration?: string | null
}

interface AddSongDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (payload: AddSongPayload) => void
}

export function AddSongDialog({ open, onOpenChange, onAdd }: AddSongDialogProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [url, setUrl] = useState('')
  const [loadingUrl, setLoadingUrl] = useState(false)

  async function runSearch(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim().length < 2) return
    setSearching(true)
    try {
      setResults(await searchSongs(query.trim()))
      setSearched(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Search failed.')
    } finally {
      setSearching(false)
    }
  }

  async function addByLink(e: React.FormEvent) {
    e.preventDefault()
    if (!url.trim()) return
    setLoadingUrl(true)
    try {
      const meta = await fetchSongMetadata(url.trim())
      onAdd(meta)
      setUrl('')
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Invalid link.')
    } finally {
      setLoadingUrl(false)
    }
  }

  function addResult(result: SearchResult) {
    onAdd(result)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a song</DialogTitle>
          <DialogDescription>
            Anyone in the room can search or paste a YouTube / YouTube Music link.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="search">
          <TabsList className="w-full">
            <TabsTrigger value="search" className="flex-1">
              <Search className="size-4" />
              Search
            </TabsTrigger>
            <TabsTrigger value="link" className="flex-1">
              <Link2 className="size-4" />
              Paste link
            </TabsTrigger>
          </TabsList>

          <TabsContent value="search" className="mt-4 space-y-3">
            <form className="flex gap-2" onSubmit={(e) => void runSearch(e)}>
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Song, artist, or album…"
                autoFocus
              />
              <Button type="submit" disabled={searching || query.trim().length < 2}>
                {searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              </Button>
            </form>

            <ScrollArea className="h-80 pr-3">
              {results.length > 0 ? (
                <div className="space-y-1">
                  {results.map((result) => (
                    <div
                      key={result.videoId}
                      className="flex items-center gap-3 rounded-md p-2 hover:bg-accent"
                    >
                      <img
                        src={result.thumbnail}
                        alt=""
                        className="size-11 shrink-0 rounded object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{result.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {result.artist}
                          {result.duration ? ` · ${result.duration}` : ''}
                        </p>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Add ${result.title}`}
                        onClick={() => addResult(result)}
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {searched ? 'No results found.' : 'Search YouTube to add a track to the queue.'}
                </p>
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="link" className="mt-4">
            <form className="space-y-3" onSubmit={(e) => void addByLink(e)}>
              <Input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://music.youtube.com/watch?v=… or video ID"
              />
              <Button type="submit" className="w-full" disabled={loadingUrl || !url.trim()}>
                {loadingUrl ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                Add to playlist
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
