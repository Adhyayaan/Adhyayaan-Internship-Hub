import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Mail, MailCheck } from 'lucide-react-native';
import { useRequestPasswordReset } from '@workspace/api-client-react';
import { AuthButton, AuthField, AuthFrame, AuthLink, AuthSub, AuthTitle, ErrorNote } from '../../src/components/auth/AuthFrame';
import { errMsg } from '../../src/shared';
import { colors } from '../../src/theme';
import { Button } from '../../src/ui/Button';

// Port of ForgotPassword in artifacts/adhyayaan/src/pages/auth.tsx.
export default function ForgotPassword() {
  const params = useLocalSearchParams<{ email?: string }>();
  const request = useRequestPasswordReset();
  const [email, setEmail] = useState(params.email ?? '');
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    try { setSent((await request.mutateAsync({ data: { email: email.trim() } })).message); }
    catch (x) { setErr(errMsg(x)); }
  };

  return (
    <AuthFrame principles={false}>
      <AuthLink onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))}>Back to sign in</AuthLink>
      {sent ? <>
        <View style={styles.icon}><MailCheck size={24} color={colors.ledger} /></View>
        <AuthTitle>Check your email</AuthTitle>
        <AuthSub>{sent}</AuthSub>
        {/* shortcut: the email link opens the website's reset page; add Android App Links and an app reset screen to finish it in the app. */}
        <AuthSub>Open the link in the email to choose a new password, then come back and sign in here.</AuthSub>
        <AuthSub>Signed up with Google? You can still use this to set a password for your account.</AuthSub>
        <Button variant="outline" onPress={() => setSent(null)}>Use a different email</Button>
      </> : <>
        <AuthTitle>Forgot your password?</AuthTitle>
        <AuthSub>Enter the email you use for Adhyayaan. We will send you a link to choose a new password.</AuthSub>
        <AuthField label="Email" icon={Mail} keyboardType="email-address" autoComplete="email" autoCapitalize="none" maxLength={254} value={email} onChangeText={setEmail} placeholder="you@college.ac.in" onSubmitEditing={submit} />
        <ErrorNote err={err} />
        <AuthButton onPress={submit} busy={request.isPending} busyLabel="Sending" disabled={!email.trim()}>Send reset link</AuthButton>
      </>}
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  icon: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.ledgerSoft, alignItems: 'center', justifyContent: 'center' },
});
