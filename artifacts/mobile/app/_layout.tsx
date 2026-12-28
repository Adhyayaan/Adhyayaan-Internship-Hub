import '../src/lib/crypto';
import '../src/lib/api';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Lato_400Regular, Lato_700Bold, Lato_900Black, useFonts } from '@expo-google-fonts/lato';
import { restoreToken } from '../src/lib/api';
import { useAuth } from '../src/lib/auth';
import { gate } from '../src/lib/gate';
import { usePush } from '../src/lib/push';
import { colors } from '../src/theme';
import { T } from '../src/ui/Text';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

/** The web's AuthSplash: logo and "Opening your workspace". */
function Splash() {
  return (
    <View style={styles.splash} accessibilityLabel="Opening your workspace" accessibilityState={{ busy: true }}>
      <Image source={require('../assets/adhyayaan-logo-trim.png')} style={styles.logo} accessibilityIgnoresInvertColors />
      <ActivityIndicator color={colors.primary} />
      <T variant="kicker" style={{ color: colors.mutedForeground }}>Opening your workspace</T>
    </View>
  );
}

/** Applies the web Router's redirects (gate.ts) whenever the session or the path changes. */
function Gate() {
  const { user, isLoading } = useAuth();
  const path = usePathname();
  usePush(user?.id ?? null);
  useEffect(() => {
    if (isLoading) return;
    const to = gate(user, path);
    if (to && to !== path) router.replace(to as never);
  }, [user, isLoading, path]);
  if (isLoading) return <Splash />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Lato_400Regular, Lato_700Bold, Lato_900Black });
  const [restored, setRestored] = useState(false);
  useEffect(() => { restoreToken().finally(() => setRestored(true)); }, []);

  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          {fontsLoaded && restored ? <Gate /> : <Splash />}
        </QueryClientProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: colors.background },
  logo: { height: 40, width: 40 * (680 / 137) },
});
