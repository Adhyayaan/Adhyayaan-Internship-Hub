import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyRound, ShieldCheck } from 'lucide-react-native';
import { useCompleteInitialPasswordChange } from '@workspace/api-client-react';
import { useAuth, useResetForSession } from '../src/lib/auth';
import { errMsg } from '../src/shared';
import { colors, fonts, radius, space } from '../src/theme';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { Field } from '../src/ui/Input';
import { Screen } from '../src/ui/Screen';
import { T } from '../src/ui/Text';

// Port of artifacts/adhyayaan/src/pages/change-password.tsx: replace a temporary password on first sign-in.
export default function ChangePassword() {
  const { user } = useAuth();
  const reset = useResetForSession();
  const change = useCompleteInitialPasswordChange();
  const [f, setF] = useState({ newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<{ newPassword?: string; confirm?: string; form?: string }>({});

  const submit = async () => {
    const next: typeof errors = {};
    if (f.newPassword.length < 10) next.newPassword = 'Use at least 10 characters.';
    else if (f.newPassword.length > 128) next.newPassword = 'Use no more than 128 characters.';
    if (f.confirm.length < 10) next.confirm = 'Enter the new password again.';
    else if (f.newPassword !== f.confirm) next.confirm = 'The passwords do not match. Check both fields and try again.';
    setErrors(next);
    if (Object.keys(next).length) return;
    try { await reset(await change.mutateAsync({ data: { newPassword: f.newPassword } })); }
    catch (x) { setErrors({ form: errMsg(x) }); }
  };

  const role = user?.isGuide ? 'Guide account' : user?.isSuperadmin ? 'Superadmin account' : user?.isAdmin ? 'Admin account' : 'Your account';
  return (
    <Screen>
      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={styles.headIcon}><KeyRound size={24} color={colors.turmeric} /></View>
          <View style={styles.flex}>
            <T variant="kicker" style={styles.headKicker}>First sign-in · {role}</T>
            <T style={styles.headTitle} accessibilityRole="header">Set your own password</T>
            <T style={styles.headSub}>Before opening your workspace, replace the temporary password with one only you know.</T>
          </View>
        </View>
        <View style={styles.body}>
          <View style={styles.note}>
            <ShieldCheck size={16} color={colors.ledger} />
            <T variant="small" style={styles.flex}>Choose a password you have not used before. It must be 10–128 characters.</T>
          </View>
          <Field label="New password" secureTextEntry autoComplete="new-password" textContentType="newPassword" maxLength={128} value={f.newPassword} onChangeText={(newPassword) => setF({ ...f, newPassword })} hint="At least 10 characters. Do not reuse your temporary password." error={errors.newPassword} />
          <Field label="Confirm new password" secureTextEntry autoComplete="new-password" maxLength={128} value={f.confirm} onChangeText={(confirm) => setF({ ...f, confirm })} error={errors.confirm} onSubmitEditing={submit} />
          {errors.form ? <T role="alert" style={styles.error}>{errors.form}</T> : null}
          <Button size="lg" onPress={submit} loading={change.isPending}>{change.isPending ? 'Saving password' : 'Save new password'}</Button>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: 0, overflow: 'hidden' },
  head: { flexDirection: 'row', gap: space.lg, backgroundColor: colors.primary, padding: space.xl },
  headIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(252,249,243,0.1)', alignItems: 'center', justifyContent: 'center' },
  headKicker: { color: 'rgba(252,249,243,0.65)' },
  headTitle: { fontFamily: fonts.black, fontSize: 24, lineHeight: 30, color: colors.primaryForeground, marginTop: 4 },
  headSub: { fontSize: 14, lineHeight: 21, color: 'rgba(252,249,243,0.75)', marginTop: 6 },
  body: { padding: space.xl, gap: space.lg },
  note: { flexDirection: 'row', gap: space.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#f4efe5', borderRadius: radius.lg, padding: space.md },
  error: { color: colors.destructive, borderWidth: 1, borderColor: '#f1c9cc', backgroundColor: '#fbe9ea', borderRadius: radius.lg, padding: space.md, fontSize: 14 },
});
