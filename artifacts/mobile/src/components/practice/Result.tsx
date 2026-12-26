import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ArrowLeft, Check, X } from 'lucide-react-native';
import type { PracticeAttempt } from '@workspace/api-client-react';
import { DIFF, PRACTICE_MOVES, practiceContext } from '../../shared';
import { Coach, CoachToggle } from '../app/Coach';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { T } from '../../ui/Text';
import { QuestionMeta, Solution } from './Visuals';

// Port of Result in pages/practice.tsx.
export function Result({ a, title, onClose, scrollTo }: { a: PracticeAttempt; title: string; onClose: () => void; scrollTo: (y: number) => void }) {
  const fb = useMemo(() => Object.fromEntries(a.feedback.map((f) => [f.questionId, f])), [a.feedback]);
  const total = a.questions.length;
  const score = a.score ?? 0;
  const dir = a.nextDifficulty > a.difficulty ? 'stepping up' : a.nextDifficulty < a.difficulty ? 'easing back' : 'holding steady';
  // Where this section and each question sit in the page, for the jump chips.
  const top = useRef(0);
  const [coach, setCoach] = useState(false);
  const at = useRef<Record<string, number>>({});

  return (
    <View style={s.wrap} onLayout={(e) => { top.current = e.nativeEvent.layout.y; }}>
      <Button variant="outline" icon={ArrowLeft} onPress={onClose} style={s.self}>Back to practice</Button>
      <View style={s.hero}>
        <View style={s.heroTop}>
          <T style={s.score}>{score}<T style={s.scoreOf}> / {total}</T></T>
          <T numberOfLines={1} style={[s.heroKicker, s.flex]}>RESULT · {title}</T>
        </View>
        <View accessibilityLabel="Jump to a question" style={s.jumps}>
          {a.questions.map((q, i) => {
            const ok = fb[q.id]?.correct;
            return (
              <Pressable key={q.id} accessibilityRole="link" accessibilityLabel={`Question ${i + 1}, ${ok ? 'correct' : 'incorrect'}`}
                onPress={() => scrollTo(top.current + (at.current[q.id] ?? 0) - space.lg)} style={[s.jump, ok ? s.jumpOk : s.jumpBad]}>
                <T style={s.jumpText}>{i + 1}<T style={s.jumpMark}>{ok ? '✓' : '✕'}</T></T>
              </Pressable>
            );
          })}
        </View>
        <T style={s.heroNote}><T style={[s.heroNote, s.bold, { color: colors.primaryForeground }]}>Suggested level: {DIFF[a.nextDifficulty]}</T> <T style={[s.heroNote, { color: '#f4c04a' }]}>({dir})</T></T>
      </View>
      <View style={s.formative}><T variant="small" style={{ color: colors.foreground }}>Formative practice only, not official grading. Answer keys are AI-generated and can be mistaken; check anything doubtful with your mentor.</T></View>

      {a.questions.map((q, i) => {
        const f = fb[q.id];
        const ok = !!f?.correct;
        return (
          <View key={q.id} onLayout={(e) => { at.current[q.id] = e.nativeEvent.layout.y; }}>
            <Card style={s.article}>
              <View style={s.body}>
                <QuestionMeta n={i + 1} level={q.cognitiveLevel} difficulty={a.difficulty} concept={q.concept} tone={ok ? 'correct' : 'wrong'} />
                <T style={s.question}>{q.question}</T>
                {f ? (
                  <View style={s.dl}>
                    <View style={s.dlRow}>
                      <View style={[s.dlCell, s.flex]}>
                        <T style={s.dt}>Status</T>
                        <View style={s.status}>{ok ? <Check size={16} color={colors.ledger} /> : <X size={16} color={colors.destructive} />}<T style={[s.dt, { color: ok ? colors.ledger : colors.destructive }]}>{ok ? 'Correct' : 'Incorrect'}</T></View>
                      </View>
                      <View style={[s.dlCell, s.flex]}><T style={s.dt}>Your answer</T><T>{f.selectedIndex >= 0 ? f.selectedIndex + 1 : '—'}</T></View>
                    </View>
                    <View style={s.key}><T variant="small" style={{ color: colors.foreground }}>Correct answer: <T variant="small" style={[s.bold, { color: colors.foreground }]}>{f.correctIndex + 1}</T></T></View>
                  </View>
                ) : null}
                <View style={s.options}>
                  {q.options.map((o, oi) => {
                    const isCorrect = f?.correctIndex === oi;
                    const isMine = f?.selectedIndex === oi;
                    return (
                      <View key={oi} style={[s.option, isCorrect ? s.optCorrect : isMine ? s.optMine : null]}>
                        <T style={s.optNo}>{oi + 1}</T>
                        <View style={s.optRule} />
                        <T style={[s.optText, s.flex]}>{o}</T>
                        {isMine || isCorrect ? (
                          <View style={s.marks}>
                            {isCorrect ? <View style={s.status}><Check size={14} color={colors.ledger} /><T style={[s.mark, { color: colors.ledger }]}>Correct answer</T></View> : null}
                            {isMine && !isCorrect ? <View style={s.status}><X size={14} color={colors.destructive} /><T style={[s.mark, { color: colors.destructive }]}>Your answer</T></View> : null}
                            {isMine && isCorrect ? <T style={[s.mark, { color: colors.mutedForeground }]}>Your answer</T> : null}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              </View>
              {f?.explanation ? (
                <View style={s.solution} accessibilityLabel={`Solution to question ${i + 1}`}>
                  <T variant="h3">Solution</T>
                  <Solution text={f.explanation} />
                </View>
              ) : null}
            </Card>
          </View>
        );
      })}
      {a.score !== null ? (
        <View style={s.coach}>
          <CoachToggle open={coach} onPress={() => setCoach((o) => !o)} label="Work through my mistakes" />
          {coach ? (
            <Coach contextKey={`practice:${a.id}`} contextLabel={`Practice result · ${title} · ${score}/${total}`} courseId={a.courseId}
              moves={PRACTICE_MOVES} getContext={() => practiceContext(a, title)}
              intro="Uses only this submitted set and the feedback you can already see." onClose={() => setCoach(false)} />
          ) : null}
        </View>
      ) : null}
      <Button variant="outline" icon={ArrowLeft} onPress={onClose} style={s.self}>Back to practice</Button>
    </View>
  );
}

const s = StyleSheet.create({
  coach: { gap: space.md },
  wrap: { gap: space.lg },
  flex: { flex: 1, minWidth: 0 },
  self: { alignSelf: 'flex-start' },
  bold: { fontFamily: fonts.bold },
  hero: { backgroundColor: colors.primary, borderRadius: radius.card, paddingHorizontal: space.lg, paddingVertical: 14, gap: space.md },
  heroTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  score: { fontFamily: fonts.black, fontSize: 36, lineHeight: 40, color: colors.primaryForeground },
  scoreOf: { fontFamily: fonts.bold, fontSize: 18, color: 'rgba(252,249,243,0.55)' },
  heroKicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.5, color: 'rgba(252,249,243,0.65)' },
  jumps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  jump: { minWidth: 40, height: 40, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  jumpOk: { borderColor: colors.ledger, backgroundColor: 'rgba(44,109,106,0.35)' },
  jumpBad: { borderColor: '#f07a7a', backgroundColor: 'rgba(222,64,64,0.3)' },
  jumpText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primaryForeground },
  jumpMark: { fontSize: 10, color: colors.primaryForeground },
  heroNote: { fontSize: 14, lineHeight: 20, color: 'rgba(252,249,243,0.8)' },
  formative: { borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(229,83,46,0.6)', backgroundColor: 'rgba(229,83,46,0.05)', borderRadius: radius.lg, padding: space.md },
  article: { padding: 0, overflow: 'hidden' },
  body: { padding: space.lg, gap: space.lg },
  question: { fontSize: 17, lineHeight: 27 },
  dl: { gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: 'rgba(248,244,237,0.6)', padding: 8 },
  dlRow: { flexDirection: 'row', gap: 8 },
  dlCell: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, paddingHorizontal: 10, paddingVertical: 10 },
  dt: { fontFamily: fonts.bold, fontSize: 13 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  key: { borderRadius: radius.md, backgroundColor: 'rgba(238,231,216,0.6)', paddingVertical: 8, alignItems: 'center' },
  options: { gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 10 },
  optCorrect: { borderColor: 'rgba(44,109,106,0.6)', backgroundColor: colors.ledgerSoft },
  optMine: { borderColor: 'rgba(199,35,46,0.5)', backgroundColor: 'rgba(199,35,46,0.07)' },
  optNo: { width: 16, fontFamily: fonts.bold, fontSize: 14, opacity: 0.8 },
  optRule: { width: 1, height: 24, backgroundColor: colors.border, marginHorizontal: 14 },
  optText: { fontSize: 15, lineHeight: 21 },
  marks: { marginLeft: 10, alignItems: 'flex-end', gap: 4 },
  mark: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  solution: { borderTopWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(248,244,237,0.4)', padding: space.lg, gap: 10 },
});
