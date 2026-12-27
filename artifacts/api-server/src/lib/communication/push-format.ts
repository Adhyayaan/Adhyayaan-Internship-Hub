/*
 * Pure parts of push delivery (FCM HTTP v1): the message for one notification, and which send failures mean the
 * phone's token is gone for good, so it is deleted instead of retried.
 */

export type PushNotice = { id: string; type: string; title: string; body: string; href: string };

/** The Android channel the app creates (src/lib/push.ts in the mobile app); the ids must match. */
export const PUSH_CHANNEL = "default";

export function fcmMessage(token: string, n: PushNotice) {
  return {
    message: {
      token,
      notification: { title: n.title.slice(0, 120), ...(n.body ? { body: n.body.slice(0, 240) } : {}) },
      // The app opens href on tap; only same-site paths, as the notification store already enforces.
      data: { notificationId: n.id, type: n.type, href: n.href.startsWith("/") && !n.href.startsWith("//") ? n.href : "/notifications" },
      android: { priority: "high", notification: { channel_id: PUSH_CHANNEL, tag: n.id } },
    },
  };
}

/** FCM answers 404 UNREGISTERED for an uninstalled app or a refreshed token, and 400 INVALID_ARGUMENT for a malformed one. */
export function tokenIsDead(status: number, body: unknown): boolean {
  if (status === 404) return true;
  const error = (body as { error?: { status?: string; details?: { errorCode?: string }[] } } | null)?.error;
  const codes = [error?.status, ...(error?.details ?? []).map((d) => d.errorCode)];
  return codes.includes("UNREGISTERED") || (status === 400 && codes.includes("INVALID_ARGUMENT"));
}

export type ServiceAccount = { client_email: string; private_key: string; project_id: string };

/** FCM_SERVICE_ACCOUNT holds the Firebase service-account JSON (one line). Null when unset or unusable. */
export function readServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    return parsed.client_email && parsed.private_key && parsed.project_id
      ? { client_email: parsed.client_email, private_key: parsed.private_key, project_id: parsed.project_id } : null;
  } catch { return null; }
}
