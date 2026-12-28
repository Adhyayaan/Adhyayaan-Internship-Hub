import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Pause, Play, Plus, Radar, RefreshCw } from 'lucide-react-native';
import {
  getListSuperadminJobhuntSourcesQueryKey, useCreateSuperadminJobhuntSource, useListSuperadminJobhuntSources, useRefreshSuperadminJobhuntSource, useUpdateSuperadminJobhuntSource,
  type JobhuntSource, type JobhuntSourceInput,
} from '@workspace/api-client-react';
import { errMsg, formatIndiaDate, plural, toDateKey } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, inkShadow, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { Field } from '../../../src/ui/Input';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { StatRow } from '../../../src/components/guide/Parts';
import { Sheet } from '../../../src/components/games/Kit';
import { AdminHero, Badge, IconTile, Notice, Section } from '../../../src/components/superadmin/Parts';

// Port of SuperadminJobHuntSourcesPage (superadmin-jobhunt-sources.tsx): switch sources on and off, fetch one now,
// and add a source. The state coverage table stays on the website for now.

const LEVELS: JobhuntSourceInput['governmentLevel'][] = ['Central', 'State', 'Union Territory'];
const TYPES: JobhuntSourceInput['sourceType'][] = ['html', 'rss', 'atom'];

type SourceForm = { name: string; authority: string; governmentLevel: JobhuntSourceInput['governmentLevel']; state: string; sourceUrl: string; sourceType: JobhuntSourceInput['sourceType']; pollIntervalMinutes: string };
const emptySource = (): SourceForm => ({ name: '', authority: '', governmentLevel: 'Central', state: '', sourceUrl: '', sourceType: 'html', pollIntervalMinutes: '360' });

// Same limits the server enforces, checked here first so the message is clear before a round trip.
function toSourceInput(f: SourceForm): JobhuntSourceInput {
  const name = f.name.trim();
  const authority = f.authority.trim();
  const sourceUrl = f.sourceUrl.trim();
  const poll = Number(f.pollIntervalMinutes);
  if (name.length < 2 || name.length > 160) throw new Error('Name must be 2 to 160 characters.');
  if (authority.length < 2 || authority.length > 160) throw new Error('Authority must be 2 to 160 characters.');
  if (!/^https:\/\//.test(sourceUrl)) throw new Error('Source link must start with https://');
  if (!Number.isInteger(poll) || poll < 60 || poll > 1440) throw new Error('Check interval must be between 60 and 1440 minutes.');
  const state = f.state.trim();
  return { name, authority, governmentLevel: f.governmentLevel, state: state || null, sourceUrl, sourceType: f.sourceType, pollIntervalMinutes: poll };
}

function when(iso: string | null) {
  return iso ? formatIndiaDate(toDateKey(iso)) : 'Never';
}

export default function SuperadminJobHuntSources() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const query = useListSuperadminJobhuntSources({ query: { enabled: !!user?.isSuperadmin, queryKey: getListSuperadminJobhuntSourcesQueryKey() } });
  const update = useUpdateSuperadminJobhuntSource();
  const refresh = useRefreshSuperadminJobhuntSource();
  const [busyId, setBusyId] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<SourceForm>(emptySource);
  const [formError, setFormError] = useState('');
  const create = useCreateSuperadminJobhuntSource();
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const run = async (id: string, job: () => Promise<string>) => {
    setBusyId(id);
    setNotice(null);
    try {
      const text = await job();
      await qc.invalidateQueries({ queryKey: getListSuperadminJobhuntSourcesQueryKey() });
      setNotice({ tone: 'ok', text });
    } catch (error) {
      setNotice({ tone: 'error', text: errMsg(error) });
    } finally {
      setBusyId('');
    }
  };

  const addSource = async () => {
    setFormError('');
    let data: JobhuntSourceInput;
    try {
      data = toSourceInput(form);
    } catch (e) {
      return setFormError(errMsg(e));
    }
    setBusyId('new');
    try {
      await create.mutateAsync({ data });
      await qc.invalidateQueries({ queryKey: getListSuperadminJobhuntSourcesQueryKey() });
      setForm(emptySource());
      setAdding(false);
      setNotice({ tone: 'ok', text: `${data.name} was added. It will be checked on its schedule.` });
    } catch (e) {
      setFormError(`The source could not be added. ${errMsg(e)}`);
    } finally {
      setBusyId('');
    }
  };

  const toggle = (source: JobhuntSource) => run(source.id, async () => {
    await update.mutateAsync({ id: source.id, data: { enabled: !source.enabled } });
    return `${source.name} is ${source.enabled ? 'paused' : 'switched on'}.`;
  });

  const fetchNow = (source: JobhuntSource) => run(source.id, async () => {
    const result = await refresh.mutateAsync({ id: source.id });
    if (result.error) throw new Error(result.error);
    return `${source.name}: ${plural(result.indexedCount, 'notice')} indexed.`;
  });

  const d = query.data;
  const on = d ? d.sources.filter((x) => x.enabled).length : 0;
  const failing = d ? d.sources.filter((x) => x.lastError).length : 0;
  const pick = <K extends keyof SourceForm>(key: K, value: SourceForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <Screen onRefresh={() => query.refetch()} refreshing={query.isRefetching}>
      <BackLink label="JobHunt catalogue" fallback={'/superadmin/jobhunt' as never} />
      <AdminHero
        kicker="JobHunt"
        title="JobHunt sources"
        sub="Official sites that new notices are read from, each on its own schedule."
        stats={d ? [['Sources', d.sources.length], ['Switched on', on], ['With errors', failing]] : undefined}
      >
        <Button variant="accent" icon={Plus} onPress={() => { setAdding(true); setFormError(''); }}>Add a source</Button>
      </AdminHero>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <Section kicker="Registry" title="Sources" count={d ? d.sources.length : undefined}>
        {query.isError && !d ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} />
          : !d ? <CardSkeletons n={3} height={190} />
            : d.sources.length === 0 ? <Empty title="No sources yet" body="Add an official recruitment site to start reading notices from it." />
              : <View style={{ gap: space.md }}>
                {d.sources.map((src) => (
                  <View key={src.id} style={s.card} accessibilityLabel={`${src.name}, ${src.enabled ? 'on' : 'paused'}`}>
                    <View style={s.head}>
                      <IconTile icon={Radar} tone={src.enabled ? 'teal' : 'neutral'} size={40} />
                      <View style={s.flex}>
                        <T style={s.name} numberOfLines={2}>{src.name}</T>
                        <T style={s.meta} numberOfLines={2}>{src.authority}{src.state ? ` · ${src.state}` : ''} · {src.governmentLevel}</T>
                      </View>
                      <Badge text={src.enabled ? 'On' : 'Paused'} tone={src.enabled ? 'teal' : 'neutral'} />
                    </View>
                    <StatRow items={[['Checked', when(src.lastAttemptAt)], ['Success', when(src.lastSuccessAt)], ['Indexed', src.lastIndexedCount]]} />
                    <T style={s.meta}>{src.sourceType.toUpperCase()} · every {src.pollIntervalMinutes >= 60 ? plural(Math.round(src.pollIntervalMinutes / 60), 'hour') : `${src.pollIntervalMinutes} min`}</T>
                    {src.lastError ? (
                      <View style={s.error}>
                        <CircleAlert size={16} color={colors.destructive} />
                        <T style={s.errorText} numberOfLines={3}>{src.lastError}</T>
                      </View>
                    ) : null}
                    <View style={s.actions}>
                      <Button variant="ghost" size="sm" icon={src.enabled ? Pause : Play} loading={busyId === src.id} disabled={!!busyId} onPress={() => toggle(src)}>
                        {src.enabled ? 'Pause' : 'Switch on'}
                      </Button>
                      <View style={s.flex} />
                      <Button variant="outline" size="sm" icon={RefreshCw} disabled={!!busyId || !src.enabled} onPress={() => fetchNow(src)}>Fetch now</Button>
                    </View>
                  </View>
                ))}
              </View>}
      </Section>

      <Sheet open={adding} onClose={() => busyId !== 'new' && setAdding(false)}>
        <T variant="h3">Add a source</T>
        <T variant="small">Use the recruitment page of an official government site. New notices from it wait for review.</T>
        <Field label="Name" value={form.name} onChangeText={(v) => pick('name', v)} maxLength={160} />
        <Field label="Authority" value={form.authority} onChangeText={(v) => pick('authority', v)} maxLength={160} />
        <Choice label="Government level" options={LEVELS} value={form.governmentLevel} onChange={(v) => pick('governmentLevel', v)} />
        <Field label="State" hint="Optional" value={form.state} onChangeText={(v) => pick('state', v)} maxLength={80} />
        <Field label="Source link" hint="Must start with https://" value={form.sourceUrl} onChangeText={(v) => pick('sourceUrl', v)} autoCapitalize="none" keyboardType="url" />
        <Choice label="Source type" options={TYPES} value={form.sourceType} onChange={(v) => pick('sourceType', v)} />
        <Field label="Check every (minutes)" hint="Between 60 and 1440" value={form.pollIntervalMinutes} onChangeText={(v) => pick('pollIntervalMinutes', v)} keyboardType="numeric" />
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <Button loading={busyId === 'new'} disabled={busyId === 'new'} onPress={addSource}>Add source</Button>
        <Button variant="ghost" disabled={busyId === 'new'} onPress={() => setAdding(false)}>Cancel</Button>
      </Sheet>
    </Screen>
  );
}

function Choice<V extends string>({ label, options, value, onChange }: { label: string; options: V[]; value: V; onChange: (v: V) => void }) {
  return (
    <View style={s.choice}>
      <T variant="label">{label}</T>
      <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => (
          <Button key={o} size="sm" variant={o === value ? 'default' : 'outline'} onPress={() => onChange(o)} label={`${o}${o === value ? ', selected' : ''}`}>
            {o.length <= 4 ? o.toUpperCase() : o}
          </Button>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.md, ...inkShadow },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { fontFamily: fonts.black, fontSize: 16, lineHeight: 21, color: colors.foreground },
  meta: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, backgroundColor: 'rgba(199,35,46,0.06)', borderWidth: 1, borderColor: 'rgba(199,35,46,0.25)', borderRadius: radius.md, padding: space.sm },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.destructive },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.input, paddingTop: space.sm },
  choice: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
