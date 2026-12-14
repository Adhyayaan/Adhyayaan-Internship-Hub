import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Loader2, MessageCircle, SendHorizontal, Trash2 } from 'lucide-react';
import {
  createReelComment, deleteReelComment, getListReelCommentsQueryKey, listReelComments,
  type Reel, type ReelComment, type ReelCommentPage,
} from '@workspace/api-client-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import { errMsg } from '@/lib/app';
import { formatCount, timeAgo } from '@/lib/reels';

const MAX = 500;
const tones = ['bg-primary/10 text-primary', 'bg-accent/15 text-accent', 'bg-[hsl(var(--ledger))]/15 text-[hsl(var(--ledger))]', 'bg-[hsl(var(--turmeric))]/20 text-primary'];
const toneOf = (name: string) => tones[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % tones.length];
const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';

/** Wide screens show comments beside the reel; phones show them as a sheet from the bottom. */
function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 768px)');
    const change = () => setWide(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return wide;
}

type Props = { reel: Reel; open: boolean; onOpenChange: (open: boolean) => void; onCountChange: (delta: number) => void };

export function ReelComments({ reel, open, onOpenChange, onCountChange }: Props) {
  const wide = useWide();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const key = [...getListReelCommentsQueryKey(reel.id), 'sheet'];

  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => listReelComments(reel.id, { page: pageParam }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => last.nextPage ?? undefined,
    enabled: open,
  });
  // A comment posted here is added to the first page, so a later page can repeat it: show each once.
  const seen = new Set<string>();
  const comments = (query.data?.pages.flatMap((page) => page.comments) ?? []).filter((c) => !seen.has(c.id) && !!seen.add(c.id));
  const total = query.data?.pages[0]?.total ?? reel.commentCount;

  const update = (change: (pages: ReelCommentPage[]) => ReelCommentPage[]) =>
    queryClient.setQueryData<InfiniteData<ReelCommentPage>>(key, (data) => data && { ...data, pages: change(data.pages) });

  // The textarea grows with the text, up to about four lines.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [draft]);

  const post = async () => {
    const body = draft.trim();
    if (!body || body.length > MAX || posting) return;
    setPosting(true);
    try {
      const comment = await createReelComment(reel.id, { body });
      update((pages) => pages.map((page, i) => i === 0 ? { ...page, comments: [comment, ...page.comments], total: page.total + 1 } : page));
      onCountChange(1);
      setDraft('');
    } catch (error) {
      toast({ title: 'Could not post your comment', description: errMsg(error), variant: 'destructive' });
    } finally {
      setPosting(false);
    }
  };

  const remove = async (comment: ReelComment) => {
    if (!window.confirm(comment.mine ? 'Delete your comment?' : `Remove this comment by ${comment.authorName}?`)) return;
    setRemoving(comment.id);
    try {
      await deleteReelComment(reel.id, comment.id);
      update((pages) => pages.map((page, i) => ({ ...page, comments: page.comments.filter((c) => c.id !== comment.id), total: i === 0 ? Math.max(0, page.total - 1) : page.total })));
      onCountChange(-1);
    } catch (error) {
      toast({ title: 'Could not remove the comment', description: errMsg(error), variant: 'destructive' });
    } finally {
      setRemoving(null);
    }
  };

  const tooLong = draft.trim().length > MAX;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={wide ? 'right' : 'bottom'}
        className={`flex flex-col gap-0 p-0 ${wide ? 'w-full sm:max-w-md' : 'h-[78dvh] rounded-t-2xl'}`}
        onKeyDown={(e) => e.stopPropagation()} // Arrow keys move the cursor here, not to the next reel.
        onOpenAutoFocus={(e) => { if (!wide) e.preventDefault(); }} // On phones, do not pop the keyboard up straight away.
        data-testid="reel-comments"
      >
        {!wide && <span aria-hidden className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-border" />}
        <SheetHeader className="border-b border-border px-5 py-4 text-left">
          <SheetTitle className="flex items-center gap-2 font-display text-lg text-primary">
            Comments <span className="text-sm font-normal tabular-nums text-muted-foreground" data-testid="text-reel-comment-total">{formatCount(total)}</span>
          </SheetTitle>
          <SheetDescription className="line-clamp-1 text-xs">{reel.title}</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3" aria-live="polite">
          {query.isLoading ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />Loading comments…</p>
          ) : query.isError ? (
            <div className="py-6 text-sm">
              <p className="text-muted-foreground">{errMsg(query.error)}</p>
              <Button type="button" variant="outline" size="sm" className="mt-3 min-h-10" onClick={() => void query.refetch()}>Try again</Button>
            </div>
          ) : comments.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-center" data-testid="reel-comments-empty">
              <MessageCircle aria-hidden className="h-10 w-10 text-muted-foreground/60" />
              <p className="mt-3 font-semibold text-primary">No comments yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Start the conversation. Share what you learned or ask a question.</p>
            </div>
          ) : (
            <ul className="space-y-4">
              {comments.map((comment) => (
                <li key={comment.id} className="flex gap-3" data-testid={`reel-comment-${comment.id}`}>
                  <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${toneOf(comment.authorName)}`}>{initialsOf(comment.authorName)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="font-semibold text-primary">{comment.mine ? 'You' : comment.authorName}</span>
                      {comment.authorIsTeam && <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">Adhyayaan team</span>}
                      <time dateTime={comment.createdAt} className="text-muted-foreground">{timeAgo(comment.createdAt)}</time>
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-6 text-foreground/90">{comment.body}</p>
                  </div>
                  {comment.canDelete && (
                    <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      onClick={() => void remove(comment)} disabled={removing === comment.id} aria-label={comment.mine ? 'Delete your comment' : `Remove comment by ${comment.authorName}`} data-testid={`button-delete-reel-comment-${comment.id}`}>
                      {removing === comment.id ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {query.hasNextPage && (
            <Button type="button" variant="ghost" size="sm" className="mt-4 min-h-10 w-full text-accent" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage} data-testid="button-more-reel-comments">
              {query.isFetchingNextPage && <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />}Show more comments
            </Button>
          )}
        </div>

        <form className="border-t border-border bg-card px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3" onSubmit={(e) => { e.preventDefault(); void post(); }}>
          <div className="flex items-end gap-2">
            <label htmlFor={`reel-comment-input-${reel.id}`} className="sr-only">Add a comment</label>
            <textarea
              id={`reel-comment-input-${reel.id}`}
              ref={input}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void post(); } }}
              placeholder="Add a comment…"
              maxLength={MAX + 200}
              disabled={posting}
              aria-invalid={tooLong}
              aria-describedby={`reel-comment-help-${reel.id}`}
              className="min-h-11 flex-1 resize-none rounded-2xl border border-input bg-background px-4 py-2.5 text-sm leading-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              data-testid="input-reel-comment"
            />
            <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full bg-accent text-accent-foreground hover:bg-accent/90" disabled={!draft.trim() || tooLong || posting} aria-label="Post comment" data-testid="button-post-reel-comment">
              {posting ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <SendHorizontal className="h-5 w-5" />}
            </Button>
          </div>
          <p id={`reel-comment-help-${reel.id}`} className={`mt-1.5 flex justify-between gap-3 px-1 text-[11px] ${tooLong ? 'text-destructive' : 'text-muted-foreground'}`}>
            <span>Be kind and helpful. Other students can see your comment.</span>
            {draft.length > MAX - 100 && <span className="shrink-0 tabular-nums">{draft.trim().length}/{MAX}</span>}
          </p>
        </form>
      </SheetContent>
    </Sheet>
  );
}
