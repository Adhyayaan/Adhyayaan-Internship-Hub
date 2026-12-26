import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { ArrowRight, Check, CircleCheck, Clapperboard, Clock, Compass, Sparkles } from 'lucide-react-native';
import {
  getGetLearningProfileQueryKey, getGetProfileCourseMatchesQueryKey, useGetLearningProfile, useGetProfileCourseMatches, useGetReelsLearnedToday,
} from '@workspace/api-client-react';
import { useAuth } from '../../lib/auth';
import { coreProfilePercent, fmtProfileDate, profileNextStep, profileText } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Skeleton } from '../../ui/bits';
import { T } from '../../ui/Text';

// Ports of ProfileNudge, LearnedTodayBanner and CourseMatches. Each hides itself when it has nothing to say.
const go = (href: string) => () => router.push(href as never);

export function ProfileNudge() {
  const q = useGetLearningProfile({ query: { queryKey: getGetLearningProfileQueryKey() } });
  const step = profileNextStep(q.data);
  if (!q.data || !step) return null;
  if (step.kind === 'core') {
    const pct = coreProfilePercent(q.data);
    const c = 2 * Math.PI * 21;
    return (
      <View style={styles.nudge}>
        <View style={styles.ring} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={40} height={40} viewBox="0 0 48 48" style={{ transform: [{ rotate: '-90deg' }] }}>
            <Circle cx="24" cy="24" r="21" fill="none" strokeWidth={3.5} stroke="rgba(255,255,255,0.15)" />
            <Circle cx="24" cy="24" r="21" fill="none" strokeWidth={3.5} stroke={colors.turmeric} strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} />
          </Svg>
          <T style={styles.ringText}>{pct}%</T>
        </View>
        <View style={styles.flex}>
          <T style={styles.nudgeText}><T style={[styles.nudgeText, styles.bold]}>Complete your profile.</T> <T style={[styles.nudgeText, { opacity: 0.75 }]}>Help Adhya understand how you learn.</T></T>
          <View style={styles.nudgeBar} accessibilityRole="progressbar" accessibilityLabel="Learning profile completed" accessibilityValue={{ min: 0, max: 100, now: pct }}>
            <View style={[styles.nudgeFill, { width: `${pct}%` }]} />
          </View>
        </View>
        <Button size="sm" variant="secondary" style={styles.nudgeCta} onPress={go(step.href)}>{step.inProgress ? 'Continue' : 'Start'}</Button>
      </View>
    );
  }
  const overdue = step.dueAt ? Date.parse(step.dueAt) < Date.now() : false;
  return (
    <Card style={styles.full}>
      <View style={styles.row}>
        <View style={[styles.iconBox, { backgroundColor: overdue ? '#fbe9ea' : colors.ledgerSoft }]}><Clock size={20} color={overdue ? colors.destructive : colors.ledger} /></View>
        <T style={[styles.flex, styles.small14]}>
          <T style={[styles.small14, styles.bold, { color: colors.primary }]}>Learning profile, part 2.</T>{' '}
          <T style={[styles.small14, { color: colors.mutedForeground }]}>Interests, puzzles and real situations, about {step.minutes} minutes.</T>
          {step.dueAt ? <T style={[styles.small14, overdue && { color: colors.destructive, fontFamily: fonts.bold }]}> {profileText('en', overdue ? 'overdue' : 'dueBy', { date: fmtProfileDate(step.dueAt, 'en') })}.</T> : null}
        </T>
      </View>
      <View style={styles.actions}>
        <Button size="sm" variant="ghost" onPress={go('/learning-profile')}>View profile</Button>
        <Button size="sm" icon={ArrowRight} onPress={go(step.href)}>{step.inProgress ? 'Continue' : 'Start part 2'}</Button>
      </View>
    </Card>
  );
}

export function LearnedTodayBanner() {
  const { user } = useAuth();
  const canWatch = !!user && !user.isGuide && !user.isAdmin;
  const today = useGetReelsLearnedToday({ query: { enabled: canWatch } });
  if (!canWatch || !today.data || today.data.totalCount === 0) return null;
  const { reelsCompletedToday: n, reels } = today.data;
  const shown = reels.slice(0, 3);
  return (
    <Card style={styles.full}>
      <View style={styles.row}>
        <View style={[styles.iconRound, { backgroundColor: n ? 'rgba(44,109,106,0.12)' : colors.secondary }]}>
          {n ? <CircleCheck size={20} color={colors.ledger} /> : <Clapperboard size={20} color={colors.primary} />}
        </View>
        <View style={styles.flex}>
          <T variant="label" style={{ color: colors.primary }}>{n === 0 ? 'No reels watched yet today' : `You learned from ${n} ${n === 1 ? 'reel' : 'reels'} today`}</T>
          {n === 0
            ? <T variant="small">A reel takes about a minute. Watch one to learn something new before you start work.</T>
            : <T variant="small" numberOfLines={2}>{shown.map((r) => r.title).join(' · ')}{reels.length > shown.length ? ` and ${reels.length - shown.length} more` : ''}</T>}
        </View>
      </View>
      <Button variant={n ? 'outline' : 'default'} icon={ArrowRight} onPress={go('/reels')} style={styles.selfStart}>{n ? 'Watch another' : 'Watch a reel'}</Button>
    </Card>
  );
}

const NOTE = {
  subject: { text: 'Based on your subject. Build your learning profile for matches that fit how you learn and what you enjoy.', href: '/onboarding', cta: 'Build your profile' },
  partOne: { text: 'Based on your subject, goals and part 1. Part 2 adds the kinds of work you enjoy for sharper matches.', href: '/learning-profile/test/2', cta: 'Do part 2' },
  full: { text: 'Based on your subject, goals, study time and the kinds of work you enjoy.', href: null, cta: null },
} as const;

export function CourseMatches() {
  const q = useGetProfileCourseMatches({ query: { queryKey: getGetProfileCourseMatchesQueryKey() } });
  if (q.isError || (q.data && !q.data.items.length)) return null;
  const note = q.data ? NOTE[q.data.basedOn] : null;
  return (
    <Card style={styles.matches}>
      <View style={styles.row}>
        <View style={[styles.iconBox, { backgroundColor: '#fbe6e0' }]}><Compass size={20} color={colors.accent} /></View>
        <View style={styles.flex}>
          <T variant="h2" accessibilityRole="header">Internships that fit you</T>
          <T variant="small">{note?.text ?? 'Finding internships that suit you…'}</T>
        </View>
      </View>
      <View style={styles.actions}>
        {note?.href ? <Button size="sm" variant="outline" onPress={go(note.href)}>{note.cta}</Button> : null}
        <Button size="sm" variant="ghost" onPress={go('/explore')}>All internships</Button>
      </View>
      {q.isLoading || !q.data ? <Skeleton height={180} /> : q.data.items.map(({ course, fit, reasons }, i) => (
        <View key={course.id} style={[styles.match, i === 0 && styles.matchBest]}>
          <View style={styles.row}>
            <View style={[styles.fit, fit === 'best' ? { backgroundColor: colors.accent } : { backgroundColor: colors.secondary }]}>
              {fit === 'best' ? <Sparkles size={12} color={colors.accentForeground} /> : null}
              <T style={[styles.fitText, { color: fit === 'best' ? colors.accentForeground : colors.primary }]}>{fit === 'best' ? 'Best fit' : 'Good fit'}</T>
            </View>
            <View style={[styles.row, styles.end]}><Clock size={14} color={colors.mutedForeground} /><T variant="small">{course.hours} h</T></View>
          </View>
          <T variant="label" style={{ color: colors.primary, fontSize: 16, lineHeight: 22 }}>{course.title}</T>
          <T variant="small">{course.category} · {course.mode}</T>
          {reasons.map((r) => (
            <View key={r} style={styles.reason}><Check size={14} color={colors.ledger} strokeWidth={3} /><T style={[styles.flex, styles.small13]}>{r}</T></View>
          ))}
          <Button variant="link" size="sm" icon={ArrowRight} onPress={go(`/courses/${course.id}`)} style={styles.selfStart}>View internship</Button>
        </View>
      ))}
      <T variant="small" style={{ fontSize: 11 }}>Suggestions to explore, not a decision about what you can do.</T>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontFamily: fonts.bold },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  end: { marginLeft: 'auto', gap: 4 },
  selfStart: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  small14: { fontSize: 14, lineHeight: 20 },
  small13: { fontSize: 13, lineHeight: 18 },
  nudge: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md, backgroundColor: colors.primary, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.md },
  ring: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  ringText: { position: 'absolute', fontFamily: fonts.bold, fontSize: 11, color: colors.primaryForeground },
  nudgeText: { fontSize: 14, lineHeight: 20, color: colors.primaryForeground },
  nudgeBar: { marginTop: 6, height: 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' },
  nudgeFill: { height: '100%', borderRadius: 999, backgroundColor: colors.turmeric },
  nudgeCta: { backgroundColor: colors.turmeric, borderColor: colors.turmeric },
  full: { gap: space.md, padding: space.lg },
  iconBox: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  iconRound: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  matches: { gap: space.md },
  match: { gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.white, padding: space.lg },
  matchBest: { borderColor: 'rgba(229,83,46,0.5)' },
  fit: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  fitText: { fontFamily: fonts.bold, fontSize: 11 },
  reason: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
});
