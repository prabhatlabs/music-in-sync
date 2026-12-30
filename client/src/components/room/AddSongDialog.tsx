import type { SearchResult, Thumbnail } from '@music-in-sync/shared'
import { Link2, Loader2, Plus, Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { CoverImage } from '@/components/player/CoverImage'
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
  thumbnail?: Thumbnail[]
  duration?: string | null
}

interface AddSongDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (payload: AddSongPayload) => void
}

const AUTO_SEARCH_DELAY_MS = 2000

export function AddSongDialog({ open, onOpenChange, onAdd }: AddSongDialogProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [url, setUrl] = useState('')
  const [loadingUrl, setLoadingUrl] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)
  const requestIdRef = useRef(0)

  const runSearch = useCallback(async (term: string) => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    const requestId = ++requestIdRef.current
    setSearching(true)
    try {
      const found = await searchSongs(term, controller.signal)
      if (requestId !== requestIdRef.current) return
      setResults(found)
      setSearched(true)
    } catch (error) {
      if (controller.signal.aborted || requestId !== requestIdRef.current) return
      toast.error(error instanceof Error ? error.message : 'Search failed.')
    } finally {
      if (requestId === requestIdRef.current) setSearching(false)
    }
  }, [])

  useEffect(() => {
    if (!open) {
      controllerRef.current?.abort()
      return
    }
    const term = query.trim()
    if (term.length < 2) {
      if (term.length === 0) {
        setResults([])
        setSearched(false)
      }
      return
    }
    const timer = setTimeout(() => void runSearch(term), AUTO_SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [query, open, runSearch])

  useEffect(() => () => controllerRef.current?.abort(), [])

  function onSubmitSearch(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim().length < 2) return
    void runSearch(query.trim())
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
      <DialogContent className="flex max-h-[min(36rem,calc(100svh-2rem))] max-w-lg flex-col overflow-hidden">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle>Add a song</DialogTitle>
          <DialogDescription>
            Anyone in the room can search or paste a YouTube / YouTube Music link.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="search" className="min-h-0 flex-1 overflow-hidden">
          <TabsList className="w-full shrink-0">
            <TabsTrigger value="search" className="flex-1">
              <Search className="size-4" />
              Search
            </TabsTrigger>
            <TabsTrigger value="link" className="flex-1">
              <Link2 className="size-4" />
              Paste link
            </TabsTrigger>
          </TabsList>

          <TabsContent value="search" className="mt-3 flex min-h-0 flex-col gap-3">
            <form className="flex shrink-0 gap-2 px-1" onSubmit={onSubmitSearch}>
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Song, artist, or album…"
                autoFocus
              />
              <Button type="submit" size='icon' disabled={searching || query.trim().length < 2}>
                {searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              </Button>
            </form>

            <ScrollArea className="h-[min(20rem,45svh)] min-h-0 min-w-0">
              {results.length > 0 ? (
                <div className="space-y-1">
                  {results.map((result) => (
                    <div
                      key={result.videoId}
                      className="flex items-center gap-3 rounded-md p-2 hover:bg-accent"
                      onClick={() => addResult(result)}
                    >
                      <CoverImage
                        thumbnails={result.thumbnail}
                        size="sm"
                        alt=""
                        className="size-11 shrink-0 rounded object-cover"
                      />
                      <div className="min-w-0 flex-1 cursor-default">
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
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {searching
                    ? 'Searching…'
                    : searched
                      ? 'No results found.'
                      : 'Type to search automatically, or press Enter.'}
                </p>
              )}
            </ScrollArea>
          </TabsContent>

          <TabsContent value="link" className="mt-3 min-h-0">
            <form className="space-y-3 px-1" onSubmit={(e) => void addByLink(e)}>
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
