import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { getListReelsQueryKey, getListSuperadminReelsQueryKey, useDeleteSuperadminReel, useListSuperadminReels, type Reel } from '@workspace/api-client-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CardSkeletons, Empty, ErrorPanel, PageHeader } from '@/components/app/bits';
import { UploadReelDialog } from '@/components/reels/upload-reel-dialog';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { apiAsset, formatReelDuration, hashtagText, reelLanguageLabel } from '@/lib/reels';

export default function SuperadminReelsPage() {
  useTitle('Reels');
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Reel | null>(null);
  const [toDelete, setToDelete] = useState<Reel | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const list = useListSuperadminReels({ page }, { query: { enabled: allowed, queryKey: getListSuperadminReelsQueryKey({ page }) } });
  const remove = useDeleteSuperadminReel();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: getListSuperadminReelsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getListReelsQueryKey() });
  };
  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleteError('');
    try {
      await remove.mutateAsync({ id: toDelete.id });
      setToDelete(null);
      refresh();
    } catch (err) {
      setDeleteError(errMsg(err));
    }
  };

  if (authLoading) return <CardSkeletons n={3} h="h-24" />;
  if (!allowed) return <Empty title="Superadmin access required" body="Only a Superadmin can manage Reels." />;

  return (
    <div>
      <PageHeader kicker="Superadmin" title="Reels" sub="Short learning videos students see in Reels. Upload new ones or delete old ones.">
        <UploadReelDialog onDone={refresh} />
      </PageHeader>
      {list.isLoading ? <CardSkeletons n={3} h="h-24" />
        : list.isError ? <ErrorPanel error={list.error} onRetry={() => void list.refetch()} />
        : !list.data?.reels.length ? <Empty title="No reels yet" body="Upload the first reel. Students will see it in Reels straight away." />
        : (
          <>
            <ul className="grid gap-3" data-testid="superadmin-reels">
              {list.data.reels.map((reel) => (
                <li key={reel.id} className="ink-card flex items-center gap-4 p-3">
                  <button type="button" className="h-24 w-[54px] flex-none overflow-hidden rounded-md bg-primary disabled:cursor-default" onClick={() => setPreview(reel)} disabled={!reel.hasVideo} aria-label={`Preview ${reel.title}`}>
                    {reel.posterUrl && <img src={apiAsset(reel.posterUrl)} alt="" className="h-full w-full object-cover" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-primary">{reel.title}</p>
                    <p className="truncate text-sm text-muted-foreground">{hashtagText(reel.hashtags)}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                      <Badge variant="outline">{reelLanguageLabel(reel.language)}</Badge>
                      <Badge variant="outline">{reel.category === 'educational' ? 'Educational' : 'Motivational'}</Badge>
                      <Badge variant="outline">{reel.source === 'ai' ? 'AI' : reel.source === 'seed' ? 'Starter' : 'Uploaded'}</Badge>
                      {reel.hasVideo ? <Badge variant="outline">{formatReelDuration(reel.durationSeconds)}</Badge> : <Badge variant="destructive">Video missing</Badge>}
                      <span className="self-center text-muted-foreground">{new Date(reel.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span>
                    </div>
                  </div>
                  <Button type="button" variant="outline" size="icon" onClick={() => { setDeleteError(''); setToDelete(reel); }} aria-label={`Delete ${reel.title}`} data-testid={`button-delete-reel-${reel.id}`}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-between">
              <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</Button>
              <Button variant="outline" disabled={!list.data.nextPage} onClick={() => setPage(page + 1)}>Older</Button>
            </div>
          </>
        )}

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{preview?.title}</DialogTitle>
            <DialogDescription>{preview && `${reelLanguageLabel(preview.language)} · ${formatReelDuration(preview.durationSeconds)}`}</DialogDescription>
          </DialogHeader>
          {preview?.videoUrl && <video src={apiAsset(preview.videoUrl)} poster={preview.posterUrl ? apiAsset(preview.posterUrl) : undefined} controls playsInline className="aspect-[9/16] w-full rounded-lg bg-primary" />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this reel?</AlertDialogTitle>
            <AlertDialogDescription>“{toDelete?.title}”. Students will no longer see it. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && <p className="text-sm text-destructive" role="alert">{deleteError}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); void confirmDelete(); }} disabled={remove.isPending} data-testid="button-confirm-delete-reel">Delete reel</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
