import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, Check, ChevronDown, CircleAlert, Languages, LockKeyhole, Plus, Save, Send, Trash2 } from 'lucide-react-native';
import {
  getGetGuideStudyBookLocaleQueryKey, getGetGuideStudyBookQueryKey, getListGuideStudyBooksQueryKey, useCreateGuideStudyBookDraft,
  usePublishGuideStudyBookDraft, useUpdateGuideStudyBookDraft,
  type CourseStudyBook, type CourseStudyBookLesson, type CourseStudyBookModule, type GuideStudyBookEditor, type StudyBookBlock, type StudyBookDraftUpdate,
} from '@workspace/api-client-react';
import { BLOCK_OPTIONS, errMsg, freshBlock, isSafeMediaUrl, languageName, sameLearningStructure } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Input';
import { KeyboardScroll } from '../../ui/KeyboardScroll';
import { T } from '../../ui/Text';
import { BackLink } from '../../ui/bits';
import { FilterSelect } from '../explore/Filters';
import { Chips } from './Parts';

// CurriculumEditor and BlockEditor in artifacts/adhyayaan/src/pages/guide-curriculum.tsx. The rules (structure
// lock, safe media links, fresh blocks) are shared from components/guide/curriculum.ts.

function Fold({ kicker, title, sub, open: initial = false, children }: { kicker: string; title: string; sub?: string; open?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initial);
  return (
    <View style={s.fold}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.foldHead}>
        <View style={s.flex}>
          <T style={s.kicker}>{kicker.toUpperCase()}</T>
          <T numberOfLines={open ? undefined : 2} style={s.foldTitle}>{title}</T>
          {sub ? <T variant="small" style={s.tiny}>{sub}</T> : null}
        </View>
        <ChevronDown size={18} color={colors.mutedForeground} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </Pressable>
      {open ? <View style={s.foldBody}>{children}</View> : null}
    </View>
  );
}

type TextKey = 'heading' | 'body' | 'context' | 'takeaway' | 'prompt' | 'deliverable' | 'description' | 'altText' | 'caption' | 'reducedMotionSummary' | 'transcript' | 'explanation';
type UrlKey = 'imageUrl' | 'videoUrl' | 'captionsUrl';

function BlockEditor({ block, index, disabled, onChange, onRemove }: { block: StudyBookBlock; index: number; disabled: boolean; onChange: (patch: Partial<StudyBookBlock>) => void; onRemove: () => void }) {
  const known = BLOCK_OPTIONS.some((o) => o.value === block.type);
  const title = block.type === 'html' ? 'Authored HTML' : (BLOCK_OPTIONS.find((o) => o.value === block.type)?.label ?? `Existing block · ${block.type.replaceAll('_', ' ')}`);
  const text = (field: TextKey, label: string, multi = true) => <Field key={field} label={label} value={block[field] ?? ''} onChangeText={(v) => onChange({ [field]: v })} multiline={multi} maxLength={8000} editable={!disabled} />;
  const url = (field: UrlKey, label: string) => <Field key={field} label={label} value={block[field] ?? ''} onChangeText={(v) => onChange({ [field]: v })} maxLength={2000} editable={!disabled} placeholder="https://…" autoCapitalize="none" keyboardType="url" />;
  const animation = block.type === 'animation';
  const steps = block.steps ?? [];
  const setStep = (i: number, field: 'title' | 'body' | 'description', v: string) => { const next = [...steps]; next[i] = { ...next[i], [field]: v }; onChange({ steps: next }); };
  const stepList = (label: string, max: number, min: number) => (
    <View style={s.gap}>
      <T variant="label">{label}</T>
      {steps.map((step, i) => (
        <View key={i} style={s.step}>
          <Field label={`Step ${i + 1} title`} value={step.title ?? ''} onChangeText={(v) => setStep(i, 'title', v)} maxLength={240} editable={!disabled} />
          <Field label={animation ? `Step ${i + 1} description` : `Step ${i + 1} explanation`} value={(animation ? step.description ?? step.body : step.body) ?? ''} onChangeText={(v) => setStep(i, animation ? 'description' : 'body', v)} multiline maxLength={4000} editable={!disabled} />
          <Button size="sm" variant="outline" onPress={() => onChange({ steps: steps.filter((_, j) => j !== i) })} disabled={disabled || steps.length <= min} label={`Remove step ${i + 1}`}>Remove</Button>
        </View>
      ))}
      <Button size="sm" variant="outline" disabled={disabled || steps.length >= max}
        onPress={() => onChange({ steps: [...steps, animation ? { title: 'New step', description: 'Describe the change or action.' } : { title: 'New step', body: 'Describe this step.' }] })}>
        {animation ? 'Add animation step' : 'Add worked step'}
      </Button>
    </View>
  );
  return (
    <Fold kicker={`Block ${index + 1} · ${title}`} title={block.heading || block.body || block.prompt || block.transcript || 'Add teaching content'}>
      {block.type === 'html' ? <Field label="Section HTML" value={block.html ?? ''} onChangeText={(v) => onChange({ html: v })} multiline maxLength={48000} editable={!disabled} autoCapitalize="none" autoCorrect={false} style={s.mono} /> : null}
      {block.type === 'paragraph' ? <>{text('heading', 'Optional heading', false)}{text('body', 'Paragraph text')}</> : null}
      {block.type === 'worked_example' ? <>{text('heading', 'Example title', false)}{text('context', 'Situation or context')}{stepList('Worked steps', 8, 0)}{text('takeaway', 'Key takeaway')}</> : null}
      {block.type === 'activity' ? <>{text('heading', 'Activity title', false)}{text('prompt', 'What the learner should do')}{text('body', 'Instructions')}{text('deliverable', 'Expected output')}
        {block.minutes !== undefined ? <T variant="small" style={s.note}>Time allocation: {block.minutes} minutes · preserved</T> : null}</> : null}
      {block.type === 'visual' ? <>{text('heading', 'Visual title', false)}
        <T variant="label">Diagram type</T>
        <Chips value={block.visualKind ?? 'process'} onChange={(v) => !disabled && onChange({ visualKind: v })} label="Diagram type"
          options={(['flow', 'comparison', 'map', 'chart', 'process'] as const).map((k) => ({ id: k, label: k[0]!.toUpperCase() + k.slice(1) }))} />
        {text('description', 'What the visual teaches')}{text('altText', 'Image description for accessibility')}{url('imageUrl', 'Image URL')}{text('caption', 'Caption', false)}
        <Field label="Visual labels (separate with commas)" value={block.labels?.join(', ') ?? ''} onChangeText={(v) => onChange({ labels: v.split(',').map((l) => l.trim()).filter(Boolean) })} editable={!disabled} /></> : null}
      {block.type === 'animation' ? <>{text('heading', 'Animation title', false)}{text('reducedMotionSummary', 'Still-image / reduced-motion summary')}{stepList('Animated steps', 12, 1)}</> : null}
      {block.type === 'video' ? <>{text('heading', 'Video title', false)}{url('videoUrl', 'Video URL')}{url('captionsUrl', 'Captions file URL')}
        <Field label="Script length in minutes" value={String(block.durationMinutes ?? 2)} keyboardType="number-pad" maxLength={2} editable={!disabled}
          onChangeText={(v) => onChange({ durationMinutes: Math.min(30, Math.max(0, Number(v.replace(/\D/g, '')) || 0)) })} />
        {text('transcript', 'Video script or transcript')}</> : null}
      {block.type === 'reflection' ? <>{text('heading', 'Reflection title', false)}{text('prompt', 'Reflection prompt')}{text('body', 'Context for reflection')}{text('takeaway', 'What to carry forward')}</> : null}
      {block.type === 'callout' ? <>{text('heading', 'Callout heading', false)}
        <T variant="label">Callout purpose</T>
        <Chips value={block.tone ?? 'note'} onChange={(v) => !disabled && onChange({ tone: v })} label="Callout purpose"
          options={(['note', 'safety', 'ethics', 'source'] as const).map((k) => ({ id: k, label: k[0]!.toUpperCase() + k.slice(1) }))} />
        {text('body', 'Callout text')}</> : null}
      {block.type !== 'html' && !known ? <>
        <T variant="small" style={s.note}>This existing {block.type.replaceAll('_', ' ')} block is kept in the book. You can edit its common text fields here; its other structured data is preserved.</T>
        {text('heading', 'Heading', false)}{text('body', 'Text')}{text('prompt', 'Prompt')}{text('takeaway', 'Takeaway')}
      </> : null}
      <View style={s.blockFoot}>
        <T variant="small" style={[s.tiny, s.flex]}>{block.type === 'html' ? 'The book theme styles this markup. Use headings, paragraphs, lists and tables.' : 'Text formatting follows the book theme.'}</T>
        <Button size="sm" variant="outline" icon={Trash2} onPress={onRemove} disabled={disabled}>Remove block</Button>
      </View>
    </Fold>
  );
}

function AddBlock({ disabled, onAdd }: { disabled: boolean; onAdd: (type: StudyBookBlock['type']) => void }) {
  const [type, setType] = useState<StudyBookBlock['type']>('paragraph');
  return (
    <View style={s.add}>
      <T variant="small" style={s.bold}>Add a content block</T>
      <FilterSelect value={type} onChange={(v) => setType(v as StudyBookBlock['type'])} options={BLOCK_OPTIONS.map((o) => ({ k: o.value, l: o.label }))} label="Add a content block" />
      <Button variant="outline" icon={Plus} disabled={disabled} onPress={() => onAdd(type)}>Add block</Button>
    </View>
  );
}

export function CurriculumEditor({ courseId, language, setLanguage, editor }: { courseId: string; language: string; setLanguage: (v: string) => void; editor: GuideStudyBookEditor }) {
  const qc = useQueryClient();
  const createDraft = useCreateGuideStudyBookDraft();
  const updateDraft = useUpdateGuideStudyBookDraft();
  const publishDraft = usePublishGuideStudyBookDraft();
  const working = editor.workingCopy;
  const source = working ?? editor.shared;
  const [title, setTitle] = useState(source.title);
  const [introduction, setIntroduction] = useState(source.introduction);
  const [editorialNote, setEditorialNote] = useState(source.editorialNote);
  const [modules, setModules] = useState<CourseStudyBookModule[]>(() => JSON.parse(JSON.stringify(source.modules)) as CourseStudyBookModule[]);
  const [presentationJson, setPresentationJson] = useState(() => JSON.stringify(source.presentation, null, 2));
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const pending = createDraft.isPending || updateDraft.isPending || publishDraft.isPending;
  const off = !working || pending;
  const dirty = title !== source.title || introduction !== source.introduction || editorialNote !== source.editorialNote || JSON.stringify(modules) !== JSON.stringify(source.modules) || presentationJson !== JSON.stringify(source.presentation, null, 2);
  const languages = useMemo(() => Array.from(new Set([...editor.availableLanguages, ...editor.shared.availableLanguages, language])), [editor.availableLanguages, editor.shared.availableLanguages, language]);

  const invalidate = () => Promise.all([
    qc.invalidateQueries({ queryKey: getGetGuideStudyBookQueryKey(courseId) }),
    qc.invalidateQueries({ queryKey: getGetGuideStudyBookLocaleQueryKey(courseId, language) }),
    qc.invalidateQueries({ queryKey: getListGuideStudyBooksQueryKey() }),
  ]);
  const said = (ok: string) => { setProblem(''); setNotice(ok); };
  const failed = (what: string) => (e: unknown) => { setNotice(''); setProblem(`${what}: ${errMsg(e)}`); };
  const create = () => createDraft.mutate({ courseId }, { onSuccess: async () => { await invalidate(); said('Draft created. Your working copy is ready to edit.'); }, onError: failed('Could not create draft') });
  const payload = (): StudyBookDraftUpdate | null => {
    try {
      const presentation = JSON.parse(presentationJson) as CourseStudyBook['presentation'];
      if (!modules.length) throw new Error('This book must keep at least one chapter.');
      if (!sameLearningStructure(source.modules, modules)) throw new Error('Chapter and lesson order, IDs, time allocations and lesson timings must remain unchanged.');
      if (modules.some((m) => m.lessons.some((l) => l.blocks.some((b) => !isSafeMediaUrl(b.imageUrl) || !isSafeMediaUrl(b.videoUrl))))) throw new Error('Media links must use HTTPS or an approved /api path. HTML and script links are not allowed.');
      if (!presentation || typeof presentation !== 'object' || !presentation.theme) throw new Error('Presentation needs a theme and display tokens.');
      return { languageCode: language, title: title.trim(), introduction: introduction.trim(), editorialNote: editorialNote.trim(), modules, presentation };
    } catch (e) { setNotice(''); setProblem(e instanceof Error ? e.message : 'Check the advanced presentation settings.'); return null; }
  };
  const save = () => {
    const p = payload();
    if (!p) return;
    if (!p.title || !p.introduction || !p.editorialNote) { setProblem('Title, introduction and editorial note are required.'); return; }
    updateDraft.mutate({ courseId, data: p }, { onSuccess: async () => { await invalidate(); said('Draft saved. Your edits are stored in this guide’s working copy.'); }, onError: failed('Draft was not saved') });
  };
  const publish = () => {
    if (!working) return;
    publishDraft.mutate({ courseId }, { onSuccess: async () => { await Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ['study-reader', courseId] })]); said('Guide edition published. Only learners assigned to you in this course can see it.'); }, onError: failed('Could not publish this draft') });
  };

  const mapLesson = (mi: number, li: number, fn: (l: CourseStudyBookLesson) => CourseStudyBookLesson) =>
    setModules((cur) => cur.map((m, i) => i !== mi ? m : { ...m, lessons: m.lessons.map((l, j) => j === li ? fn(l) : l) }));
  const updateModule = (mi: number, patch: { title?: string; objectives?: string[] }) =>
    setModules((cur) => cur.map((m, i) => i === mi ? { ...m, ...patch, id: m.id, extended: m.extended, hours60: m.hours60, hours120: m.hours120, lessons: m.lessons } : m));
  const updateLesson = (mi: number, li: number, patch: { title?: string; questions?: CourseStudyBookLesson['questions'] }) =>
    mapLesson(mi, li, (l) => ({ ...l, ...patch, id: l.id, minutes: l.minutes, blocks: l.blocks }));
  const updateBlock = (mi: number, li: number, bi: number, patch: Partial<StudyBookBlock>) =>
    mapLesson(mi, li, (l) => ({ ...l, blocks: l.blocks.map((b, k) => k === bi ? { ...b, ...patch, type: b.type } : b) }));

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardScroll contentContainerStyle={s.content}>
        <View style={s.topRow}>
          <BackLink label="All course books" fallback="/guide/curriculum" />
          <Button size="sm" variant="outline" icon={BookOpen} onPress={() => router.push(`/study/${courseId}`)}>View learner edition</Button>
        </View>
        <View style={s.hero}>
          <T style={s.heroKicker}>GUIDE CURATION · {courseId}</T>
          <T style={s.heroTitle} accessibilityRole="header">{editor.shared.title}</T>
          <T style={s.heroSub}>Shape the learning path, chapter by chapter. The shared edition remains untouched until your guide draft is published.</T>
        </View>
        <View style={s.card}>
          <T style={s.label}>CURRENT STATE</T>
          {working ? <View style={s.rowWrap}><T style={[s.state, { backgroundColor: 'rgba(240,169,25,0.22)' }]}>Draft · v{working.version}</T><T variant="small">Not visible to learners yet</T></View>
            : <View style={s.rowWrap}><T style={[s.state, { backgroundColor: colors.ledgerSoft, color: colors.ledger }]}>Published edition · v{editor.learnerEdition.version}</T><T variant="small">{editor.learnerEdition.scope === 'guide' ? 'Learners see your edition' : 'Learners see the shared edition'} · No unpublished draft</T></View>}
          <View style={s.rowWrap}><Languages size={16} color={colors.accent} /><T variant="small" style={s.bold}>Edit language</T></View>
          <FilterSelect value={language} onChange={(v) => { if (working && dirty) { setProblem('Save this language edition before switching languages.'); return; } setLanguage(v); }}
            options={languages.map((c) => ({ k: c, l: languageName(c) }))} label="Edit language code" />
          {working && dirty ? <T variant="small" style={s.tiny}>Save this language edition before switching languages.</T> : null}
        </View>
        {!working ? (
          <View style={s.start}>
            <T style={s.bold}>Start a guide-specific draft</T>
            <T variant="small">A copy of the current learner-visible book will open for your edits. Learners do not see drafts.</T>
            <Button icon={Plus} onPress={create} disabled={pending} loading={createDraft.isPending}>{createDraft.isPending ? 'Creating…' : 'Create draft'}</Button>
          </View>
        ) : null}

        <View style={[s.card, !working && s.dim]}>
          <T style={s.kicker}>01 / BOOK FRAMING</T>
          <T variant="h2">What learners will encounter</T>
          <Field label="Book title" value={title} onChangeText={setTitle} maxLength={240} editable={!off} />
          <Field label="Introduction" value={introduction} onChangeText={setIntroduction} multiline maxLength={12000} editable={!off} />
          <Field label="Editorial note" value={editorialNote} onChangeText={setEditorialNote} multiline maxLength={4000} editable={!off} />
        </View>

        <View style={[s.card, !working && s.dim]}>
          <T style={s.kicker}>02 / LEARNING PATH</T>
          <T variant="h2">Chapters, lessons and practice</T>
          <T variant="small">Edit words and teaching prompts without changing the course structure. IDs, chapter order, lesson order and learning time are protected so learner progress stays connected.</T>
          {modules.map((m, mi) => (
            <Fold key={m.id} open={mi === 0} kicker={`Chapter ${mi + 1} · ${m.extended ? 'Extended track' : 'Core track'}`} title={m.title}
              sub={`${m.lessons.length} lessons · ${m.hours60} hours (60h path) · ${m.hours120} hours (120h path) · ID ${m.id}`}>
              <Field label="Chapter title" value={m.title} onChangeText={(v) => updateModule(mi, { title: v })} maxLength={240} editable={!off} />
              <T variant="label">Learning objectives</T>
              <T variant="small" style={s.tiny}>Keep each objective short and action-focused.</T>
              {m.objectives.map((o, oi) => <Field key={`${m.id}-o-${oi}`} label={`Objective ${oi + 1}`} value={o} multiline maxLength={1200} editable={!off}
                onChangeText={(v) => updateModule(mi, { objectives: m.objectives.map((x, k) => k === oi ? v : x) })} />)}
              <T variant="h3">Lessons</T>
              {m.lessons.map((l, li) => (
                <Fold key={l.id} kicker={`Lesson ${li + 1} · ${l.minutes} min · ${l.blocks.length} content blocks`} title={l.title} sub={`ID ${l.id}`}>
                  <Field label="Lesson title" value={l.title} onChangeText={(v) => updateLesson(mi, li, { title: v })} maxLength={240} editable={!off} />
                  <View style={s.checks}>
                    <T style={s.bold}>Check for understanding</T>
                    <T variant="small" style={s.tiny}>These prompts support different levels of thinking. Lesson and chapter structure stays fixed.</T>
                    {(['understand', 'apply', 'analyze'] as const).map((level) => <Field key={level} label={level[0]!.toUpperCase() + level.slice(1)} value={l.questions[level]} multiline maxLength={2000} editable={!off}
                      onChangeText={(v) => updateLesson(mi, li, { questions: { ...l.questions, [level]: v } })} />)}
                  </View>
                  <T style={s.bold}>Lesson content</T>
                  <T variant="small" style={s.tiny}>Use plain text in standard blocks. Authored sections have a separate HTML editor.</T>
                  {l.blocks.map((b, bi) => <BlockEditor key={`${l.id}-${bi}`} block={b} index={bi} disabled={off}
                    onChange={(patch) => updateBlock(mi, li, bi, patch)} onRemove={() => mapLesson(mi, li, (x) => ({ ...x, blocks: x.blocks.filter((_, k) => k !== bi) }))} />)}
                  <AddBlock disabled={off} onAdd={(type) => mapLesson(mi, li, (x) => ({ ...x, blocks: [...x.blocks, freshBlock(type)] }))} />
                </Fold>
              ))}
            </Fold>
          ))}
        </View>

        <View style={!working ? s.dim : undefined}>
          <Fold kicker="03 / Optional advanced settings" title="Presentation tokens" sub="For experienced editors: change the layout, cover style, navigation style and theme tokens. Leave this closed to keep the current look.">
            <Field label="Advanced presentation settings · JSON" value={presentationJson} onChangeText={setPresentationJson} multiline editable={!off} autoCapitalize="none" autoCorrect={false} style={s.mono} />
          </Fold>
        </View>
        {problem ? <View style={s.problem} accessibilityRole="alert"><CircleAlert size={16} color={colors.destructive} /><T style={s.problemText}>{problem}</T></View> : null}
        {notice ? <T style={s.notice} accessibilityLiveRegion="polite">{notice}</T> : null}
      </KeyboardScroll>
      <View style={s.footer}>
        <View style={s.row}><LockKeyhole size={14} color={colors.mutedForeground} /><T variant="small" style={[s.tiny, s.flex]}>Publishing shares this edition only with your assigned learners in this course.</T></View>
        {working && dirty ? <T variant="small" style={s.tiny}>Save your edits before publishing.</T> : null}
        <View style={s.rowWrap}>
          {working ? <>
            <Button variant="outline" icon={Save} onPress={save} disabled={pending || !dirty} loading={updateDraft.isPending}>{updateDraft.isPending ? 'Saving…' : 'Save draft'}</Button>
            <Button icon={Send} onPress={publish} disabled={pending || dirty} loading={publishDraft.isPending}>{publishDraft.isPending ? 'Publishing…' : 'Publish to learners'}</Button>
          </> : <Button icon={Check} disabled>Published</Button>}
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, paddingBottom: space.xxl, gap: space.lg },
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  topRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  tiny: { fontSize: 12, lineHeight: 17 },
  bold: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  mono: { fontFamily: fonts.mono, fontSize: 12 },
  label: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8, color: colors.mutedForeground },
  kicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: colors.accent },
  hero: { backgroundColor: colors.primary, borderRadius: radius.card, padding: space.xl, gap: 6 },
  heroKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, color: 'rgba(255,255,255,0.75)' },
  heroTitle: { fontFamily: fonts.black, fontSize: 26, lineHeight: 31, color: colors.white },
  heroSub: { fontSize: 14, lineHeight: 21, color: 'rgba(255,255,255,0.8)' },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.md },
  dim: { opacity: 0.8 },
  state: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  start: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, backgroundColor: 'rgba(238,231,216,0.5)', borderRadius: radius.md, padding: space.lg, gap: space.sm },
  fold: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.background, overflow: 'hidden' },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, minHeight: 52 },
  foldTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: colors.primary },
  foldBody: { borderTopWidth: 1, borderColor: colors.border, padding: space.md, gap: space.md, backgroundColor: colors.card },
  step: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: space.md, gap: space.sm },
  note: { backgroundColor: 'rgba(238,231,216,0.6)', borderRadius: 6, padding: space.md },
  blockFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, borderTopWidth: 1, borderColor: colors.border, paddingTop: space.md },
  add: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: 8, padding: space.md, gap: space.sm },
  checks: { backgroundColor: 'rgba(238,231,216,0.5)', borderRadius: 8, padding: space.md, gap: space.sm },
  problem: { flexDirection: 'row', gap: 8, borderWidth: 1, borderColor: 'rgba(199,35,46,0.3)', backgroundColor: 'rgba(199,35,46,0.05)', borderRadius: 8, padding: space.md },
  problemText: { flex: 1, fontSize: 14, color: colors.destructive },
  notice: { fontFamily: fonts.bold, fontSize: 14, color: colors.ledger },
  footer: { borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
});
