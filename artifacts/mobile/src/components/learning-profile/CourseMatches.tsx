import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { ArrowRight, Check, Clock, Compass, Sparkles } from 'lucide-react-native';
import { getGetProfileCourseMatchesQueryKey, useGetProfileCourseMatches } from '@workspace/api-client-react';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { T } from '../../ui/Text';
import { Skeleton } from '../../ui/bits';

// Port of components/learning-profile/course-matches.tsx.

const NOTE = {
  subject: { text: 'Based on your subject. Build your learning profile for matches that fit how you learn and what you enjoy.', href: '/onboarding', cta: 'Build your profile' },
  partOne: { text: 'Based on your subject, goals and part 1. Part 2 adds the kinds of work you enjoy for sharper matches.', href: '/learning-profile/test/2', cta: 'Do part 2' },
  full: { text: 'Based on your subject, goals, study time and the kinds of work you enjoy.', href: null, cta: null },
} as const;

/** "Internships that fit you": profile-based suggestions for a student who has not joined one yet. */
export function CourseMatches() {
  const q = useGetProfileCourseMatches({ query: { queryKey: getGetProfileCourseMatchesQueryKey() } });
  if (q.isError || (q.data && !q.data.items.length)) return null;
  const note = q.data ? NOTE[q.data.basedOn] : null;
  return (
    <Card style={s.card}>
      <View style={s.head}>
        <View style={s.icon}><Compass size={20} color={colors.accent} /></View>
        <View style={s.flex}>
          <T variant="h2" accessibilityRole="header">Internships that fit you</T>
          <T variant="small">{note?.text ?? 'Finding internships that suit you…'}</T>
        </View>
      </View>
      <View style={s.actions}>
        {note?.href ? <Button size="sm" variant="outline" style={s.white} onPress={() => router.push(note.href as Href)}>{note.cta}</Button> : null}
        <Button size="sm" variant="ghost" onPress={() => router.push('/explore')}>All internships</Button>
      </View>
      {q.isLoading || !q.data ? [0, 1].map((i) => <Skeleton key={i} height={160} />) : q.data.items.map(({ course, fit, reasons }, i) => (
        <Pressable key={course.id} onPress={() => router.push(`/courses/${course.id}`)} accessibilityRole="link" style={[s.match, i === 0 && s.first]}>
          <View style={s.row}>
            <View style={[s.fit, fit === 'best' && s.best]}>
              {fit === 'best' ? <Sparkles size={12} color={colors.accentForeground} /> : null}
              <T style={[s.fitText, fit === 'best' && { color: colors.accentForeground }]}>{fit === 'best' ? 'Best fit' : 'Good fit'}</T>
            </View>
            <View style={s.hours}><Clock size={14} color={colors.mutedForeground} /><T variant="small" style={s.tiny}>{course.hours} h</T></View>
          </View>
          <T style={s.title}>{course.title}</T>
          <T variant="small" style={s.tiny}>{course.category} · {course.mode}</T>
          {reasons.map((r) => <View key={r} style={s.reason}><Check size={14} color={colors.ledger} strokeWidth={3} style={s.mt2} /><T style={s.reasonText}>{r}</T></View>)}
          <View style={s.view}><T style={s.viewText}>View internship</T><ArrowRight size={16} color={colors.accent} /></View>
        </Pressable>
      ))}
      <T variant="small" style={s.tiny}>Suggestions to explore, not a decision about what you can do.</T>
    </Card>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  mt2: { marginTop: 3 },
  tiny: { fontSize: 12 },
  white: { backgroundColor: colors.white },
  card: { gap: space.md },
  head: { flexDirection: 'row', gap: space.md },
  icon: { width: 40, height: 40, borderRadius: radius.md + 2, backgroundColor: '#e5532e1a', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  match: { gap: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: radius.lg, padding: space.lg },
  first: { borderColor: '#e5532e80' },
  row: { flexDirection: 'row', alignItems: 'center' },
  fit: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: 8, paddingVertical: 2 },
  best: { backgroundColor: colors.accent },
  fitText: { fontFamily: fonts.black, fontSize: 11, lineHeight: 15, color: colors.primary },
  hours: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
  title: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.primary, marginTop: 4 },
  reason: { flexDirection: 'row', gap: space.sm },
  reasonText: { flex: 1, fontSize: 13, lineHeight: 19, color: '#161b3bd9' },
  view: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: space.sm },
  viewText: { fontFamily: fonts.bold, fontSize: 14, color: colors.accent },
});
