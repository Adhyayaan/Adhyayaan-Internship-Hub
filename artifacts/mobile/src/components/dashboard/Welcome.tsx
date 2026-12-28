import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle, Path } from 'react-native-svg';
import { ArrowRight, BookOpen, CalendarDays } from 'lucide-react-native';
import { fonts } from '../../theme';
import { T } from '../../ui/Text';

// Ports of WelcomeBanner (dashboard/welcome.tsx) and StudyBookFeature (dashboard/study-feature.tsx).
const WB = { bg: '#20245E', panel: '#303571', eyebrow: '#BFC3E3', gold: '#FFCE70', meta: '#E4E5F4', support: '#D2D4EA', divider: '#5A5F90' };

type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';
const GREETINGS: Record<DayPart, (name: string) => { lead: string; headline: string; message: string }> = {
  morning: (name) => ({ lead: `Good morning, ${name}.`, headline: 'Make today shine!', message: 'A fresh start, new ideas, endless possibilities.' }),
  afternoon: (name) => ({ lead: `Hello, ${name}.`, headline: 'Make today shine!', message: 'New day, new ideas, new possibilities.' }),
  evening: (name) => ({ lead: `Good evening, ${name}.`, headline: 'End on a bright note.', message: 'A little progress today makes a difference tomorrow.' }),
  night: (name) => ({ lead: `Hello, ${name}.`, headline: 'Keep your curiosity glowing.', message: 'Every little discovery brings you closer to your goals.' }),
};
const dayPartFor = (h: number): DayPart => (h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : h >= 18 && h < 22 ? 'evening' : 'night');

/** The learner's local clock, re-read at each hour boundary so the greeting rolls over. */
function useLocalClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const d = new Date();
      timer = setTimeout(() => { setNow(new Date()); schedule(); }, ((60 - d.getMinutes()) * 60 - d.getSeconds()) * 1000 + 250);
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);
  return now;
}

// shortcut: the web animates the sun and moon; the app draws them still. Add Reanimated if motion is wanted.
const SUN_GREY = { face: '#B9BDCB', ray: '#D3D6E0', cheek: '#C9CCD8', feature: '#5F6378' };
const SUN_GOLD = { face: '#FFBF47', ray: '#FFCE70', cheek: '#F18E55', feature: '#744729' };

function mixHex(a: string, b: string, t: number) {
  const channels = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const from = channels(a);
  const to = channels(b);
  return `#${from.map((v, i) => Math.round(v + (to[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** The sun's colours for a learning-profile percentage: grey at 0, gold at 100, blended in between. */
export function sunPalette(percent: number) {
  const t = Math.max(0, Math.min(100, percent)) / 100;
  return {
    face: mixHex(SUN_GREY.face, SUN_GOLD.face, t),
    ray: mixHex(SUN_GREY.ray, SUN_GOLD.ray, t),
    cheek: mixHex(SUN_GREY.cheek, SUN_GOLD.cheek, t),
    feature: mixHex(SUN_GREY.feature, SUN_GOLD.feature, t),
  };
}

function Art({ night, percent }: { night: boolean; percent: number }) {
  const p = sunPalette(percent);
  if (night) {
    return (
      <Svg width={76} height={76} viewBox="0 0 100 100">
        <Path d="M62 18a34 34 0 1 0 20 52A30 30 0 0 1 62 18z" fill="#FFE3A3" />
        <Circle cx="24" cy="24" r="2" fill={WB.gold} /><Circle cx="86" cy="30" r="1.6" fill={WB.gold} /><Circle cx="80" cy="84" r="1.8" fill={WB.gold} />
      </Svg>
    );
  }
  return (
    <Svg width={76} height={76} viewBox="0 0 100 100">
      {Array.from({ length: 12 }).map((_, i) => {
        const a = (i * Math.PI) / 6;
        return <Path key={i} d={`M${50 + Math.cos(a) * 32} ${50 + Math.sin(a) * 32}L${50 + Math.cos(a) * 44} ${50 + Math.sin(a) * 44}`} stroke={p.ray} strokeWidth={4} strokeLinecap="round" />;
      })}
      <Circle cx="50" cy="50" r="26" fill={p.face} />
      <Circle cx="41" cy="47" r="2.6" fill={p.feature} /><Circle cx="59" cy="47" r="2.6" fill={p.feature} />
      <Path d="M42 57q8 7 16 0" stroke={p.feature} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      <Circle cx="36" cy="55" r="3.2" fill={p.cheek} opacity={0.7} /><Circle cx="64" cy="55" r="3.2" fill={p.cheek} opacity={0.7} />
    </Svg>
  );
}

/** `sun` carries the learning-profile percentage and where its badge opens. */
export function WelcomeBanner({ firstName, week, weeks, daysLeft, sun }: {
  firstName: string | null; week: number | null; weeks: number | null; daysLeft: number | null; sun: { percent: number; href: string } | null;
}) {
  const now = useLocalClock();
  const part = dayPartFor(now.getHours());
  const copy = GREETINGS[part](firstName || 'there');
  const dateLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const hasWeek = week !== null && weeks !== null;
  return (
    <View style={styles.banner}>
      {/* The sun sits beside the text, so the eyebrow starts at the top edge of the card. */}
      <View style={styles.bannerTop}>
        <View style={styles.flex}>
          <T style={styles.eyebrow}>A little better every day</T>
          <T style={styles.headline} accessibilityRole="header">{copy.lead}{'\n'}<T style={[styles.headline, { color: WB.gold }]}>{copy.headline}</T></T>
          <T style={styles.support}>{copy.message}</T>
        </View>
        <View style={styles.sunCol}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Art night={part === 'night'} percent={sun?.percent ?? 0} /></View>
          {sun ? (
            <Pressable
              onPress={() => router.push(sun.href as never)}
              accessibilityRole="link"
              accessibilityLabel={`Profile ${sun.percent} percent complete. Open profile`}
              hitSlop={8}
              style={({ pressed }) => [styles.sunBadge, pressed && { opacity: 0.85 }]}
            >
              <T style={styles.sunBadgeText}>{sun.percent}%</T>
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.meta}>
        <View style={styles.metaItem}><CalendarDays size={16} color={WB.eyebrow} strokeWidth={1.75} /><T style={styles.metaText}>{dateLabel}</T></View>
        {hasWeek || daysLeft !== null ? (
          <View style={styles.metaItem}>
            {hasWeek ? <T style={styles.metaText}>Week <T style={[styles.metaText, styles.bold, { color: '#fff' }]}>{week}</T> of {weeks}</T> : null}
            {hasWeek && daysLeft !== null ? <View style={styles.divider} /> : null}
            {daysLeft !== null ? (
              <T style={[styles.metaText, { color: WB.gold }]}>
                {daysLeft >= 0 ? <><T style={[styles.metaText, styles.bold, { color: WB.gold }]}>{daysLeft}</T> {daysLeft === 1 ? 'day' : 'days'} to go</> : 'Target date passed'}
              </T>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function StudyBookFeature({ courseId, courseTitle, upNext }: { courseId: string; courseTitle: string; upNext?: string }) {
  return (
    <View style={styles.feature}>
      <T style={styles.featureEyebrow}>Your learning space</T>
      <T style={styles.featureTitle} accessibilityRole="header">Your next chapter awaits.</T>
      <T style={styles.featureText}>
        <T style={[styles.featureText, styles.bold, { color: '#20245E' }]}>{courseTitle}</T>
        {upNext ? ` · Up next: ${upNext}` : ''}
      </T>
      <Pressable accessibilityRole="link" onPress={() => router.push(`/study/${courseId}` as never)} style={({ pressed }) => [styles.featureBtn, pressed && { opacity: 0.85 }]}>
        <BookOpen size={18} color="#fff" strokeWidth={1.8} />
        <T style={styles.featureBtnText}>Open study book</T>
        <ArrowRight size={16} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontFamily: fonts.bold },
  banner: { backgroundColor: WB.bg, borderRadius: 20, padding: 16, overflow: 'hidden' },
  bannerTop: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  eyebrow: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, textTransform: 'uppercase', color: WB.eyebrow },
  headline: { marginTop: 8, fontFamily: fonts.black, fontSize: 24, lineHeight: 28, color: '#fff' },
  support: { marginTop: 8, fontSize: 14, lineHeight: 20, color: WB.support },
  meta: { marginTop: 16, backgroundColor: WB.panel, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6, columnGap: 16 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaText: { fontSize: 13, lineHeight: 18, color: WB.meta, fontFamily: fonts.bold },
  divider: { width: 1, height: 16, backgroundColor: WB.divider },
  sunCol: { alignItems: 'center', gap: 4 },
  sunBadge: { minHeight: 24, minWidth: 44, paddingHorizontal: 8, borderRadius: 999, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  sunBadgeText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: WB.bg },
  feature: { borderWidth: 1, borderColor: '#EEDCBD', borderRadius: 16, backgroundColor: '#FFF5E4', padding: 20, gap: 6 },
  featureEyebrow: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.8, textTransform: 'uppercase', color: '#99501D' },
  featureTitle: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 29, color: '#20245E' },
  featureText: { fontSize: 14, lineHeight: 21, color: '#555775' },
  featureBtn: { marginTop: 10, alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#20245E', borderRadius: 999, paddingHorizontal: 18 },
  featureBtnText: { fontFamily: fonts.bold, fontSize: 15, color: '#fff' },
});
