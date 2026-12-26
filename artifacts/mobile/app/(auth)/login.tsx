import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Mail } from 'lucide-react-native';
import { useLogin } from '@workspace/api-client-react';
import { AuthButton, AuthField, AuthFrame, AuthLink, AuthSub, AuthTitle, ErrorNote, PasswordField } from '../../src/components/auth/AuthFrame';
import { GoogleSignIn } from '../../src/components/auth/GoogleSignIn';
import { useResetForSession } from '../../src/lib/auth';
import { googleErrorText } from '../../src/lib/google-sign-in';
import { errMsg } from '../../src/shared';

// Port of Login in artifacts/adhyayaan/src/pages/auth.tsx. After sign-in the root Gate sends the
// person on (temporary password, profile, onboarding or their role's home), as the web does.
export default function Login() {
  const login = useLogin();
  const reset = useResetForSession();
  const [f, setF] = useState({ email: '', password: '' });
  const { google } = useLocalSearchParams<{ google?: string }>();
  const [err, setErr] = useState<string | null>(googleErrorText(google));

  const submit = async () => {
    setErr(null);
    try {
      await reset(await login.mutateAsync({ data: { email: f.email.trim(), password: f.password } }));
    } catch (x) { setErr(errMsg(x)); }
  };

  return (
    <AuthFrame>
      <AuthTitle>Welcome back.</AuthTitle>
      <AuthSub>Pick up your pathway exactly where you left it.</AuthSub>
      <AuthField label="Email" icon={Mail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" autoCapitalize="none" maxLength={254} value={f.email} onChangeText={(email) => setF({ ...f, email })} placeholder="you@college.ac.in" returnKeyType="next" />
      <PasswordField label="Password" autoComplete="current-password" textContentType="password" maxLength={128} value={f.password} onChangeText={(password) => setF({ ...f, password })} onSubmitEditing={submit} returnKeyType="go" />
      <AuthLink onPress={() => router.push({ pathname: '/forgot-password', params: f.email.trim() ? { email: f.email.trim() } : {} })} strong>Forgot password?</AuthLink>
      <ErrorNote err={err} />
      <AuthButton onPress={submit} busy={login.isPending} busyLabel="Signing in" disabled={!f.email.trim() || !f.password}>Sign in</AuthButton>
      <GoogleSignIn label="Continue with Google" onError={setErr} />
      <AuthSub>New to Adhyayaan?</AuthSub>
      <AuthLink onPress={() => router.push('/register')} strong>Create a free account</AuthLink>
    </AuthFrame>
  );
}
