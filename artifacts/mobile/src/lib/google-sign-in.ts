import { Linking } from 'react-native';
import { getSession, type Session } from '@workspace/api-client-react';
import { ORIGIN, saveToken } from './api';

// Google sign-in on the phone. The system browser runs Google's consent; the server does the code exchange and
// returns to adhyayaan:///auth/google-done with the session token and the nonce this phone made. A link without
// the matching nonce (for example one another app or person sent) is ignored, so it cannot sign this phone in.

let pending: string | null = null;

export async function startGoogleSignIn() {
  const nonce = `${globalThis.crypto.randomUUID()}${globalThis.crypto.randomUUID()}`.replace(/-/g, '');
  pending = nonce;
  await Linking.openURL(`${ORIGIN}/api/auth/google/start?client=mobile&nonce=${nonce}`);
}

export type GoogleReturn = { nonce?: string; token?: string; error?: string };

/** Saves the session from the return link and loads the account. Returns the error code when sign-in did not finish. */
export async function finishGoogleSignIn(ret: GoogleReturn): Promise<{ session: Session } | { error: string }> {
  const expected = pending;
  pending = null;
  if (!expected || ret.nonce !== expected) return { error: 'failed' };
  if (ret.error) return { error: ret.error };
  if (!ret.token) return { error: 'failed' };
  await saveToken(ret.token);
  try {
    return { session: await getSession() };
  } catch {
    await saveToken(null);
    return { error: 'failed' };
  }
}

/** The web's messages for each reason Google sign-in can end (pages/auth.tsx). */
export const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled. You can try again, or use your email and password.',
  expired: 'The Google sign-in took too long. Please try again.',
  failed: 'We could not sign you in with Google. Please try again, or use your email and password.',
  unverified: 'Your Google account email is not verified. Verify it with Google, or use your email and password.',
  unavailable: 'Google sign-in is not available right now. Please use your email and password.',
};
export const googleErrorText = (code: string | undefined) => (code ? GOOGLE_ERRORS[code] ?? GOOGLE_ERRORS.failed : null);
