import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, Eye, EyeOff, Heart, MessageCircle, PenLine } from 'lucide-react';
import { getGetSuperadminReelAnalyticsQueryKey, getListReelsQueryKey, getListSuperadminReelsQueryKey, useListSuperadminReels, useUpdateSuperadminReel, type Reel } from '@workspace/api-client-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CardSkeletons, Empty, ErrorPanel, PageHeader } from '@/components/app/bits';
import { UploadReelDialog } from '@/components/reels/upload-reel-dialog';
import { EditReelDialog } from '@/components/reels/edit-reel-dialog';
import { ReelAnalytics } from '@/components/reels/reel-analytics';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/hooks/use-toast';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { apiAsset } from '@/lib/reels-asset';
import { formatCount, formatReelDuration, hashtagText, reelLanguageLabel } from '@/lib/reels';

export default function SuperadminReelsPage() {
  useTitle('Reels');
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Reel | null>(null);
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const list = useListSuperadminReels({ page }, { query: { enabled: allowed, queryKey: getListSuperadminReelsQueryKey({ page }) } });
  const update = useUpdateSuperadminReel();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: getListSuperadminReelsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getListReelsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetSuperadminReelAnalyticsQueryKey() });
  };
  // Reels are never deleted: hiding takes one off the students' feed and keeps it here, ready to show again.
  const setHidden = async (reel: Reel, hidden: boolean) => {
    try {
      await update.mutateAsync({ id: reel.id, data: { hidden } });
      refresh();
      toast({ title: hidden ? 'Reel hidden' : 'Reel visible again', description: hidden ? `Students no longer see “${reel.title}”.` : `Students can watch “${reel.title}” again.` });
    } catch (err) {
      toast({ title: hidden ? 'Could not hide the reel' : 'Could not show the reel', description: errMsg(err), variant: 'destructive' });
    }
  };

  if (authLoading) return <CardSkeletons n={3} h="h-24" />;
  if (!allowed) return <Empty title="Superadmin access required" body="Only a Superadmin can manage Reels." />;

  return (
    <div>
      <PageHeader kicker="Superadmin" title="Reels" sub="Short learning videos students see in Reels. Upload new ones, link them to a lesson or practice set, and see which ones students finish. Hidden reels stay here and can be shown again.">
        <UploadReelDialog onDone={refresh} />
      </PageHeader>
      <Tabs defaultValue="manage">
        <TabsList className="mb-4">
          <TabsTrigger value="manage" className="min-h-10 px-4" data-testid="tab-reels-manage">Manage</TabsTrigger>
          <TabsTrigger value="analytics" className="min-h-10 px-4" data-testid="tab-reels-analytics">Analytics</TabsTrigger>
        </TabsList>
        <TabsContent value="analytics"><ReelAnalytics /></TabsContent>
        <TabsContent value="manage">
      {list.isLoading ? <CardSkeletons n={3} h="h-24" />
        : list.isError ? <ErrorPanel error={list.error} onRetry={() => void list.refetch()} />
        : !list.data?.reels.length ? <Empty title="No reels yet" body="Upload the first reel. Students will see it in Reels straight away." />
        : (
          <>
            <ul className="grid gap-3" data-testid="superadmin-reels">
              {list.data.reels.map((reel) => (
                <li key={reel.id} className={`ink-card flex items-center gap-4 p-3 ${reel.hidden ? 'bg-muted/60' : ''}`}>
                  <button type="button" className="h-24 w-[54px] flex-none overflow-hidden rounded-md bg-primary disabled:cursor-default" onClick={() => setPreview(reel)} disabled={!reel.hasVideo} aria-label={`Preview ${reel.title}`}>
                    {reel.posterUrl && <img src={apiAsset(reel.posterUrl)} alt="" className={`h-full w-full object-cover ${reel.hidden ? 'opacity-40 grayscale' : ''}`} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-primary">{reel.title}</p>
                    <p className="truncate text-sm text-muted-foreground">{hashtagText(reel.hashtags)}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                      {reel.hidden && <Badge variant="secondary"><EyeOff className="mr-1 h-3 w-3" aria-hidden="true" />Hidden from students</Badge>}
                      <Badge variant="outline">{reelLanguageLabel(reel.language)}</Badge>
                      <Badge variant="outline">{reel.category === 'educational' ? 'Educational' : 'Motivational'}</Badge>
                      {reel.linkedResource && (
                        <Badge variant="outline" className="max-w-full gap-1" title={`Leads to ${reel.linkedResource.title}`}>
                          {reel.linkedResource.type === 'lesson' ? <BookOpen className="h-3 w-3 flex-none" aria-hidden="true" /> : <PenLine className="h-3 w-3 flex-none" aria-hidden="true" />}
                          <span className="truncate"><span className="sr-only">Leads to </span>{reel.linkedResource.title}</span>
                        </Badge>
                      )}
                      <Badge variant="outline">{reel.source === 'ai' ? 'AI' : reel.source === 'seed' ? 'Starter' : 'Uploaded'}</Badge>
                      {reel.hasVideo ? <Badge variant="outline">{formatReelDuration(reel.durationSeconds)}</Badge> : <Badge variant="destructive">Video missing</Badge>}
                      <span className="inline-flex items-center gap-1 self-center text-muted-foreground" data-testid={`text-reel-stats-${reel.id}`}>
                        <Heart className="h-3.5 w-3.5" aria-hidden="true" />{formatCount(reel.likeCount)}<span className="sr-only"> likes,</span>
                        <MessageCircle className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />{formatCount(reel.commentCount)}<span className="sr-only"> comments</span>
                      </span>
                      <span className="self-center text-muted-foreground">{new Date(reel.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span>
                    </div>
                  </div>
                  <div className="flex flex-none flex-col gap-2 sm:flex-row">
                  <EditReelDialog reel={reel} onDone={refresh} />
                  <Button type="button" variant="outline" size="sm" className="min-h-11 flex-none" onClick={() => void setHidden(reel, !reel.hidden)} disabled={update.isPending && update.variables?.id === reel.id} aria-label={`${reel.hidden ? 'Show' : 'Hide'} ${reel.title}`} data-testid={`button-${reel.hidden ? 'show' : 'hide'}-reel-${reel.id}`}>
                    {reel.hidden ? <Eye className="h-4 w-4" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
                    <span className="ml-1.5">{reel.hidden ? 'Show' : 'Hide'}</span>
                  </Button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-between">
              <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</Button>
              <Button variant="outline" disabled={!list.data.nextPage} onClick={() => setPage(page + 1)}>Older</Button>
            </div>
          </>
        )}
        </TabsContent>
      </Tabs>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{preview?.title}</DialogTitle>
            <DialogDescription>
              {preview && `${reelLanguageLabel(preview.language)} · ${formatReelDuration(preview.durationSeconds)}`}
              {preview?.hidden && ' · Students can’t see this reel. Show it to put it back in their feed.'}
            </DialogDescription>
          </DialogHeader>
          {preview?.videoUrl && (
            <div className="relative">
              <video src={apiAsset(preview.videoUrl)} poster={preview.posterUrl ? apiAsset(preview.posterUrl) : undefined} controls playsInline className="aspect-[9/16] w-full rounded-lg bg-primary" />
              {/* Positioned on a wrapper: Badge's hover-elevate class forces position: relative. */}
              {preview.hidden && (
                <span className="pointer-events-none absolute left-2 top-2">
                  <Badge className="border-transparent bg-black/70 text-white shadow" data-testid="badge-preview-hidden">
                    <EyeOff className="mr-1 h-3 w-3" aria-hidden="true" />Hidden from students
                  </Badge>
                </span>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}
