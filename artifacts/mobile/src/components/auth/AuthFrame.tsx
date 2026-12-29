import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Path } from 'react-native-svg';
import {
  ArrowRight, BookOpen, ChartColumnBig, ChartNoAxesColumnIncreasing, Eye, EyeOff, GraduationCap, Layers, LockKeyhole, Target,
  type LucideIcon,
} from 'lucide-react-native';
import { fonts } from '../../theme';
import { auth } from './palette';
import { KeyboardScroll } from '../../ui/KeyboardScroll';
import { T } from '../../ui/Text';


const JOURNEY: { k: string; t: string; icon: LucideIcon }[] = [
  { k: 'Understand', t: 'Read the lesson. Ask Adhya when you need an example.', icon: BookOpen },
  { k: 'Apply', t: 'Use the lesson in your project. Record what you did and learnt.', icon: Target },
  { k: 'Analyse', t: 'Answer practice questions. Your answers help set your next level.', icon: ChartNoAxesColumnIncreasing },
];
const FEATURES: { t: string; icon: LucideIcon }[] = [
  { t: 'Personalised learning paths', icon: GraduationCap },
  { t: 'Data-driven progress insights', icon: ChartColumnBig },
  { t: 'Real projects and internships', icon: Layers },
];

/** The web's small-screen auth layout: navy band with logo and headline, then the form panel. */
export function AuthFrame({ children, principles = true }: { children: ReactNode; principles?: boolean }) {
  return (
    <KeyboardScroll style={styles.page} contentContainerStyle={styles.pageContent}>
        <View style={styles.band}>
          {/* The band is navy: light clock and icons here; the root's dark style returns when this unmounts. */}
          <StatusBar style="light" />
          <SafeAreaView edges={['top']}>
            <View style={styles.brand}>
              <View style={styles.logoChip}>
                <Image source={require('../../../assets/adhyayaan-logo-trim.png')} style={styles.logo} accessibilityLabel="Adhyayaan" />
              </View>
            </View>
            <T style={styles.headline} accessibilityRole="header">
              Learn, practise and{'\n'}<T style={[styles.headline, { color: auth.gold }]}>build your project.</T>
            </T>
          </SafeAreaView>
          <View style={styles.curve} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Svg viewBox="0 0 1000 60" preserveAspectRatio="none" width="100%" height="100%">
              <Path d="M0 60V44C220 4 520 0 1000 38V60Z" fill={auth.ivory} />
            </Svg>
          </View>
        </View>
        <View style={styles.formSide}>
          <View style={styles.panel}>{children}</View>
          <View style={styles.features} accessibilityLabel="What Adhyayaan offers">
            {FEATURES.map(({ t, icon: Icon }) => (
              <View key={t} style={styles.feature}><Icon size={18} color={auth.ink} strokeWidth={1.5} /><T style={styles.featureText}>{t}</T></View>
            ))}
          </View>
          {principles ? (
            <View style={styles.principles} accessibilityLabel="How you learn on Adhyayaan">
              {JOURNEY.map(({ k, t, icon: Icon }) => (
                <View key={k} style={styles.principle}>
                  <View style={styles.principleIcon}><Icon size={19} color={auth.gold} strokeWidth={k === 'Analyse' ? 3 : 2.1} /></View>
                  <View style={styles.flex}>
                    <T style={styles.principleTitle}>{k}</T>
                    <T variant="small">{t}</T>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
    </KeyboardScroll>
  );
}

export function AuthTitle({ children }: { children: string }) {
  return <T style={styles.title} accessibilityRole="header">{children}</T>;
}

export function AuthSub({ children }: { children: ReactNode }) {
  return <T style={styles.sub}>{children}</T>;
}

export function AuthField({ label, hint, icon: Icon, ...props }: TextInputProps & { label: string; hint?: string; icon?: LucideIcon }) {
  return (
    <View style={styles.field}>
      <T style={styles.label}>{label}</T>
      <View>
        {Icon ? <View style={styles.inputIcon} pointerEvents="none"><Icon size={18} color="#8A8CA3" strokeWidth={1.6} /></View> : null}
        <TextInput accessibilityLabel={label} placeholderTextColor="#9A9BB0" {...props} style={[styles.input, !!Icon && styles.inputIconed, props.style]} />
      </View>
      {hint ? <T variant="small">{hint}</T> : null}
    </View>
  );
}

export function PasswordField({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const [show, setShow] = useState(false);
  return (
    <View style={styles.field}>
      <T style={styles.label}>{label}</T>
      <View>
        <View style={styles.inputIcon} pointerEvents="none"><LockKeyhole size={18} color="#8A8CA3" strokeWidth={1.6} /></View>
        <TextInput accessibilityLabel={label} secureTextEntry={!show} autoCapitalize="none" placeholderTextColor="#9A9BB0" {...props} style={[styles.input, styles.inputIconed, styles.inputPassword]} />
        <Pressable
          onPress={() => setShow((s) => !s)}
          accessibilityRole="button"
          accessibilityLabel={show ? 'Hide password' : 'Show password'}
          accessibilityState={{ selected: show }}
          style={styles.eye}
        >
          {show ? <EyeOff size={18} color="#5c607a" /> : <Eye size={18} color="#5c607a" />}
        </Pressable>
      </View>
      {hint ? <T variant="small">{hint}</T> : null}
    </View>
  );
}

/** The 10-character password meter under new-password fields. */
export function PasswordMeter({ length }: { length: number }) {
  const ok = length >= 10;
  return (
    <View style={styles.meter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.meterFill, { width: `${Math.min(1, length / 10) * 100}%`, backgroundColor: ok ? '#37807a' : auth.gold }]} />
    </View>
  );
}

export function ErrorNote({ err }: { err: string | null }) {
  if (!err) return null;
  return <View style={styles.error}><T role="alert" style={styles.errorText}>{err}</T></View>;
}

/** The gold primary button of the auth screens. */
export function AuthButton({ children, onPress, busy, busyLabel, disabled }: { children: string; onPress: () => void; busy?: boolean; busyLabel?: string; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(busy || disabled), busy: !!busy }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (busy || disabled) && styles.buttonOff, pressed && styles.buttonPressed]}
    >
      {busy ? <><ActivityIndicator color={auth.buttonInk} /><T style={styles.buttonText}>{busyLabel ?? children}</T></> : <><T style={styles.buttonText}>{children}</T><ArrowRight size={18} color={auth.buttonInk} /></>}
    </Pressable>
  );
}

export function AuthLink({ children, onPress, strong }: { children: string; onPress: () => void; strong?: boolean }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8} style={styles.link}>
      <T style={[styles.linkText, strong && styles.linkStrong]}>{children}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: auth.ivory },
  pageContent: { flexGrow: 1, paddingBottom: 40 },
  band: { backgroundColor: auth.navy, paddingHorizontal: 20, paddingBottom: 56 },
  brand: { flexDirection: 'row', alignItems: 'center', marginTop: 16 },
  logoChip: { backgroundColor: '#FAF6EE', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  logo: { height: 28, width: 28 * (680 / 137) },
  headline: { marginTop: 24, fontFamily: fonts.black, fontSize: 30, lineHeight: 32, letterSpacing: -0.45, color: '#FBF7EF' },
  // left/right span the whole band; width '100%' would only cover its padded content box.
  curve: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 40 },
  formSide: { paddingHorizontal: 20, gap: 24 },
  panel: { gap: 16 },
  title: { fontFamily: fonts.black, fontSize: 30, lineHeight: 34, letterSpacing: -0.6, color: auth.ink },
  sub: { fontSize: 15, lineHeight: 22, color: auth.sub, marginTop: -6 },
  field: { gap: 6 },
  label: { fontSize: 14, color: auth.label },
  input: { minHeight: 48, borderWidth: 1, borderColor: auth.inputBorder, borderRadius: 12, backgroundColor: auth.inputBg, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 16, color: auth.ink },
  inputIconed: { paddingLeft: 42 },
  inputPassword: { paddingRight: 52 },
  inputIcon: { position: 'absolute', left: 14, top: 0, bottom: 0, justifyContent: 'center', zIndex: 1 },
  eye: { position: 'absolute', right: 4, top: 2, bottom: 2, width: 44, alignItems: 'center', justifyContent: 'center' },
  meter: { height: 4, borderRadius: 999, backgroundColor: '#EDE5D5', overflow: 'hidden', marginTop: 4 },
  meterFill: { height: '100%', borderRadius: 999 },
  error: { borderWidth: 1, borderColor: '#f1c9cc', backgroundColor: '#fbe9ea', borderRadius: 12, padding: 12 },
  errorText: { color: '#c7232e', fontSize: 14, lineHeight: 20 },
  button: { minHeight: 50, borderRadius: 14, backgroundColor: auth.goldButton, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  buttonOff: { opacity: 0.6 },
  buttonPressed: { opacity: 0.85 },
  buttonText: { fontFamily: fonts.bold, fontSize: 17, color: auth.buttonInk },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: 15, color: auth.link, textDecorationLine: 'underline' },
  linkStrong: { fontFamily: fonts.bold, textDecorationLine: 'none' },
  features: { gap: 10 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  featureText: { fontSize: 14, color: auth.ink },
  principles: { gap: 12 },
  principle: { flexDirection: 'row', gap: 14, alignItems: 'flex-start', padding: 14, borderRadius: 16, backgroundColor: '#FFFDF8', borderWidth: 1, borderColor: '#E9E0CE' },
  principleIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: auth.navy, alignItems: 'center', justifyContent: 'center' },
  principleTitle: { fontFamily: fonts.bold, fontSize: 16.5, color: auth.ink },
});
