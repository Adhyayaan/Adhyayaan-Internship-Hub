import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { getGetAuthProvidersQueryKey, useGetAuthProviders } from '@workspace/api-client-react';
import { startGoogleSignIn } from '../../lib/google-sign-in';
import { errMsg } from '../../shared';
import { colors, fonts } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { GoogleMark } from './GoogleMark';

/** "Continue with Google". Hidden when the server has no Google client. Opens the system browser; the return link finishes sign-in. */
export function GoogleSignIn({ label, onError }: { label: string; onError: (message: string) => void }) {
  const providers = useGetAuthProviders({ query: { queryKey: getGetAuthProvidersQueryKey(), staleTime: 5 * 60_000 } });
  const [busy, setBusy] = useState(false);
  if (!providers.data?.google) return null;
  const start = async () => {
    setBusy(true);
    try { await startGoogleSignIn(); }
    catch (e) { onError(errMsg(e)); }
    finally { setBusy(false); }
  };
  return (
    <View style={styles.wrap}>
      <View style={styles.divider} accessibilityRole="none">
        <View style={styles.rule} /><T variant="small" style={styles.or}>or continue with</T><View style={styles.rule} />
      </View>
      <Button variant="outline" size="lg" loading={busy} onPress={start} label={label}>
        <View style={styles.row}><GoogleMark /><T style={styles.label}>{label}</T></View>
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, marginTop: 4 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rule: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { fontFamily: fonts.bold, color: colors.mutedForeground },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontFamily: fonts.bold, color: colors.primary },
});
