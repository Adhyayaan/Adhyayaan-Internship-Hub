import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useResetForSession } from '../../src/lib/auth';
import { finishGoogleSignIn } from '../../src/lib/google-sign-in';
import { colors } from '../../src/theme';
import { T } from '../../src/ui/Text';

// Where the server sends the phone after Google sign-in (adhyayaan:///auth/google-done). It saves the session,
// then the root gate sends the person on as it does after a password sign-in.
export default function GoogleDone() {
  const params = useLocalSearchParams<{ nonce?: string; token?: string; error?: string }>();
  const reset = useResetForSession();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const result = await finishGoogleSignIn({ nonce: params.nonce, token: params.token, error: params.error });
      if ('error' in result) { router.replace({ pathname: '/login', params: { google: result.error } }); return; }
      await reset(result.session);
      router.replace('/');
    })();
  }, [params.nonce, params.token, params.error, reset]);

  return (
    <View style={styles.wrap} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.primary} />
      <T variant="kicker" style={{ color: colors.mutedForeground }}>Signing you in with Google</T>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: colors.background },
});
