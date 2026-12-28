import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { BookOpenCheck, Check, Compass, Lightbulb, ShieldCheck, Sprout, X, type LucideIcon } from 'lucide-react-native';
import type { LearningReport } from '@workspace/api-client-react';
import { reportSummary } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Card } from '../../ui/Card';
import { T } from '../../ui/Text';

// Port of ReportView, ReportHeading and SharingNote in components/assessment/parts.tsx (the learner's own view).

const fmtDate =(v: string | null | undefined) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

function Section({ title, Icon, children }: { title: string; Icon: LucideIcon; children: ReactNode }) {
  return (
    <Card style={s.gapMd}>
      <View style={s.row}><Icon size={20} color={colors.primary} /><T accessibilityRole="header" style={s.sectionTitle}>{title}</T></View>
      {children}
    </Card>
  );
}

function Bullets({ items, tone }: { items: string[]; tone: string }) {
  if (!items.length) return <T variant="small">No items in this part.</T>;
  return <View style={s.gapSm}>{items.map((it, i) => <View key={i} style={s.bullet}><View style={[s.dot, { backgroundColor: tone }]} /><T style={s.flex}>{it}</T></View>)}</View>;
}

function GradientBar({ pct }: { pct: number }) {
  return (
    <View style={s.barTrack}>
      <Svg width={`${pct}%`} height="100%">
        <Defs><LinearGradient id="g" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={colors.ledger} /><Stop offset="1" stopColor={colors.turmeric} /></LinearGradient></Defs>
        <Rect width="100%" height="100%" rx="4" fill="url(#g)" />
      </Svg>
    </View>
  );
}

export function ReportHeading({ report, kicker }: { report: LearningReport; kicker: string }) {
  return (
    <View style={s.gapXs}>
      <T style={s.kicker}>{kicker.toUpperCase()}</T>
      <T variant="title">Learning report</T>
      <T variant="small">Saved on {fmtDate(report.completedAt)} · Version {report.version}</T>
    </View>
  );
}

export function SharingNote() {
  return (
    <View style={s.sharing}>
      <View style={s.row}><ShieldCheck size={16} color={colors.ledger} /><T style={s.sharingTitle}>Who can see this</T></View>
      {['Authorised admins can see your saved reports.', 'Admins cannot see your unfinished draft.', 'Only the teaching guidance goes to the AI tutor. Your answers do not.']
        .map((t) => <T key={t} style={s.sharingText}>• {t}</T>)}
    </View>
  );
}

export function ReportView({ report, audience = 'self' }: { report: LearningReport; audience?: 'self' | 'guide' }) {
  const you = audience === 'self';
  const { reasoning, selfRatings, highest, lowest, highNames, lowNames, interestScores, highestInterest, interestNames } = reportSummary(report);
  return (
    <View style={s.gapLg}>
      <View style={s.summary}>
        <T variant="h3">Quick summary</T>
        <T variant="small">This is a snapshot of your answers today. It does not give one total score.</T>
        {reasoning ? (
          <View style={s.box}>
            <T style={s.overline}>REASONING PRACTICE</T>
            <T style={s.big}>{reasoning.score} of {reasoning.maxScore} correct</T>
            <T variant="small">See the question notes below to find what to practise.</T>
          </View>
        ) : null}
        {selfRatings.length > 0 ? (
          <View style={s.box}>
            <T style={s.overline}>YOUR SELF-RATINGS</T>
            {highest === lowest ? <T style={s.body}>Your ratings were similar across these areas.</T> : (
              <>
                <T style={s.body}><T style={[s.body, s.bold]}>Highest today:</T> {highNames.join(', ')}</T>
                <T style={s.body}><T style={[s.body, s.bold]}>May need practice:</T> {lowNames.join(', ')}</T>
              </>
            )}
            <T variant="small" style={s.tiny}>Each area uses 3 answers. These are your reports, not observed results.</T>
          </View>
        ) : null}
        {interestScores.length > 0 ? (
          <View style={s.box}>
            <T style={s.overline}>ACTIVITIES YOU RATED MOST HIGHLY</T>
            <T style={s.body}>{highestInterest > 0 ? interestNames.join(', ') : 'No activity group stood out yet. You can explore any group that interests you.'}</T>
            <T variant="small" style={s.tiny}>These ratings suggest activities to explore. They do not decide your career.</T>
          </View>
        ) : null}
      </View>

      <Section title={you ? 'Your answers by area' : 'Answers by area'} Icon={Sprout}>
        <T variant="small">Each score has its own meaning. Do not add them together. Study scores use 3 answers and show what you reported, not a test of your behavior.</T>
        {report.dimensions.map((d) => {
          const pct = d.maxScore > 0 ? Math.max(0, Math.min(100, (d.score / d.maxScore) * 100)) : 0;
          return (
            <View key={d.id} style={s.dimension}>
              <View style={s.row}>
                <T style={[s.flex, s.bold]}>{d.title}</T>
                <T style={s.score}>{Math.round(d.score)}<T variant="small"> / {d.maxScore}</T></T>
              </View>
              <View accessibilityRole="image" accessibilityLabel={`${d.title}: ${Math.round(d.score)} of ${d.maxScore}`}><GradientBar pct={pct} /></View>
              <T style={s.body}>{d.interpretation}</T>
              {d.evidence?.length ? (
                <View style={s.evidence}>
                  <T style={s.evidenceHead}>YOUR ANSWERS</T>
                  {d.evidence.map((e, i) => (
                    <View key={i} style={s.evidenceRow}><T style={[s.body, s.flex]}>{e.prompt}</T><T style={[s.body, s.boldPrimary]}>{e.response}</T></View>
                  ))}
                </View>
              ) : null}
              <View style={s.row}><Lightbulb size={16} color={colors.ledger} style={s.mt2} /><T style={[s.body, s.flex, { color: colors.ledger }]}>{d.suggestion}</T></View>
            </View>
          );
        })}
      </Section>

      {report.reasoning.length > 0 ? (
        <Section title="Reasoning practice" Icon={BookOpenCheck}>
          <T variant="small">{report.reasoning.filter((r) => r.correct).length} of {report.reasoning.length} correct. Read each explanation. This is practice, not an IQ test.</T>
          {report.reasoning.map((r, i) => (
            <View key={r.questionId} style={s.question}>
              <View style={[s.mark, { backgroundColor: r.correct ? colors.ledgerSoft : '#e5532e26' }]}>
                {r.correct ? <Check size={16} color={colors.ledger} /> : <X size={16} color={colors.accent} />}
              </View>
              <View style={[s.flex, s.gapXs]}>
                <T style={[s.body, s.bold]}>{i + 1}. {r.prompt}</T>
                <T style={s.body}>{you ? 'You chose' : 'Chosen'}: <T style={[s.body, s.bold]}>{r.selected || 'No answer'}</T></T>
                {r.skill ? <T style={s.skill}>Skill checked: {r.skill}</T> : null}
                {!r.correct ? <T style={s.body}>Correct answer: <T style={[s.body, s.bold, { color: colors.ledger }]}>{r.correctAnswer}</T></T> : null}
                <T variant="small">{r.explanation}</T>
              </View>
            </View>
          ))}
        </Section>
      ) : null}

      <Section title="Strengths to use" Icon={Check}><Bullets items={report.strengths} tone={colors.ledger} /></Section>
      <Section title="Areas to grow" Icon={Sprout}><Bullets items={report.growthAreas} tone={colors.accent} /></Section>
      <Section title="Next steps" Icon={Compass}>
        {report.nextSteps.map((st, i) => (
          <View key={i} style={s.bullet}><View style={s.step}><T style={s.stepText}>{i + 1}</T></View><T style={s.flex}>{st}</T></View>
        ))}
      </Section>

      {report.careers.length > 0 ? (
        <Section title="Career ideas to explore" Icon={Compass}>
          <T variant="small">These ideas come from interest groups. They are ideas to explore. They do not decide eligibility.</T>
          {report.careers.map((c) => (
            <View key={c.title} style={s.career}>
              <T style={s.careerTitle}>{c.title}</T>
              {typeof c.interestScore === 'number' && typeof c.interestMax === 'number' ? <T style={s.interest}>Interest rating: {c.interestScore} of {c.interestMax} across 2 activities</T> : null}
              <T style={s.body}>{c.reason}</T>
              {c.skills.length ? <View style={s.chips}>{c.skills.map((sk) => <View key={sk} style={s.chip}><T style={s.chipText}>{sk}</T></View>)}</View> : null}
              <T style={s.body}><T style={[s.body, s.bold]}>Try a project: </T>{c.project}</T>
              <T variant="small"><T variant="small" style={[s.bold, { color: colors.foreground }]}>Ask a counsellor: </T>{c.counsellorQuestion}</T>
            </View>
          ))}
        </Section>
      ) : null}

      {report.scenarioInsights?.length ? (
        <Section title="Your choices in real-life situations" Icon={Compass}>
          <T variant="small">These answers have no right or wrong score. They show which first steps you chose today.</T>
          <Bullets items={report.scenarioInsights} tone={colors.primary} />
        </Section>
      ) : null}

      {report.teachingPlan.length > 0 ? (
        <Section title={you ? 'How Adhya will teach you' : 'Teaching guidance'} Icon={Lightbulb}>
          <Bullets items={report.teachingPlan} tone={colors.primary} />
          <T variant="small" style={s.tiny}>Only this teaching guidance goes to the AI tutor.</T>
        </Section>
      ) : null}

      <View style={s.method}>
        <T style={s.bold}>How this report was made</T>
        <T variant="small">{report.methodology}</T>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  mt2: { marginTop: 3 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  gapXs: { gap: 4 },
  gapSm: { gap: space.sm },
  gapMd: { gap: space.md },
  gapLg: { gap: space.lg },
  bold: { fontFamily: fonts.bold },
  boldPrimary: { fontFamily: fonts.bold, color: colors.primary },
  body: { fontSize: 14, lineHeight: 21 },
  tiny: { fontSize: 12 },
  kicker: { fontFamily: fonts.black, fontSize: 12, letterSpacing: 2, color: colors.accent },
  sectionTitle: { flex: 1, fontFamily: fonts.black, fontSize: 18, lineHeight: 24, color: colors.primary },
  summary: { gap: space.md, borderWidth: 1, borderColor: '#202b6f26', backgroundColor: colors.secondary, borderRadius: radius.card, padding: space.lg },
  box: { gap: 4, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
  overline: { fontFamily: fonts.black, fontSize: 11, letterSpacing: 0.6, color: colors.accent },
  big: { fontFamily: fonts.black, fontSize: 20, lineHeight: 26, color: colors.primary },
  dimension: { gap: space.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#f8f4ed99', borderRadius: radius.lg, padding: space.lg },
  score: { fontFamily: fonts.black, fontSize: 14, color: colors.primary },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: colors.muted, overflow: 'hidden' },
  evidence: { gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.md },
  evidenceHead: { fontFamily: fonts.black, fontSize: 11, letterSpacing: 0.6, color: colors.mutedForeground },
  evidenceRow: { flexDirection: 'row', gap: space.lg },
  question: { flexDirection: 'row', gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.lg },
  mark: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  skill: { fontFamily: fonts.bold, fontSize: 12, color: colors.accent },
  bullet: { flexDirection: 'row', gap: space.md },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 9 },
  step: { width: 24, height: 24, borderRadius: 6, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.primaryForeground },
  career: { gap: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: '#f8f4ed99', borderRadius: radius.lg, padding: space.lg },
  careerTitle: { fontFamily: fonts.black, fontSize: 16, color: colors.primary },
  interest: { fontFamily: fonts.bold, fontSize: 12, color: colors.ledger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.full, backgroundColor: colors.ledgerSoft, paddingHorizontal: 10, paddingVertical: 2 },
  chipText: { fontFamily: fonts.bold, fontSize: 12, color: colors.ledger },
  sharing: { gap: 4, borderRadius: radius.card, backgroundColor: colors.ledgerSoft, padding: space.lg },
  sharingTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.ledger },
  sharingText: { fontSize: 14, lineHeight: 21, color: colors.ledger },
  method: { gap: space.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#eee7d880', borderRadius: radius.card, padding: space.lg },
});
