import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, FileText, Link2, Trash2, Users } from 'lucide-react-native';
import {
  getListSuperadminJobhuntNoticesQueryKey, useCreateSuperadminJobhuntNotice, useUpdateSuperadminJobhuntNotice,
  type SuperadminJobNoticeDirectory, type SuperadminJobNotice,
} from '@workspace/api-client-react';
import { errMsg } from '../../../src/shared';
import { colors, fonts, inkShadow, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Field } from '../../../src/ui/Input';
import { PickerField } from '../../../src/ui/PickerField';
import { T } from '../../../src/ui/Text';
import { BackLink, ErrorPanel, PageHeader } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { GPanel } from '../../../src/components/guide/Parts';
import { Notice, Section } from '../../../src/components/superadmin/Parts';
import {
  CATEGORY_CODES, LIFECYCLES, QUALIFICATION_LEVELS, emptyNotice, emptyPost, noticeToForm, toNoticeInput, type NoticeForm, type PostForm,
} from '../../../src/components/superadmin/jobhunt-form';

// Create or edit a JobHunt notice, with its posts. Port of the notice form in superadmin-jobhunt.tsx.

function Choice({ label, options, value, onChange, multi = false }: { label: string; options: readonly string[]; value: string | string[]; onChange: (v: string) => void; multi?: boolean }) {
  const selected = (o: string) => (Array.isArray(value) ? value.includes(o) : value === o);
  return (
    <View style={s.block}>
      <T variant="label">{label}</T>
      <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = selected(o);
          return (
            <Button key={o} size="sm" variant={on ? 'default' : 'outline'} onPress={() => onChange(o)} label={`${o}, ${on ? 'selected' : 'not selected'}`}>
              {o.replace(/_/g, ' ')}
            </Button>
          );
        })}
      </View>
      {multi ? <T variant="small">Tap to select more than one.</T> : null}
    </View>
  );
}

export default function NoticeEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const qc = useQueryClient();
  // The notice is read from the directory the list already loaded, so the form opens without another request.
  const existing = useMemo<SuperadminJobNotice | null>(() => {
    if (!id) return null;
    for (const [, data] of qc.getQueriesData<SuperadminJobNoticeDirectory>({ queryKey: getListSuperadminJobhuntNoticesQueryKey() })) {
      const hit = data?.notices.find((n) => n.id === id);
      if (hit) return hit;
    }
    return null;
  }, [id, qc]);
  const [form, setForm] = useState<NoticeForm>(() => (existing ? noticeToForm(existing) : emptyNotice()));
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const create = useCreateSuperadminJobhuntNotice();
  const update = useUpdateSuperadminJobhuntNotice();

  if (id && !existing) {
    return (
      <Screen>
        <BackLink label="JobHunt catalogue" fallback={'/superadmin/jobhunt' as never} />
        <PageHeader kicker="JobHunt" title="Edit notice" />
        <ErrorPanel error={new Error('Open this notice from the JobHunt list again, then choose Edit.')} onRetry={() => router.replace('/superadmin/jobhunt' as never)} />
      </Screen>
    );
  }

  const set = <K extends keyof NoticeForm>(key: K, value: NoticeForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setPost = (index: number, patch: Partial<PostForm>) => setForm((f) => ({ ...f, posts: f.posts.map((p, i) => (i === index ? { ...p, ...patch } : p)) }));
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = async () => {
    setError('');
    setMessage('');
    let data;
    try {
      data = toNoticeInput(form);
    } catch (e) {
      setError(errMsg(e));
      return;
    }
    setBusy(true);
    try {
      if (existing) await update.mutateAsync({ id: existing.id, data });
      else await create.mutateAsync({ data });
      await qc.invalidateQueries({ queryKey: getListSuperadminJobhuntNoticesQueryKey() });
      router.replace('/superadmin/jobhunt' as never);
    } catch (e) {
      setError(`The notice could not be saved. ${errMsg(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <BackLink label="JobHunt catalogue" fallback={'/superadmin/jobhunt' as never} />
      <PageHeader kicker="JobHunt" title={existing ? 'Edit notice' : 'New notice'} sub="Check every field against the official notice. Students see it once it is verified." />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="ok">{message}</Notice> : null}

      <GPanel kicker="Step 1" title="The notice" icon={FileText}>
        <Field label="Title" value={form.title} onChangeText={(v) => set('title', v)} maxLength={200} />
        <Field label="Official number" hint="Optional, as printed on the notice." value={form.officialNumber} onChangeText={(v) => set('officialNumber', v)} maxLength={120} />
        <Field label="Authority" value={form.authority} onChangeText={(v) => set('authority', v)} maxLength={160} />
        <Field label="Department" value={form.department} onChangeText={(v) => set('department', v)} maxLength={160} />
        <Choice label="Government level" options={['Central', 'State', 'Union Territory']} value={form.governmentLevel} onChange={(v) => set('governmentLevel', v === form.governmentLevel ? form.governmentLevel : v.replace(' ', '_'))} />
        <Field label="State" value={form.state} onChangeText={(v) => set('state', v)} maxLength={80} />
        <Field label="Sector" value={form.sector} onChangeText={(v) => set('sector', v)} maxLength={100} />
        <Choice label="Lifecycle" options={LIFECYCLES} value={form.lifecycle} onChange={(v) => set('lifecycle', v as NoticeForm['lifecycle'])} />
      </GPanel>

      <GPanel kicker="Step 2" title="Dates and fee" icon={CalendarClock}>
        <PickerField label="Published on" mode="date" value={form.publishedAt} onChange={(v) => set('publishedAt', v)} />
        <PickerField label="Applications open" mode="date" value={form.openDate} onChange={(v) => set('openDate', v)} />
        <PickerField label="Applications close" mode="date" value={form.closeDate} onChange={(v) => set('closeDate', v)} />
        <Field label="Application fee (₹)" value={form.applicationFee} onChangeText={(v) => set('applicationFee', v)} keyboardType="numeric" />
      </GPanel>

      <GPanel kicker="Step 3" title="Official links" icon={Link2}>
        <Field label="Official notice link" hint="Must start with https://" value={form.officialNoticeUrl} onChangeText={(v) => set('officialNoticeUrl', v)} autoCapitalize="none" keyboardType="url" />
        <Field label="Application link" hint="Optional. Must start with https://" value={form.applicationUrl} onChangeText={(v) => set('applicationUrl', v)} autoCapitalize="none" keyboardType="url" />
      </GPanel>

      <Section kicker="Step 4" title="Posts" count={form.posts.length} />
      {form.posts.map((p, i) => (
        <View key={p.id ?? `new-${i}`} style={s.post} accessibilityLabel={`Post ${i + 1}`}>
          <View style={s.postHead}>
            <View style={s.num}><T style={s.numText}>{i + 1}</T></View>
            <T style={[s.flex, s.postTitle]} numberOfLines={1}>{p.title.trim() || 'New post'}</T>
            {form.posts.length > 1 ? (
              <Button size="sm" variant="ghost" icon={Trash2} label={`Remove post ${i + 1}`} onPress={() => set('posts', form.posts.filter((_, j) => j !== i))}>Remove</Button>
            ) : null}
          </View>
          <Field label="Post title" value={p.title} onChangeText={(v) => setPost(i, { title: v })} maxLength={200} />
          <Field label="Post code" value={p.postCode} onChangeText={(v) => setPost(i, { postCode: v })} maxLength={80} />
          <Field label="Vacancies" value={p.vacancies} onChangeText={(v) => setPost(i, { vacancies: v })} keyboardType="numeric" />
          <Field label="Employment type" value={p.employmentType} onChangeText={(v) => setPost(i, { employmentType: v })} maxLength={80} />
          <Field label="Pay range" value={p.payRange} onChangeText={(v) => setPost(i, { payRange: v })} maxLength={120} />
          <Field label="Locations" hint="Separate with commas" value={p.locations} onChangeText={(v) => setPost(i, { locations: v })} />
          <Choice multi label="Job categories" options={CATEGORY_CODES} value={p.categories} onChange={(v) => setPost(i, { categories: toggle(p.categories, v) })} />
          <Choice multi label="Required qualifications" options={QUALIFICATION_LEVELS} value={p.levels} onChange={(v) => setPost(i, { levels: toggle(p.levels, v) })} />
          <Field label="Qualification summary" value={p.qualificationSummary} onChangeText={(v) => setPost(i, { qualificationSummary: v })} multiline maxLength={1000} />
          <Field label="Required subjects" hint="Separate with commas" value={p.subjects} onChangeText={(v) => setPost(i, { subjects: v })} />
          <Field label="Minimum percentage" value={p.minimumPercentage} onChangeText={(v) => setPost(i, { minimumPercentage: v })} keyboardType="numeric" />
          <Button variant={p.allowsPursuing ? 'secondary' : 'outline'} size="sm" onPress={() => setPost(i, { allowsPursuing: !p.allowsPursuing })} style={s.alignStart}>
            {p.allowsPursuing ? 'Candidates still in their final year may apply' : 'Only candidates who already hold the qualification may apply'}
          </Button>
          <Field label="Minimum age" value={p.minimumAge} onChangeText={(v) => setPost(i, { minimumAge: v })} keyboardType="numeric" />
          <Field label="Maximum age" value={p.maximumAge} onChangeText={(v) => setPost(i, { maximumAge: v })} keyboardType="numeric" />
          <PickerField label="Age cut-off date" mode="date" value={p.ageCutoffDate} onChange={(v) => setPost(i, { ageCutoffDate: v })} />
          <Field label="Selection stages" hint="Separate with commas, for example written test, interview" value={p.stages} onChangeText={(v) => setPost(i, { stages: v })} />
          <Field label="Description" value={p.description} onChangeText={(v) => setPost(i, { description: v })} multiline maxLength={4000} />
        </View>
      ))}
      <Button variant="outline" icon={Users} onPress={() => set('posts', [...form.posts, emptyPost()])}>Add another post</Button>

      <View style={s.footer}>
        <Button loading={busy} disabled={busy} onPress={save}>{existing ? 'Save changes' : 'Create notice'}</Button>
        <Button variant="ghost" onPress={() => router.back()} disabled={busy}>Cancel</Button>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  post: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.md, ...inkShadow },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.input },
  postTitle: { fontFamily: fonts.black, fontSize: 15, color: colors.foreground },
  num: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.black, fontSize: 13, color: colors.accentForeground },
  alignStart: { alignSelf: 'flex-start' },
  footer: { gap: space.sm, marginTop: space.lg, marginBottom: space.xl },
});
