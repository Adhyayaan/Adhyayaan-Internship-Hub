import { useState } from 'react';
import { Alert, Image, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Clapperboard, Eye, EyeOff, Heart, MessageCircle } from 'lucide-react-native';
import { getListSuperadminReelsQueryKey, useListSuperadminReels, useUpdateSuperadminReel, type Reel } from '@workspace/api-client-react';
import { errMsg, formatCount, formatReelDuration, reelLanguageLabel } from '../../src/shared';
import { useAuth } from '../../src/lib/auth';
import { apiUrl, authHeaders } from '../../src/lib/api';
import { colors, fonts, inkShadow, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { T } from '../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../../src/ui/bits';
import { Screen } from '../../src/ui/Screen';
import { AdminHero, Badge, Notice, Pager, Section } from '../../src/components/superadmin/Parts';

// Port of SuperadminReelsPage (superadmin-reels.tsx): the library, with hide and show. Uploading, editing and the
// reel analytics dashboard stay on the website for now.

function ReelTile({ reel, busy, disabled, onToggle }: { reel: Reel; busy: boolean; disabled: boolean; onToggle: () => void }) {
  return (
    <View style={s.tile} accessibilityLabel={`${reel.title}, ${reel.hidden ? 'hidden' : 'visible'}`}>
      <View style={s.poster}>
        {reel.posterUrl
          ? <Image source={{ uri: apiUrl(reel.posterUrl), headers: authHeaders() }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
          : <View style={s.noPoster}><Clapperboard size={28} color="rgba(252,249,243,0.7)" /></View>}
        {reel.hidden ? <View style={s.dim} /> : null}
        <View style={s.topLeft}><Badge text={reel.hidden ? 'Hidden' : 'Visible'} tone={reel.hidden ? 'coral' : 'teal'} icon={reel.hidden ? EyeOff : Eye} /></View>
        <View style={s.duration}><T style={s.durationText}>{formatReelDuration(reel.durationSeconds)}</T></View>
      </View>
      <View style={s.body}>
        <T style={s.title} numberOfLines={2}>{reel.title}</T>
        <T style={s.meta} numberOfLines={1}>{reelLanguageLabel(reel.language)}{reel.hasVideo ? '' : ' · no video yet'}</T>
        <View style={s.stats}>
          <Heart size={13} color={colors.mutedForeground} /><T style={s.meta}>{formatCount(reel.likeCount)}</T>
          <MessageCircle size={13} color={colors.mutedForeground} /><T style={s.meta}>{formatCount(reel.commentCount)}</T>
        </View>
        <Button variant={reel.hidden ? 'default' : 'outline'} size="sm" icon={reel.hidden ? Eye : EyeOff} loading={busy} disabled={disabled} onPress={onToggle}
          label={reel.hidden ? `Show ${reel.title} to students` : `Hide ${reel.title} from students`}>
          {reel.hidden ? 'Show' : 'Hide'}
        </Button>
      </View>
    </View>
  );
}

export default function SuperadminReels() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const list = useListSuperadminReels({ page }, { query: { enabled: !!user?.isSuperadmin, queryKey: getListSuperadminReelsQueryKey({ page }), placeholderData: (previous) => previous } });
  const update = useUpdateSuperadminReel();

  const save = async (reel: Reel, hidden: boolean) => {
    setSavingId(reel.id);
    setNotice(null);
    try {
      await update.mutateAsync({ id: reel.id, data: { hidden } });
      await qc.invalidateQueries({ queryKey: getListSuperadminReelsQueryKey() });
      setNotice({ tone: 'ok', text: hidden ? `“${reel.title}” is hidden from students.` : `“${reel.title}” is visible to students.` });
    } catch (error) {
      setNotice({ tone: 'error', text: `The reel could not be updated. ${errMsg(error)}` });
    } finally {
      setSavingId(null);
    }
  };

  const toggle = (reel: Reel) => {
    if (reel.hidden) return void save(reel, false);
    Alert.alert('Hide this reel?', `“${reel.title}” leaves students’ feeds. You can show it again later.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Hide', style: 'destructive', onPress: () => void save(reel, true) },
    ]);
  };

  const data = list.data;
  return (
    <Screen onRefresh={() => list.refetch()} refreshing={list.isRefetching}>
      <BackLink label="Back" fallback={'/superadmin' as never} />
      <AdminHero kicker="Content" title="Reels" sub="Short lessons in students’ feeds. Hide a reel to take it out; hidden reels stay here." />
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <Section kicker="Library" title={page > 1 ? `Reels · page ${page}` : 'Reels'} count={data ? data.reels.length : undefined}>
        {list.isError && !data ? <ErrorPanel error={list.error} onRetry={() => list.refetch()} />
          : !data ? <CardSkeletons n={2} height={260} />
            : data.reels.length === 0 ? <Empty title={page > 1 ? 'No more reels' : 'No reels yet'} body="Reels added on the website appear here." />
              : <View style={{ opacity: list.isFetching ? 0.6 : 1, gap: space.md }}>
                <View style={s.grid}>
                  {data.reels.map((reel) => <ReelTile key={reel.id} reel={reel} busy={savingId === reel.id} disabled={!!savingId} onToggle={() => toggle(reel)} />)}
                </View>
                <Pager page={page} pages={data.nextPage ? page + 1 : page} onPage={setPage} busy={list.isFetching} />
              </View>}
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md },
  tile: { width: '47.5%', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden', ...inkShadow },
  poster: { aspectRatio: 4 / 5, backgroundColor: colors.primary },
  noPoster: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(22,27,59,0.45)' },
  topLeft: { position: 'absolute', top: 8, left: 8 },
  duration: { position: 'absolute', right: 8, bottom: 8, backgroundColor: 'rgba(22,27,59,0.75)', borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  durationText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primaryForeground },
  body: { padding: space.md, gap: 6 },
  title: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.foreground },
  meta: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
