import { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Bot, CalendarClock, ExternalLink, Landmark, Pencil, Plus, Radar, Send, Users } from 'lucide-react-native';
import {
  getListSuperadminJobhuntNoticesQueryKey, useBulkPublishSuperadminJobhuntNotices, useListSuperadminJobhuntNotices, useVerifySuperadminJobhuntNotice,
  type ListSuperadminJobhuntNoticesVerificationState, type SuperadminJobNotice,
} from '@workspace/api-client-react';
import { errMsg, formatIndiaDate, plural, toDateKey } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, inkShadow, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Field } from '../../../src/ui/Input';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { AdminHero, Badge, FilterBar, IconTile, Notice, Pager, Section } from '../../../src/components/superadmin/Parts';
import { NOTICE_TONE } from '../../../src/components/superadmin/tones';
import { Sheet } from '../../../src/components/games/Kit';

// Port of SuperadminJobHuntPage (superadmin-jobhunt.tsx): review, verify and reject notices, create and edit them,
// and publish every verified notice at once.

const FILTERS: { id: ListSuperadminJobhuntNoticesVerificationState; label: string }[] = [
  { id: 'pending', label: 'Pending' }, { id: 'verified', label: 'Verified' }, { id: 'indexed', label: 'Indexed' }, { id: 'rejected', label: 'Rejected' }, { id: 'all', label: 'All' },
];
const cap = (v: string) => v.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function Meta({ icon: Icon, text }: { icon: typeof Landmark; text: string }) {
  return <View style={s.metaRow}><Icon size={14} color={colors.mutedForeground} /><T style={s.meta} numberOfLines={2}>{text}</T></View>;
}

export default function SuperadminJobHunt() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [state, setState] = useState<ListSuperadminJobhuntNoticesVerificationState>('pending');
  const [page, setPage] = useState(1);
  const [reviewing, setReviewing] = useState<SuperadminJobNotice | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const params = { search: search || undefined, verificationState: state, page };
  const directory = useListSuperadminJobhuntNotices(params, { query: { enabled: !!user?.isSuperadmin, queryKey: getListSuperadminJobhuntNoticesQueryKey(params), placeholderData: (previous) => previous } });
  const verify = useVerifySuperadminJobhuntNotice();
  const bulkPublish = useBulkPublishSuperadminJobhuntNotices();

  const publishAll = () => {
    Alert.alert(
      'Publish all verified notices?',
      'Students will see every verified notice in this view. Check that each one matches its official source first.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Publish',
          onPress: async () => {
            setBulkBusy(true);
            setNotice(null);
            try {
              const r = await bulkPublish.mutateAsync({ data: { allMatching: true, verificationState: 'verified', search: search || undefined } });
              await directory.refetch();
              setNotice({ tone: 'ok', text: `Published ${plural(r.publishedCount, 'notice')}${r.skippedCount ? `, skipped ${r.skippedCount}` : ''}.` });
            } catch (e) {
              setNotice({ tone: 'error', text: `Could not publish. ${errMsg(e)}` });
            } finally {
              setBulkBusy(false);
            }
          },
        },
      ],
    );
  };

  const closeReview = () => { setReviewing(null); setNote(''); setNoteError(''); };

  const submit = async (verificationState: 'verified' | 'rejected') => {
    const target = reviewing;
    if (!target) return;
    const text = note.trim();
    if (verificationState === 'rejected' && !text) return setNoteError('Say why this notice is rejected.');
    if (verificationState === 'verified' && target.sourceId) {
      // Auto-indexed notices need a human to confirm the official source and extracted details first.
      return Alert.alert('Publish this notice?', 'Confirm that you checked the official notice and the extracted details against it.', [
        { text: 'Not yet', style: 'cancel' },
        { text: 'I checked it', onPress: () => send(target, verificationState, text, true) },
      ]);
    }
    await send(target, verificationState, text, false);
  };

  const send = async (target: SuperadminJobNotice, verificationState: 'verified' | 'rejected', text: string, confirmAutoIndexed: boolean) => {
    setBusy(true);
    setNotice(null);
    try {
      await verify.mutateAsync({ id: target.id, data: { verificationState, note: text, ...(confirmAutoIndexed ? { confirmAutoIndexed: true } : {}) } });
      await qc.invalidateQueries({ queryKey: getListSuperadminJobhuntNoticesQueryKey() });
      setNotice({ tone: 'ok', text: verificationState === 'verified' ? `“${target.title}” is verified.` : `“${target.title}” is rejected.` });
      closeReview();
    } catch (error) {
      setNotice({ tone: 'error', text: `The notice could not be saved. ${errMsg(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const d = directory.data;
  const pages = d ? Math.max(1, Math.ceil(d.matchCount / Math.max(1, d.pageSize))) : 1;

  return (
    <Screen onRefresh={() => directory.refetch()} refreshing={directory.isRefetching}>
      <BackLink label="Back" fallback={'/superadmin' as never} />
      <AdminHero kicker="JobHunt" title="JobHunt catalogue" sub="Official recruitment notices. Students see a notice only after someone checks it against the source.">
        <Button variant="accent" icon={Plus} onPress={() => router.push('/superadmin/jobhunt/notice' as never)}>New notice</Button>
        <Button variant="secondary" icon={Radar} onPress={() => router.push('/superadmin/jobhunt/sources' as never)}>Sources</Button>
      </AdminHero>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <Section kicker="Review" title="Notices" count={d ? d.matchCount : undefined}>
        <FilterBar
          search={search} onSearch={(v) => { setSearch(v); setPage(1); }} placeholder="Title, authority or sector" searchLabel="Search notices"
          value={state} options={FILTERS} onChange={(v) => { setState(v); setPage(1); }} filterLabel="Verification"
        />
        {state === 'verified' && d && d.matchCount > 0 ? (
          <View style={s.bulk}>
            <View style={s.flex}>
              <T style={s.bulkTitle}>{plural(d.matchCount, 'verified notice')} ready</T>
              <T style={s.meta}>Publish them all at once after a final check.</T>
            </View>
            <Button size="sm" icon={Send} loading={bulkBusy} disabled={bulkBusy} onPress={publishAll}>Publish all</Button>
          </View>
        ) : null}

        {directory.isError && !d ? <ErrorPanel error={directory.error} onRetry={() => directory.refetch()} />
          : !d ? <CardSkeletons n={3} height={170} />
            : d.notices.length === 0 ? <Empty title="No notices here" body="Try another filter or search." />
              : <View style={{ gap: space.md, opacity: directory.isFetching ? 0.6 : 1 }}>
                {d.notices.map((n) => (
                  <View key={n.id} style={s.card} accessibilityLabel={`${n.title}, ${n.verificationState}`}>
                    <View style={s.badges}>
                      <Badge text={cap(n.verificationState)} tone={NOTICE_TONE[n.verificationState] ?? 'neutral'} />
                      <Badge text={cap(n.lifecycle)} tone="neutral" />
                      {n.sourceId ? <Badge text="Auto-indexed" tone="plum" icon={Bot} /> : null}
                    </View>
                    <T style={s.title} numberOfLines={3}>{n.title}</T>
                    <View style={s.metas}>
                      <Meta icon={Landmark} text={`${n.authority}${n.state ? ` · ${n.state}` : ''} · ${n.governmentLevel}`} />
                      <Meta icon={CalendarClock} text={n.closeDate ? `Closes ${formatIndiaDate(toDateKey(n.closeDate), true)}` : 'No closing date'} />
                      <Meta icon={Users} text={`${plural(n.posts.length, 'post')} · ${n.sector}`} />
                    </View>
                    {n.verificationNote ? <T style={s.note} numberOfLines={3}>“{n.verificationNote}”</T> : null}
                    <View style={s.actions}>
                      <Button variant="ghost" size="sm" icon={ExternalLink} onPress={() => Linking.openURL(n.officialNoticeUrl)} label={`Open the official notice for ${n.title}`}>Source</Button>
                      <Button variant="ghost" size="sm" icon={Pencil} onPress={() => router.push({ pathname: '/superadmin/jobhunt/notice', params: { id: n.id } } as never)} label={`Edit ${n.title}`}>Edit</Button>
                      <View style={s.flex} />
                      <Button size="sm" onPress={() => { setReviewing(n); setNoteError(''); setNote(n.verificationNote ?? ''); }} label={`Review ${n.title}`}>Review</Button>
                    </View>
                  </View>
                ))}
                <Pager page={d.page} pages={pages} onPage={setPage} busy={directory.isFetching} />
              </View>}
      </Section>

      <Sheet open={!!reviewing} onClose={closeReview}>
        <View style={s.sheetHead}>
          <IconTile icon={Landmark} tone="navy" size={40} />
          <View style={s.flex}>
            <T variant="h3">{reviewing?.title ?? 'Review'}</T>
            <T style={s.meta}>{reviewing?.authority}</T>
          </View>
        </View>
        <T variant="small">Open the official notice and compare the dates, posts and eligibility before you verify. Students see verified notices.</T>
        {reviewing ? <Button variant="outline" size="sm" icon={ExternalLink} onPress={() => Linking.openURL(reviewing.officialNoticeUrl)} style={s.alignStart}>Open the official notice</Button> : null}
        <Field label="Review note" hint="Required when rejecting. Kept with the notice." value={note} onChangeText={(v) => { setNote(v.slice(0, 500)); setNoteError(''); }} multiline maxLength={500} error={noteError} />
        <Button disabled={busy} loading={busy} onPress={() => submit('verified')}>Verify and publish</Button>
        <Button variant="destructive" disabled={busy} onPress={() => submit('rejected')}>Reject</Button>
        <Button variant="ghost" disabled={busy} onPress={closeReview}>Cancel</Button>
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  alignStart: { alignSelf: 'flex-start' },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.sm, ...inkShadow },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  title: { fontFamily: fonts.black, fontSize: 16, lineHeight: 22, color: colors.foreground },
  metas: { gap: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  meta: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  note: { fontSize: 13, lineHeight: 18, fontStyle: 'italic', color: colors.foreground, backgroundColor: colors.secondary, borderRadius: radius.md, padding: space.sm },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.input, paddingTop: space.sm, marginTop: space.xs },
  bulk: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.ledgerSoft, borderWidth: 1, borderColor: 'rgba(44,109,106,0.3)', borderRadius: radius.card, padding: space.md },
  bulkTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.ledger },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
