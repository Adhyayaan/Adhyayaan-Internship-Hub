import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BellRing, Check, CircleAlert, Mail, MapPin, Plus, ShieldCheck, Sparkles, Target, UserRound, X } from 'lucide-react-native';
import {
  getGetJobhuntProfileQueryKey, getListJobhuntJobsQueryKey, useGetJobhuntProfile, useUpdateJobhuntPreferences, useUpdateJobhuntProfile, type CareerProfile,
} from '@workspace/api-client-react';
import {
  CAREER_AREAS, DISABILITY_GROUPS, EXAM_LANGUAGES, GENDERS, GOVERNMENT_EMPLOYEE, GOVERNMENT_LEVELS, JOB_TYPES, LANGUAGES, MARITAL_STATUSES, PLACES,
  SECTORS, SOCIAL_CATEGORIES, STUDY_MINUTES,
} from '../../../../adhyayaan/src/lib/jobhunt-options';
import { STEP_IDS, STEP_LABELS, ageOn, asStep, checklist, dobError, indiaToday, type StepId } from '../../../../adhyayaan/src/lib/jobhunt-profile';
import { FilterSelect } from '../explore/Filters';
import { Checkbox, Chip, ChipGroup, Field, Group, Input, SingleChoice, StepCard, SubjectInput } from './ProfileParts';
import { QualificationsStep } from './Qualifications';
import { PageFrame } from './UI';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { ErrorPanel, PageHeader, Skeleton } from '../../ui/bits';
import { T } from '../../ui/Text';

// Port of JobHuntProfile (pages/jobhunt-profile.tsx). Steps stay mounted so unsaved edits survive switching steps.
// shortcut: no warning on leaving the screen with unsaved edits (the web warns on unload); the step list marks them instead.

const PLACE_OPTIONS = [{ k: '', l: 'Choose…' }, ...PLACES.map((p) => ({ k: p, l: p }))];
const NATIONALITIES = [{ k: '', l: 'Choose…' }, ...['Indian', 'Nepali', 'Bhutanese', 'Other'].map((p) => ({ k: p, l: p }))];

export function JobHuntProfile({ onboarding = false }: { onboarding?: boolean }) {
  const params = useLocalSearchParams<{ step?: string }>();
  const query = useGetJobhuntProfile();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [step, setStepState] = useState<StepId>(asStep(params.step));
  const [dirty, setDirty] = useState<Record<StepId, boolean>>({ about: false, eligibility: false, qualifications: false, preferences: false });
  const markers = useRef<Partial<Record<StepId, (v: boolean) => void>>>({});
  const markDirty = (id: StepId) => (markers.current[id] ??= (value: boolean) => setDirty((c) => (c[id] === value ? c : { ...c, [id]: value })));
  const setStep = (id: StepId) => { setStepState(id); router.setParams({ step: id }); scrollRef.current?.scrollTo({ y: 0, animated: true }); };

  const header = <PageHeader kicker={onboarding ? 'JobHunt · First steps' : 'JobHunt · Your details'} title={onboarding ? 'Tell us where you are starting' : 'Your career profile'}
    sub="Four short steps. Add only what you know; you can change it at any time. Your details help explain each notice's rules. The recruiting authority makes the final decision." />;

  if (query.isLoading) return <PageFrame>{header}<Skeleton height={180} /><Skeleton height={360} /></PageFrame>;
  if (query.error || !query.data) return <PageFrame>{header}<ErrorPanel error={query.error} onRetry={() => query.refetch()} /></PageFrame>;
  const profile = query.data;
  const status = checklist(profile);
  const index = STEP_IDS.indexOf(step);

  return (
    <PageFrame scrollRef={scrollRef}>
      {header}
      <Progress profile={profile} status={status} step={step} dirty={dirty} onStep={setStep} />
      <View style={step !== 'about' && s.hidden}><AboutStep profile={profile} onDirty={markDirty('about')} onDone={() => setStep('eligibility')} /></View>
      <View style={step !== 'eligibility' && s.hidden}><EligibilityStep profile={profile} onDirty={markDirty('eligibility')} onBack={() => setStep('about')} onDone={() => setStep('qualifications')} /></View>
      <View style={step !== 'qualifications' && s.hidden}><QualificationsStep profile={profile} onBack={() => setStep('eligibility')} onDone={() => setStep('preferences')} /></View>
      <View style={step !== 'preferences' && s.hidden}><PreferencesStep profile={profile} onboarding={onboarding} onDirty={markDirty('preferences')} onBack={() => setStep('qualifications')} /></View>
      <T variant="small" style={s.center}>Step {index + 1} of {STEP_IDS.length}</T>
    </PageFrame>
  );
}

function Progress({ profile, status, step, dirty, onStep }: {
  profile: CareerProfile; status: ReturnType<typeof checklist>; step: StepId; dirty: Record<StepId, boolean>; onStep: (id: StepId) => void;
}) {
  const percent = Math.max(0, Math.min(100, profile.completeness));
  return (
    <View style={s.panel} accessibilityLabel="Profile progress">
      <View style={s.between}>
        <View style={s.flex}><T variant="label" style={{ color: colors.primary }}>Profile ready</T><T style={s.tiny}>Better details, better notice matches</T></View>
        <T style={s.percent}>{percent}%</T>
      </View>
      <View style={s.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} accessibilityLabel="Profile completeness">
        <View style={[s.fill, { width: `${percent}%` }]} />
      </View>
      <View style={s.steps}>
        {STEP_IDS.map((id, i) => {
          const active = id === step;
          const done = status[id].done;
          return (
            <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`${STEP_LABELS[id]}${done ? ', complete' : ', not complete'}${dirty[id] ? ', unsaved changes' : ''}`}
              onPress={() => onStep(id)} style={[s.step, active && s.stepOn]}>
              <View style={[s.num, done ? s.numDone : active ? s.numOn : null]}>
                {done ? <Check size={14} color={colors.white} /> : <T style={[s.numText, active && { color: colors.primaryForeground }]}>{i + 1}</T>}
              </View>
              <T style={s.stepText} numberOfLines={2}>{STEP_LABELS[id]}</T>
              {dirty[id] ? <T style={s.unsaved}>Unsaved</T> : null}
            </Pressable>
          );
        })}
      </View>
      <T style={s.tiny}>{status[step].note}</T>
    </View>
  );
}

function SaveFooter({ dirty, pending, onBack, onDiscard, onSave, label }: { dirty: boolean; pending: boolean; onBack?: () => void; onDiscard: () => void; onSave: () => void; label: string }) {
  return <>
    <View style={s.between}>
      {onBack ? <Button variant="ghost" icon={ArrowLeft} onPress={onBack}>Back</Button> : <T variant="small" style={s.flex} accessibilityLiveRegion="polite">{dirty ? 'You have unsaved changes.' : 'Everything here is saved.'}</T>}
      <Button onPress={onSave} loading={pending} disabled={pending}>{pending ? 'Saving…' : label}</Button>
    </View>
    {dirty ? <Button variant="ghost" onPress={onDiscard}>Discard changes</Button> : null}
  </>;
}

// ---------- Step 1: about you ----------

const aboutValues = (p: CareerProfile) => ({
  dateOfBirth: p.dateOfBirth?.slice(0, 10) ?? '', nationality: p.nationality ?? '', residenceState: p.residenceState ?? '',
  district: p.district ?? '', domicileState: p.domicileState ?? '', sameDomicile: !!p.residenceState && p.residenceState === p.domicileState,
});

// shortcut: the date is typed as YYYY-MM-DD and the district has no West Bengal suggestions (no picker module yet).
function AboutStep({ profile, onDirty, onDone }: { profile: CareerProfile; onDirty: (dirty: boolean) => void; onDone: () => void }) {
  const qc = useQueryClient();
  const update = useUpdateJobhuntProfile();
  const [saved, setSaved] = useState(() => aboutValues(profile));
  const [v, setV] = useState(saved);
  const [tried, setTried] = useState(false);
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((c) => ({ ...c, [k]: value }));
  const domicile = v.sameDomicile ? v.residenceState : v.domicileState;
  const dirty = JSON.stringify({ ...v, domicileState: domicile }) !== JSON.stringify(saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const dobErr = dobError(v.dateOfBirth);
  const districtErr = v.district.length > 80 ? 'Use at most 80 characters.' : '';
  const age = v.dateOfBirth && !dobErr ? ageOn(v.dateOfBirth) : null;

  const submit = async () => {
    setTried(true);
    if (dobErr || districtErr) return;
    if (!dirty) { onDone(); return; }
    try {
      const result = await update.mutateAsync({ data: {
        dateOfBirth: v.dateOfBirth || null, nationality: v.nationality || null, residenceState: v.residenceState || null,
        district: v.district.trim() || null, domicileState: domicile || null,
      } });
      qc.setQueryData(getGetJobhuntProfileQueryKey(), result);
      void qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() });
      const fresh = aboutValues(result);
      setSaved(fresh); setV(fresh); setTried(false);
      onDone();
    } catch (e) { Alert.alert('Could not save your details', errMsg(e)); }
  };

  return (
    <StepCard title="About you" icon={UserRound} sub="Used to check age limits and state-specific notices. Date of birth is used only when a notice has an age limit."
      footer={<SaveFooter dirty={dirty} pending={update.isPending} onDiscard={() => setV(saved)} onSave={submit} label={dirty ? 'Save and continue' : 'Continue'} />}>
      <Field label="Date of birth (YYYY-MM-DD)" optional error={tried || v.dateOfBirth.length === 10 ? dobErr : ''}
        hint={age !== null ? `You are ${age} today.` : 'As written on your Class 10 certificate.'}>
        <Input value={v.dateOfBirth} onChangeText={(x) => set('dateOfBirth', x.trim())} placeholder={`${Number(indiaToday().slice(0, 4)) - 21}-01-31`} keyboardType="numbers-and-punctuation" maxLength={10} accessibilityLabel="Date of birth" invalid={!!dobErr && (tried || v.dateOfBirth.length === 10)} />
      </Field>
      <Field label="Nationality" hint="Most government posts are open to Indian citizens; some also to citizens of Nepal or Bhutan.">
        <FilterSelect value={v.nationality} onChange={(x) => set('nationality', x)} options={NATIONALITIES} label="Nationality" prefix="" />
      </Field>
      <Field label="State or UT where you live">
        <FilterSelect value={v.residenceState} onChange={(x) => set('residenceState', x)} options={PLACE_OPTIONS} label="State or UT where you live" prefix="" />
      </Field>
      <Field label="District" optional error={districtErr}>
        <Input value={v.district} onChangeText={(x) => set('district', x)} autoComplete="postal-address-locality" accessibilityLabel="District" />
      </Field>
      <Field label="Domicile state" hint="The state on your domicile or residence certificate. State notices often reserve posts for its domiciles.">
        <View style={v.sameDomicile && { opacity: 0.6 }} pointerEvents={v.sameDomicile ? 'none' : 'auto'}>
          <FilterSelect value={domicile} onChange={(x) => set('domicileState', x)} options={PLACE_OPTIONS} label="Domicile state" prefix="" />
        </View>
        <Checkbox checked={v.sameDomicile} onChange={(x) => set('sameDomicile', x)} disabled={!v.residenceState} label="Same as where I live" />
      </Field>
    </StepCard>
  );
}

// ---------- Step 2: category and eligibility ----------

type Eligibility = Pick<CareerProfile, 'gender' | 'maritalStatus' | 'socialCategory' | 'pwbd' | 'disabilities' | 'disabilityPercent' | 'exServiceman' | 'governmentEmployee' | 'languages' | 'experienceYears' | 'experienceAreas'>;
const eligibilityValues = (p: CareerProfile): Eligibility => ({
  gender: p.gender, maritalStatus: p.maritalStatus, socialCategory: p.socialCategory, pwbd: p.pwbd, disabilities: p.disabilities,
  disabilityPercent: p.disabilityPercent, exServiceman: p.exServiceman, governmentEmployee: p.governmentEmployee, languages: p.languages,
  experienceYears: p.experienceYears, experienceAreas: p.experienceAreas,
});
const numberText = (n: number | null | undefined) => (n == null ? '' : String(n));

function YesNo({ value, onChange }: { value: boolean | null; onChange: (v: boolean | null) => void }) {
  return <>
    <Chip pressed={value === false} onPress={() => onChange(value === false ? null : false)}>No</Chip>
    <Chip pressed={value === true} onPress={() => onChange(value === true ? null : true)}>Yes</Chip>
  </>;
}

function EligibilityStep({ profile, onDirty, onBack, onDone }: { profile: CareerProfile; onDirty: (dirty: boolean) => void; onBack: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const update = useUpdateJobhuntProfile();
  const [saved, setSaved] = useState<Eligibility>(() => eligibilityValues(profile));
  const [v, setV] = useState<Eligibility>(saved);
  const [percent, setPercent] = useState(numberText(saved.disabilityPercent));
  const [years, setYears] = useState(numberText(saved.experienceYears));
  const set = <K extends keyof Eligibility>(key: K, value: Eligibility[K]) => setV((c) => ({ ...c, [key]: value }));
  const percentError = v.pwbd && percent && (!/^\d{1,3}$/.test(percent) || Number(percent) > 100) ? 'Enter a whole percentage from 0 to 100.' : '';
  const yearsError = years && (!/^\d{1,2}(\.\d)?$/.test(years) || Number(years) > 50) ? 'Enter years, for example 2 or 2.5, up to 50.' : '';
  const next: Eligibility = {
    ...v,
    disabilities: v.pwbd ? v.disabilities : [],
    disabilityPercent: v.pwbd && percent && !percentError ? Number(percent) : null,
    experienceYears: years && !yearsError ? Number(years) : null,
  };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const lowPercent = v.pwbd && percent && !percentError && Number(percent) < 40;

  const submit = async () => {
    if (percentError || yearsError) return;
    if (!dirty) { onDone(); return; }
    try {
      const result = await update.mutateAsync({ data: next });
      qc.setQueryData(getGetJobhuntProfileQueryKey(), result);
      void qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() });
      const fresh = eligibilityValues(result);
      setSaved(fresh); setV(fresh); setPercent(numberText(fresh.disabilityPercent)); setYears(numberText(fresh.experienceYears));
      onDone();
    } catch (e) { Alert.alert('Could not save your details', errMsg(e)); }
  };
  const discard = () => { setV(saved); setPercent(numberText(saved.disabilityPercent)); setYears(numberText(saved.experienceYears)); };

  return (
    <StepCard title="Category and eligibility" icon={ShieldCheck}
      sub="Many notices are open only to some categories, to women, to Persons with Benchmark Disabilities (PwBD), or give extra age limits. Answer what applies to you; it is used only to check notices for you."
      footer={<SaveFooter dirty={dirty} pending={update.isPending} onBack={onBack} onDiscard={discard} onSave={submit} label={dirty ? 'Save and continue' : 'Continue'} />}>
      <SingleChoice title="Category" hint="As on your caste or EWS certificate. For state jobs it counts in the state that issued it; elsewhere you apply as General."
        options={SOCIAL_CATEGORIES} value={v.socialCategory} onChange={(x) => set('socialCategory', x)} />
      <SingleChoice title="Gender" hint="Some posts are only for women or men." options={GENDERS} value={v.gender} onChange={(x) => set('gender', x)} />
      <SingleChoice title="Marital status" hint="Some defence and police posts are for unmarried candidates." options={MARITAL_STATUSES} value={v.maritalStatus} onChange={(x) => set('maritalStatus', x)} />

      <View style={s.fieldset}>
        <Group title="Person with Benchmark Disability (PwBD)" hint="A disability of 40% or more on a certificate from a medical authority. Some posts are only for PwBD, and each post lists the disability types it suits.">
          <YesNo value={v.pwbd} onChange={(x) => set('pwbd', x)} />
        </Group>
        {v.pwbd ? <>
          <Field label="Disability percentage on your certificate" error={percentError}>
            <Input value={percent} onChangeText={(x) => setPercent(x.trim())} keyboardType="number-pad" maxLength={3} placeholder="For example 45" accessibilityLabel="Disability percentage" invalid={!!percentError} />
          </Field>
          {lowPercent ? <View style={s.note}><CircleAlert size={14} color={colors.accent} /><T style={[s.tiny, s.flex]}>Below 40% is not a benchmark disability, so PwBD reservation and relaxations do not apply.</T></View> : null}
          <T variant="label">Type of disability <T variant="small">(as on your certificate; choose all that apply)</T></T>
          {DISABILITY_GROUPS.map((g) => (
            <Group key={g.group} title={<T style={s.groupTitle}>{g.group}</T>}>
              {g.items.map(([code, label]) => {
                const on = v.disabilities.includes(code);
                return <Chip key={code} pressed={on} onPress={() => set('disabilities', on ? v.disabilities.filter((c) => c !== code) : [...v.disabilities, code])}>
                  <T style={{ color: on ? colors.primaryForeground : colors.foreground }}>{label} <T style={[s.code, on && { color: colors.primaryForeground }]}>{code}</T></T>
                </Chip>;
              })}
            </Group>
          ))}
        </> : null}
      </View>

      <Group title="Ex-serviceman" hint="Served in the Armed Forces; gives extra age limit in many notices."><YesNo value={v.exServiceman} onChange={(x) => set('exServiceman', x)} /></Group>
      <SingleChoice title="Government employee now" hint="Serving employees often get extra age limit." options={GOVERNMENT_EMPLOYEE} value={v.governmentEmployee} onChange={(x) => set('governmentEmployee', x)} />
      <ChipGroup title="Languages you can read and write" options={LANGUAGES} value={v.languages} onChange={(x) => set('languages', x)} />

      <View style={s.group}>
        <T variant="label">Work experience</T>
        <T style={s.tiny}>Full-time work after your qualification. Senior and specialist posts ask for years of experience in a field.</T>
        <Field label="Years" error={yearsError}>
          <Input value={years} onChangeText={(x) => setYears(x.trim())} keyboardType="decimal-pad" maxLength={4} placeholder="0 if none" accessibilityLabel="Years of experience" invalid={!!yearsError} />
        </Field>
        <Field label="In which fields">
          <SubjectInput value={v.experienceAreas} onChange={(x) => set('experienceAreas', x.slice(0, 8))} max={8} label="Add a field of experience" placeholder="For example Teaching, Accounts" />
        </Field>
      </View>
      <View style={s.note}><ShieldCheck size={14} color={colors.accent} /><T style={[s.tiny, s.flex]}>Only you can see these details. Tap a chosen option again to clear it. Keep the certificates ready: notices ask for them when you apply.</T></View>
    </StepCard>
  );
}

// ---------- Step 4: what you want ----------

type Preferences = CareerProfile['preferences'];

function PreferencesStep({ profile, onboarding, onDirty, onBack }: { profile: CareerProfile; onboarding: boolean; onDirty: (dirty: boolean) => void; onBack: () => void }) {
  const qc = useQueryClient();
  const save = useUpdateJobhuntPreferences();
  const [saved, setSaved] = useState<Preferences>(profile.preferences);
  const [prefs, setPrefs] = useState<Preferences>(profile.preferences);
  const [customMinutes, setCustomMinutes] = useState(() => (profile.preferences.dailyStudyMinutes != null && !STUDY_MINUTES.includes(profile.preferences.dailyStudyMinutes) ? String(profile.preferences.dailyStudyMinutes) : ''));
  const dirty = JSON.stringify(prefs) !== JSON.stringify(saved);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const set = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => setPrefs((c) => ({ ...c, [key]: value })), []);
  const minutesError = customMinutes && (!/^\d+$/.test(customMinutes) || Number(customMinutes) > 720) ? 'Enter whole minutes, up to 720.' : '';

  const submit = async () => {
    if (minutesError) return;
    if (!dirty) { if (onboarding) router.replace('/jobhunt'); return; }
    try {
      const result = await save.mutateAsync({ data: prefs });
      const next = { ...prefs, ...result };
      setSaved(next); setPrefs(next);
      await Promise.all([qc.invalidateQueries({ queryKey: getGetJobhuntProfileQueryKey() }), qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() })]);
      if (onboarding) router.replace('/jobhunt');
    } catch (e) { Alert.alert('Could not save preferences', errMsg(e)); }
  };

  return (
    <StepCard title="What you want" icon={Target} sub="Choose any that fit. These order your recommendations; they never hide a notice from search."
      footer={<SaveFooter dirty={dirty} pending={save.isPending} onBack={onBack} onDiscard={() => setPrefs(saved)} onSave={submit}
        label={onboarding ? 'Save and finish' : dirty ? 'Save preferences' : 'Saved'} />}>
      <ChipGroup title="Government level" options={GOVERNMENT_LEVELS} value={prefs.governmentLevels} onChange={(x) => set('governmentLevels', x)} />
      <ChipGroup title="Sectors" options={SECTORS} value={prefs.sectors} onChange={(x) => set('sectors', x)} />
      <StatePicker value={prefs.preferredStates} onChange={(x) => set('preferredStates', x)} home={profile.domicileState ?? profile.residenceState ?? null} />
      <ChipGroup title="Kind of job" options={JOB_TYPES} value={prefs.jobTypes} onChange={(x) => set('jobTypes', x)} />
      <ChipGroup title="Areas of work that interest you" options={CAREER_AREAS} value={prefs.careerDomains} onChange={(x) => set('careerDomains', x)} />
      <ChipGroup title="Languages you can take an exam in" options={EXAM_LANGUAGES} value={prefs.examLanguages} onChange={(x) => set('examLanguages', x)} />
      <View style={s.group}>
        <Group title="Time you can study each day">
          {STUDY_MINUTES.map((m) => <Chip key={m} pressed={prefs.dailyStudyMinutes === m && !customMinutes} onPress={() => { setCustomMinutes(''); set('dailyStudyMinutes', prefs.dailyStudyMinutes === m ? null : m); }}>
            {m < 60 ? `${m} min` : `${m / 60} ${m === 60 ? 'hour' : 'hours'}`}
          </Chip>)}
        </Group>
        <View style={s.row}>
          <T variant="small">or</T>
          <Input value={customMinutes} keyboardType="number-pad" maxLength={3} placeholder="min" accessibilityLabel="Minutes each day" invalid={!!minutesError} style={s.minutes}
            onChangeText={(x) => { const raw = x.trim(); setCustomMinutes(raw); set('dailyStudyMinutes', raw && /^\d+$/.test(raw) && Number(raw) <= 720 ? Number(raw) : raw ? prefs.dailyStudyMinutes : null); }} />
          <T variant="small">minutes</T>
        </View>
        {minutesError ? <T style={s.error}>{minutesError}</T> : null}
      </View>
      <Toggle icon={BellRing} title="Remind me about deadlines" value={prefs.notificationsEnabled} onChange={(x) => set('notificationsEnabled', x)}
        body="A notification 3 days before a notice you saved or track closes, and on the day a saved notice opens. Not sent once you mark it as applied." />
      <Toggle icon={Mail} title="Weekly email" value={prefs.weeklyDigestEmail} onChange={(x) => set('weeklyDigestEmail', x)}
        body={`On Mondays, an email to ${profile.email || 'your account email'} listing notices you saved or track that open or close in the next 7 days. Only sent when there is something to list.`} />
      <View style={s.note}><Sparkles size={14} color={colors.accent} /><T style={[s.tiny, s.flex]}>Notices are read by AI from official sources and matched against your profile. Always check the full official notice before you apply.</T></View>
    </StepCard>
  );
}

function Toggle({ icon: Icon, title, body, value, onChange }: { icon: typeof Mail; title: string; body: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={s.toggle}>
      <Icon size={20} color={colors.accent} />
      <View style={s.flex}><T variant="label">{title}</T><T style={s.tiny}>{body}</T></View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={title} trackColor={{ true: colors.primary, false: colors.border }} thumbColor={colors.white} />
    </View>
  );
}

function StatePicker({ value, onChange, home }: { value: string[]; onChange: (next: string[]) => void; home: string | null }) {
  const left = [{ k: '', l: 'Add a state…' }, ...PLACES.filter((p) => !value.includes(p)).map((p) => ({ k: p, l: p }))];
  return (
    <Group title="States for state-level jobs" hint="Leave empty to see every state. Central jobs always show.">
      {value.map((st) => (
        <View key={st} style={s.state}>
          <MapPin size={14} color={colors.primaryForeground} /><T style={s.stateText}>{st}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${st}`} onPress={() => onChange(value.filter((x) => x !== st))} style={s.stateX}><X size={14} color={colors.primaryForeground} /></Pressable>
        </View>
      ))}
      {home && !value.includes(home) ? <Chip pressed={false} onPress={() => onChange([...value, home])}><Plus size={14} color={colors.foreground} /><T>{home}</T></Chip> : null}
      <FilterSelect value="" onChange={(x) => { if (x) onChange([...value, x]); }} options={left} label="Add a state or Union Territory" prefix="" style={s.addState} />
    </Group>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hidden: { display: 'none' },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  tiny: { fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
  error: { fontSize: 13, color: colors.destructive },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, padding: space.lg, gap: space.md },
  percent: { fontFamily: fonts.black, fontSize: 30, color: colors.primary, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: radius.full, backgroundColor: colors.secondary, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.ledger },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, minHeight: 72, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: 'transparent', borderRadius: radius.lg, paddingVertical: space.sm, paddingHorizontal: 2 },
  stepOn: { borderColor: colors.primary, backgroundColor: '#202b6f0d' },
  num: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  numOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  numDone: { borderColor: colors.ledger, backgroundColor: colors.ledger },
  numText: { fontSize: 12, fontFamily: fonts.bold, color: colors.mutedForeground },
  stepText: { fontSize: 11, lineHeight: 14, fontFamily: fonts.bold, textAlign: 'center', color: colors.foreground },
  unsaved: { fontSize: 10, fontFamily: fonts.bold, color: colors.accent },
  fieldset: { gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.lg },
  group: { gap: 6 },
  groupTitle: { fontSize: 12, fontFamily: fonts.bold, color: colors.mutedForeground },
  code: { fontFamily: fonts.mono, fontSize: 11, color: colors.mutedForeground },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  minutes: { width: 80 },
  toggle: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.lg },
  state: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, backgroundColor: colors.primary, paddingLeft: 14, paddingRight: 2 },
  stateText: { fontSize: 14, color: colors.primaryForeground },
  stateX: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  addState: { borderRadius: radius.full },
});
