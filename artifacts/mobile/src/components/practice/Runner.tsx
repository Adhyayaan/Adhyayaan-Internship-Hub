import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react-native';
import { getListPracticeQueryKey, useSubmitPractice, type PracticeAttempt } from '@workspace/api-client-react';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { T } from '../../ui/Text';
import { DiffDots, QuestionMeta } from './Visuals';

// Port of Runner in pages/practice.tsx: one question at a time, a palette, submit when all are answered.
export function Runner({ a, title, onDone }: { a: PracticeAttempt; title: string; onDone: () => void }) {
  const submit = useSubmitPractice();
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const q = a.questions[step]!;
  const answered = a.questions.filter((x) => answers[x.id] !== undefined).length;
  const all = answered === a.questions.length;

  const send = async () => {
    if (!all) return setErr('Answer all questions before submitting.');
    setErr(null);
    try {
      const res = await submit.mutateAsync({ id: a.id, data: { answers: a.questions.map((x) => ({ questionId: x.id, selectedIndex: answers[x.id]! })) } });
      qc.setQueryData<PracticeAttempt[]>(getListPracticeQueryKey(), (old) => (old ? old.map((o) => (o.id === res.id ? res : o)) : old));
      await qc.invalidateQueries();
    } catch (e) {
      setErr(errMsg(e));
    }
  };

  return (
    <Card style={s.card}>
      <View style={s.head}>
        <View style={s.flex}>
          <T style={s.kicker}>IN PROGRESS · {a.language === 'bn' ? 'বাংলা' : 'English'}</T>
          <T variant="h3">{title}</T>
        </View>
        <View style={s.headActions}><DiffDots n={a.difficulty} /><Button variant="outline" size="sm" onPress={onDone}>Close set</Button></View>
      </View>

      <View style={s.body}>
        <QuestionMeta n={step + 1} level={q.cognitiveLevel} difficulty={a.difficulty} concept={q.concept} />
        <T style={s.question}>{q.question}</T>
        <View accessibilityRole="radiogroup" accessibilityLabel={`Answer options for question ${step + 1}`} style={s.options}>
          {q.options.map((o, i) => {
            const sel = answers[q.id] === i;
            return (
              <Pressable key={i} accessibilityRole="radio" accessibilityState={{ checked: sel }} onPress={() => setAnswers({ ...answers, [q.id]: i })} style={[s.option, sel && s.optionOn]}>
                <T style={s.optNo}>{i + 1}</T>
                <View style={s.optRule} />
                <T style={[s.optText, s.flex]}>{o}</T>
                <View style={[s.radio, sel && { borderColor: colors.primary }]}>{sel ? <View style={s.radioDot} /> : null}</View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={s.palette} accessibilityLabel="Question palette">
        <View style={s.paletteHead}>
          <T style={s.paletteTitle}>Questions</T>
          <T variant="small" style={s.tiny}>{answered} of {a.questions.length} answered</T>
        </View>
        <View style={s.grid}>
          {a.questions.map((x, i) => {
            const done = answers[x.id] !== undefined;
            const here = i === step;
            return (
              <Pressable key={x.id} onPress={() => setStep(i)} accessibilityRole="button" accessibilityLabel={`Question ${i + 1}${done ? ', answered' : ''}`} accessibilityState={{ selected: here }}
                style={[s.cell, here ? s.cellHere : done ? s.cellDone : null]}>
                <T style={[s.cellText, (here || done) && { color: colors.primary }]}>{i + 1}</T>
                <View style={[s.cellDot, { backgroundColor: done ? colors.primary : colors.border }]} />
              </Pressable>
            );
          })}
        </View>
        <View style={s.legend}>
          <View style={s.legendRow}><View style={[s.legendDot, { backgroundColor: colors.primary }]} /><T variant="small" style={s.tiny}>Answered</T></View>
          <View style={s.legendRow}><View style={[s.legendDot, { backgroundColor: colors.border }]} /><T variant="small" style={s.tiny}>Not answered yet</T></View>
        </View>
        <T variant="small" style={s.tiny}>The question set is saved. Your answers are saved only when you submit all {a.questions.length}.</T>
      </View>

      <View style={s.foot}>
        <Button variant="outline" icon={ArrowLeft} onPress={() => setStep(step - 1)} disabled={step === 0}>Back</Button>
        {step < a.questions.length - 1
          ? <Button onPress={() => setStep(step + 1)}>Next</Button>
          : <Button variant="accent" onPress={send} disabled={!all} loading={submit.isPending}>Submit for scoring</Button>}
      </View>
      {err ? <T role="alert" variant="small" style={s.err}>{err}</T> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  flex: { flex: 1, minWidth: 0 },
  tiny: { fontSize: 12, lineHeight: 17 },
  head: { gap: space.md, borderBottomWidth: 1, borderColor: colors.border, padding: space.lg },
  headActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  kicker: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 1.8, color: colors.accent },
  body: { padding: space.lg, gap: space.lg },
  question: { fontSize: 17, lineHeight: 27 },
  options: { gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 10 },
  optionOn: { borderColor: colors.primary, backgroundColor: 'rgba(32,43,111,0.05)' },
  optNo: { width: 16, fontFamily: fonts.bold, fontSize: 14, color: colors.foreground, opacity: 0.8 },
  optRule: { width: 1, height: 24, backgroundColor: colors.border, marginHorizontal: 14 },
  optText: { fontSize: 15, lineHeight: 21 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border, marginLeft: 12, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  palette: { borderTopWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(248,244,237,0.4)', padding: space.lg, gap: space.md },
  paletteHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  paletteTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '18%', height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  cellHere: { borderColor: colors.primary, borderWidth: 2 },
  cellDone: { borderColor: 'rgba(32,43,111,0.25)', backgroundColor: 'rgba(32,43,111,0.08)' },
  cellText: { fontFamily: fonts.bold, fontSize: 14, color: colors.foreground, opacity: 0.85 },
  cellDot: { position: 'absolute', bottom: 5, width: 6, height: 6, borderRadius: 3 },
  legend: { gap: 4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  foot: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, borderTopWidth: 1, borderColor: colors.border, padding: space.lg },
  err: { marginHorizontal: space.lg, marginBottom: space.lg, padding: space.md, borderRadius: radius.md, backgroundColor: 'rgba(199,35,46,0.1)', color: colors.destructive },
});
