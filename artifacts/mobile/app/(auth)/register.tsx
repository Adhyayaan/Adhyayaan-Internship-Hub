import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Mail, MailCheck, UserRound } from 'lucide-react-native';
import { useRegister, useRequestRegistrationCode } from '@workspace/api-client-react';
import { AboutYou } from '../../src/components/auth/AboutYou';
import { GoogleSignIn } from '../../src/components/auth/GoogleSignIn';
import { AuthButton, AuthField, AuthFrame, AuthLink, AuthSub, AuthTitle, ErrorNote, PasswordField, PasswordMeter } from '../../src/components/auth/AuthFrame';
import { auth } from '../../src/components/auth/palette';
import { useResetForSession } from '../../src/lib/auth';
import { errMsg, stageProblem, type StageForm } from '../../src/shared';
import { colors, fonts } from '../../src/theme';
import { T } from '../../src/ui/Text';

const STEPS = ['Your account', 'About you', 'Confirm email'] as const;

function StepProgress({ step }: { step: number }) {
  return (
    <View style={styles.progress} accessibilityLabel={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
      <T variant="small">Step {step + 1} of {STEPS.length} · <T variant="small" style={{ color: colors.primary }}>{STEPS[step]}</T></T>
      <View style={styles.bars}>
        {STEPS.map((label, i) => <View key={label} style={[styles.bar, { backgroundColor: i <= step ? auth.gold : '#EDE5D5' }]} />)}
      </View>
    </View>
  );
}

// Port of Register in artifacts/adhyayaan/src/pages/auth.tsx: account, about you, then the emailed code.
export default function Register() {
  const reg = useRegister();
  const requestCode = useRequestRegistrationCode();
  const reset = useResetForSession();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [stage, setStage] = useState<StageForm>({ lifeStage: '', college: '', discipline: '' });
  const [code, setCode] = useState('');
  // The address the latest code went to; going back with the same email does not send another.
  const [sent, setSent] = useState<{ email: string; message: string; resendAt: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [err, setErr] = useState<string | null>(null);
  const email = f.email.trim().toLowerCase();

  useEffect(() => {
    if (!sent || sent.resendAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sent]);

  const go = (to: number) => { setErr(null); setStep(to); };
  const sendCode = async () => {
    setErr(null);
    try {
      const r = await requestCode.mutateAsync({ data: { email } });
      setSent({ email, message: r.message, resendAt: Date.now() + r.resendAfterSeconds * 1000 });
      setNow(Date.now());
      setCode('');
      return true;
    } catch (x) { setErr(errMsg(x)); return false; }
  };
  const submitAccount = async () => {
    setErr(null);
    if (f.name.trim().length < 2) return setErr('Please enter your full name.');
    if (f.password.length < 10) return setErr('Password needs at least 10 characters.');
    if (sent?.email === email || await sendCode()) go(1);
  };
  const submitAbout = () => {
    const problem = stageProblem(stage);
    if (problem) return setErr(problem);
    go(2);
  };
  const submitCode = async () => {
    setErr(null);
    if (!/^\d{6}$/.test(code)) return setErr('Enter the 6-digit code from the email.');
    if (!stage.lifeStage) return go(1);
    try {
      await reset(await reg.mutateAsync({
        data: { name: f.name.trim(), email, password: f.password, lifeStage: stage.lifeStage, college: stage.college.trim(), discipline: stage.discipline.trim(), code },
      }));
    } catch (x) { setErr(errMsg(x)); }
  };

  const pwLen = f.password.length;
  const waitSeconds = sent ? Math.max(0, Math.ceil((sent.resendAt - now) / 1000)) : 0;

  return (
    <AuthFrame principles={step === 0}>
      <StepProgress step={step} />
      {step === 0 ? <>
        <AuthTitle>Create your account</AuthTitle>
        <AuthSub>It’s free to join. It takes about a minute.</AuthSub>
        <AuthField label="Full name" icon={UserRound} autoComplete="name" textContentType="name" maxLength={100} value={f.name} onChangeText={(name) => setF({ ...f, name })} />
        <AuthField label="Email" icon={Mail} keyboardType="email-address" autoComplete="email" autoCapitalize="none" maxLength={254} value={f.email} onChangeText={(v) => setF({ ...f, email: v })} placeholder="you@gmail.com" hint="We will send a code to this email to confirm it." />
        <View>
          <PasswordField label="Password" autoComplete="new-password" textContentType="newPassword" maxLength={128} value={f.password} onChangeText={(password) => setF({ ...f, password })} hint={pwLen >= 10 ? 'Length looks good.' : `At least 10 characters (${pwLen}/10).`} />
          <PasswordMeter length={pwLen} />
        </View>
        <ErrorNote err={err} />
        <AuthButton onPress={submitAccount} busy={requestCode.isPending} busyLabel="Sending code">Next: about you</AuthButton>
        <GoogleSignIn label="Sign up with Google" onError={setErr} />
        <AuthSub>Already registered?</AuthSub>
        <AuthLink onPress={() => router.replace('/login')} strong>Sign in</AuthLink>
      </> : null}

      {step === 1 ? <>
        <AuthTitle>Tell us about you</AuthTitle>
        <AuthSub>This helps us suggest the right internships. We have sent your code to <T style={styles.strong}>{sent?.email}</T>.</AuthSub>
        <AboutYou f={stage} onChange={(value) => { setErr(null); setStage(value); }} />
        <ErrorNote err={err} />
        <AuthButton onPress={submitAbout}>Next: confirm email</AuthButton>
        <AuthLink onPress={() => go(0)}>Back</AuthLink>
      </> : null}

      {step === 2 ? <>
        <View style={styles.mailIcon}><MailCheck size={24} color={colors.primary} /></View>
        <AuthTitle>Check your email</AuthTitle>
        <AuthSub>{sent?.message}</AuthSub>
        <AuthField label="6-digit code" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} style={styles.code} />
        <ErrorNote err={err} />
        <AuthButton onPress={submitCode} busy={reg.isPending} busyLabel="Creating account">Create my account</AuthButton>
        <View style={styles.row}>
          <AuthLink onPress={() => go(1)}>Back</AuthLink>
          <AuthLink onPress={() => go(0)}>Change email</AuthLink>
          {waitSeconds > 0
            ? <T variant="small" style={styles.wait}>Send a new code in {waitSeconds}s</T>
            : <AuthLink onPress={sendCode}>{requestCode.isPending ? 'Sending…' : 'Send a new code'}</AuthLink>}
        </View>
      </> : null}
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  progress: { gap: 8 },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: 999 },
  strong: { fontFamily: fonts.bold, color: colors.foreground },
  mailIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#FFF0CC', alignItems: 'center', justifyContent: 'center' },
  code: { textAlign: 'center', fontFamily: fonts.mono, fontSize: 24, letterSpacing: 10, minHeight: 56 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'center' },
  wait: { minHeight: 44, textAlignVertical: 'center' },
});
