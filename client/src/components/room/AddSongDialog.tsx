import type { SearchResult, Thumbnail } from '@music-in-sync/shared'
import { Link2, Loader2, Plus, Search } from 'lucide-react'
import { useEffect } from 'react'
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
import { useSearchStore } from '@/stores/searchStore'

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
  const query = useSearchStore((s) => s.query)
  const results = useSearchStore((s) => s.results)
  const searching = useSearchStore((s) => s.searching)
  const searched = useSearchStore((s) => s.searched)
  const url = useSearchStore((s) => s.url)
  const loadingUrl = useSearchStore((s) => s.loadingUrl)
  const setQuery = useSearchStore((s) => s.setQuery)
  const setUrl = useSearchStore((s) => s.setUrl)
  const search = useSearchStore((s) => s.search)
  const resolveLink = useSearchStore((s) => s.resolveLink)
  const cancelSearch = useSearchStore((s) => s.cancelSearch)
  const clearResults = useSearchStore((s) => s.clearResults)
  const reset = useSearchStore((s) => s.reset)

  useEffect(() => {
    if (!open) {
      cancelSearch()
      return
    }
    const term = query.trim()
    if (term.length < 2) {
      if (term.length === 0) {
        cancelSearch()
        clearResults()
      }
      return
    }
    const timer = setTimeout(() => void search(term), AUTO_SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [query, open, search, cancelSearch, clearResults])

  useEffect(() => () => reset(), [reset])

  function onSubmitSearch(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim().length < 2) return
    void search(query.trim())
  }

  async function addByLink(e: React.FormEvent) {
    e.preventDefault()
    if (!url.trim()) return
    const meta = await resolveLink(url.trim())
    if (!meta) return
    onAdd(meta)
    setUrl('')
    onOpenChange(false)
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
