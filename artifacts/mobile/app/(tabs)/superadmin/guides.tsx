import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, KeyRound, Network, UserRoundPlus, UserRoundX } from 'lucide-react-native';
import {
  getListSuperadminGuidesQueryKey, useCreateSuperadminGuide, useListCourses, useListSuperadminGuides, useResetSuperadminGuidePassword,
  type ListSuperadminGuidesAvailability, type SuperadminGuideOverview,
} from '@workspace/api-client-react';
import { errMsg, plural } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, inkShadow, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Field } from '../../../src/ui/Input';
import { T } from '../../../src/ui/Text';
import { CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { Avatar, CheckRow, Fill, StatRow } from '../../../src/components/guide/Parts';
import { Sheet } from '../../../src/components/games/Kit';
import { AdminHero, Badge, CredentialCard, FilterBar, ListPanel, Notice, Pager, Section } from '../../../src/components/superadmin/Parts';
import { num, share } from '../../../src/components/superadmin/format';

// Port of SuperadminGuidesPage (superadmin-guides.tsx) and the provisioning form in guide-provisioning.tsx.

const AVAILABILITY: { id: ListSuperadminGuidesAvailability; label: string }[] = [
  { id: 'all', label: 'All guides' }, { id: 'available', label: 'Available' }, { id: 'paused', label: 'Paused' },
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const blank = () => ({ name: '', email: '', courses: [] as string[], available: true });

export default function SuperadminGuides() {
  const { user } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [availability, setAvailability] = useState<ListSuperadminGuidesAvailability>('all');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(blank);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [credential, setCredential] = useState<{ name: string; email: string; password: string } | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);

  const params = { search: search || undefined, page, availability };
  const query = useListSuperadminGuides(params, { query: { enabled: allowed, queryKey: getListSuperadminGuidesQueryKey(params), placeholderData: (previous) => previous } });
  const courses = useListCourses();
  const create = useCreateSuperadminGuide();
  const reset = useResetSuperadminGuidePassword();

  const refresh = () => qc.invalidateQueries({ queryKey: getListSuperadminGuidesQueryKey() });
  const toggleCourse = (id: string) => setForm((f) => ({ ...f, courses: f.courses.includes(id) ? f.courses.filter((c) => c !== id) : [...f.courses, id] }));

  const provision = async () => {
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    if (name.length < 2) return setFormError('Enter the guide’s name.');
    if (!EMAIL.test(email)) return setFormError('Enter a valid email address.');
    if (!form.courses.length) return setFormError('Choose at least one course this guide supports.');
    setFormError('');
    setBusy(true);
    setNotice(null);
    try {
      const result = await create.mutateAsync({ data: { name, email, supportedCourseIds: form.courses, availableForAssignments: form.available } });
      setCredential({ name: result.guide.name, email: result.guide.email, password: result.temporaryPassword });
      setForm(blank());
      setAdding(false);
      await refresh();
    } catch (error) {
      setFormError(`The guide could not be added. ${errMsg(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const issuePassword = (guide: SuperadminGuideOverview) => {
    Alert.alert('Issue a new password?', `Issue a new temporary password for ${guide.name}? Their current password will stop working, all their sessions end, and they must change it at next sign-in.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Issue password',
        style: 'destructive',
        onPress: async () => {
          setCredential(null);
          setResettingId(guide.id);
          setNotice(null);
          try {
            const result = await reset.mutateAsync({ id: guide.id });
            setCredential({ name: guide.name, email: guide.email, password: result.temporaryPassword });
          } catch (error) {
            setNotice({ tone: 'error', text: `A new temporary password could not be issued. ${errMsg(error)}` });
          } finally {
            setResettingId(null);
          }
        },
      },
    ]);
  };

  const d = query.data;
  const o = d?.overview;
  const pages = d ? Math.max(1, Math.ceil(d.matchCount / Math.max(1, d.pageSize))) : 1;

  return (
    <Screen onRefresh={() => query.refetch()} refreshing={query.isRefetching}>
      <AdminHero
        kicker="Guide supply"
        title="Guide overview"
        sub="Who supports each pathway, and where learners are still waiting."
        stats={o ? [['Guides', num(o.guideCount)], ['Available', num(o.availableGuideCount)], ['No guide', num(o.unassignedActiveEnrollmentCount)]] : undefined}
      >
        <Button variant="accent" icon={UserRoundPlus} onPress={() => { setAdding(true); setFormError(''); }}>Add a guide</Button>
      </AdminHero>

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      {credential ? (
        <CredentialCard {...credential} note="Shown once. The guide must change this password at next sign-in. Share it through a secure channel." onDismiss={() => setCredential(null)} />
      ) : null}

      {query.isLoading && !o ? <CardSkeletons n={2} height={110} />
        : o?.courseCoverage.length ? (
          <Section kicker="Coverage" title="Guides per course" count={num(o.supportedCourseCount)}>
            <ListPanel>
              {o.courseCoverage.map((c) => (
                <View key={c.courseId} style={s.cover}>
                  <View style={s.coverHead}>
                    <View style={s.iconWrap}><Network size={16} color={colors.ledger} /></View>
                    <T style={s.coverTitle} numberOfLines={2}>{c.title}</T>
                    {c.unassignedActiveCount ? <Badge text={`${num(c.unassignedActiveCount)} waiting`} tone="coral" icon={UserRoundX} /> : <Badge text="Covered" tone="teal" />}
                  </View>
                  <Fill value={share(c.availableGuideCount, Math.max(1, c.guideCount))} color={colors.ledger} label={`${c.availableGuideCount} of ${c.guideCount} guides available`} />
                  <T style={s.meta}>{c.availableGuideCount} of {plural(c.guideCount, 'guide')} available · {num(c.activeEnrollmentCount)} active learners</T>
                </View>
              ))}
            </ListPanel>
          </Section>
        ) : null}

      <Section kicker="Directory" title="Guides" count={d ? num(d.matchCount) : undefined}>
        <FilterBar
          search={search} onSearch={(v) => { setSearch(v); setPage(1); }} placeholder="Name or email" searchLabel="Search guides"
          value={availability} options={AVAILABILITY} onChange={(v) => { setAvailability(v); setPage(1); }} filterLabel="Availability"
        />

        {query.isError && !d ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} />
          : !d ? <CardSkeletons n={3} height={170} />
            : d.guides.length === 0 ? <Empty title={search || availability !== 'all' ? 'No guides match' : 'No guides yet'} body="Add a guide, or try another search." />
              : <View style={{ gap: space.md, opacity: query.isFetching ? 0.6 : 1 }}>
                {d.guides.map((g) => {
                  const supported = g.courses.filter((c) => c.isSupported);
                  return (
                    <View key={g.id} style={s.card} accessibilityLabel={`${g.name}, ${g.availableForAssignments ? 'available' : 'paused'}`}>
                      <View style={s.head}>
                        <Avatar name={g.name} size={44} />
                        <View style={s.flex}>
                          <T style={s.name} numberOfLines={2}>{g.name}</T>
                          <T style={s.meta} numberOfLines={1}>{g.email}</T>
                        </View>
                        <Badge text={g.availableForAssignments ? 'Available' : 'Paused'} tone={g.availableForAssignments ? 'teal' : 'neutral'} />
                      </View>
                      <StatRow items={[['Learners', num(g.activeLearnerCount)], ['Active', num(g.activeEnrollmentCount)], ['Completed', num(g.completedEnrollmentCount)]]} />
                      {supported.length ? (
                        <View style={s.courses}>
                          {supported.map((c) => (
                            <View key={c.courseId} style={s.courseRow}>
                              <BookOpen size={14} color={colors.ledger} />
                              <T style={s.courseName} numberOfLines={1}>{c.courseTitle}</T>
                              <T style={s.courseCount}>{plural(c.activeLearnerCount, 'learner')}</T>
                            </View>
                          ))}
                        </View>
                      ) : <T style={s.meta}>No courses chosen yet.</T>}
                      <Button variant="ghost" size="sm" icon={KeyRound} loading={resettingId === g.id} disabled={!!resettingId} onPress={() => issuePassword(g)} style={s.alignStart}>
                        Issue a new password
                      </Button>
                    </View>
                  );
                })}
                <Pager page={d.page} pages={pages} onPage={setPage} busy={query.isFetching} />
              </View>}
      </Section>

      <Sheet open={adding} onClose={() => !busy && setAdding(false)}>
        <T variant="h3">Add a guide</T>
        <T variant="small">The guide signs in with a temporary password that you hand over, then chooses their own.</T>
        <Field label="Full name" value={form.name} onChangeText={(name) => setForm((f) => ({ ...f, name }))} maxLength={120} autoCapitalize="words" />
        <Field label="Email" value={form.email} onChangeText={(email) => setForm((f) => ({ ...f, email }))} maxLength={254} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <T variant="label">Courses this guide supports</T>
        {courses.data?.length ? (
          <View style={s.choices}>
            {courses.data.map((c) => (
              <CheckRow key={c.id} checked={form.courses.includes(c.id)} onToggle={() => toggleCourse(c.id)} label={c.title}>
                <T style={s.choiceText}>{c.title}</T>
                <T style={s.meta}>{c.hours}-hour pathway</T>
              </CheckRow>
            ))}
          </View>
        ) : <T variant="small">{courses.isLoading ? 'Loading courses…' : 'No courses are available yet.'}</T>}
        <CheckRow checked={form.available} onToggle={() => setForm((f) => ({ ...f, available: !f.available }))} label="Available for new learners" color={colors.ledger}>
          <T style={s.choiceText}>Available for new learners</T>
          <T style={s.meta}>Untick to add the guide as paused.</T>
        </CheckRow>
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <Button loading={busy} onPress={provision} disabled={busy}>Add guide and issue a password</Button>
        <Button variant="ghost" onPress={() => setAdding(false)} disabled={busy}>Cancel</Button>
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  alignStart: { alignSelf: 'flex-start' },
  cover: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 8 },
  coverHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  iconWrap: { width: 30, height: 30, borderRadius: 8, backgroundColor: colors.ledgerSoft, alignItems: 'center', justifyContent: 'center' },
  coverTitle: { flex: 1, minWidth: 0, fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.foreground },
  meta: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.md, ...inkShadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { fontFamily: fonts.black, fontSize: 17, lineHeight: 22, color: colors.foreground },
  courses: { gap: 6, backgroundColor: colors.background, borderRadius: radius.md, padding: space.md },
  courseRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  courseName: { flex: 1, minWidth: 0, fontFamily: fonts.bold, fontSize: 13, color: colors.foreground },
  courseCount: { fontSize: 12, color: colors.mutedForeground },
  choices: { gap: space.sm },
  choiceText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.foreground },
});
