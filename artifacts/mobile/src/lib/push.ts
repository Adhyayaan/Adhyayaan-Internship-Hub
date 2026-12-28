import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { registerPushDevice, unregisterPushDevice } from '@workspace/api-client-react';

// Push notifications: the phone's FCM token is registered for the signed-in account, so every in-app notification
// (lib/communication/push.ts on the server) also arrives on the lock screen. Tapping one opens its page.
// shortcut: Android only; iOS needs APNs in Firebase and an FCM token on iOS before an iOS build.

/** Must match PUSH_CHANNEL in the server's push-format.ts. */
const CHANNEL = 'default';
let registered: string | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

async function register(token: string) {
  await registerPushDevice({ token, platform: 'android' });
  registered = token;
}

/** Opens a notification's page. Same-site paths only, as the server sends. */
function open(response: Notifications.NotificationResponse | null) {
  const href = response?.notification.request.content.data?.href;
  if (typeof href === 'string' && href.startsWith('/') && !href.startsWith('//')) router.push(href as never);
}

/** Registers this phone while someone is signed in, and opens tapped notifications. */
export function usePush(userId: string | null) {
  useEffect(() => {
    if (!userId || Platform.OS !== 'android') return;
    let live = true;
    void (async () => {
      await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Notifications', importance: Notifications.AndroidImportance.HIGH });
      const { granted } = await Notifications.requestPermissionsAsync();
      if (!granted || !live) return;
      // Fails when the build has no Firebase config (google-services.json); the in-app list still works then.
      const { data } = await Notifications.getDevicePushTokenAsync();
      if (live) await register(String(data));
    })().catch(() => {});
    const refreshed = Notifications.addPushTokenListener(({ data }) => { void register(String(data)).catch(() => {}); });
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    // A tap that launched the app from closed.
    void Notifications.getLastNotificationResponseAsync().then((r) => { if (live) { open(r); void Notifications.clearLastNotificationResponseAsync(); } });
    return () => { live = false; refreshed.remove(); tapped.remove(); };
  }, [userId]);
}

/** Before signing out: this phone stops getting the account's notifications. Best effort. */
export async function unregisterPush() {
  const token = registered;
  registered = null;
  if (token) await unregisterPushDevice(token).catch(() => {});
}
