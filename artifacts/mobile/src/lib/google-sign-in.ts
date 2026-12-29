import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import { connectGoogleCalendarNative, signInWithGoogleNative, type GoogleAccount, type Session } from '@workspace/api-client-react';
import { errMsg } from '../shared';

// Google sign-in with the phone's own Google account picker (Google Play services), not the browser.
// The SDK gives a one-time server code for the web OAuth client (webClientId, from /auth/providers); the server
// redeems it with its secret, checks the verified email and signs in exactly as the web's Google flow does.
// iOS also needs its own OAuth client (bundle com.adhyayaan.app); app.json's google-signin plugin registers its reversed id as a URL scheme.
// A client id is public, not a secret.
const IOS_CLIENT_ID = '27169338661-kc278u80rnvuubujpi2rgjl8bhhl9oip.apps.googleusercontent.com';

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

/** The server code for this web client, or null when the person closed the picker. */
async function serverCode(webClientId: string, options: { calendar?: boolean; accountName?: string } = {}): Promise<string | null> {
  GoogleSignin.configure({
    webClientId,
    iosClientId: IOS_CLIENT_ID,
    offlineAccess: true,
    scopes: options.calendar ? [CALENDAR_SCOPE] : [],
    // A refresh token lets the server create Meet sessions later without the guide present.
    forceCodeForRefreshToken: !!options.calendar,
    ...(options.accountName ? { accountName: options.accountName } : {}),
  });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // No sign-out here (a slow extra round trip): forgetGoogleAccount runs when the person signs out of the app instead.
  const result = await GoogleSignin.signIn();
  if (!isSuccessResponse(result)) return null;
  if (!result.data.serverAuthCode) throw new Error('Google did not complete the sign-in. Please try again.');
  return result.data.serverAuthCode;
}

/** Signs in or signs up with Google. Null when cancelled. The session token comes back in the body, as with password sign-in. */
export async function googleSignIn(webClientId: string): Promise<(Session & { sessionToken?: string }) | null> {
  const code = await serverCode(webClientId);
  return code ? signInWithGoogleNative({ code }) : null;
}

/**
 * Forgets the Google account the SDK remembered, so the next Google sign-in shows the account picker again
 * instead of silently reusing the last account. Local to the phone; never blocks or fails app sign-out.
 */
export async function forgetGoogleAccount(): Promise<void> {
  try {
    // After an app restart the SDK is unconfigured and signOut would fail; serverCode configures it again before signIn.
    GoogleSignin.configure({ iosClientId: IOS_CLIENT_ID });
    if (GoogleSignin.hasPreviousSignIn()) await GoogleSignin.signOut();
  } catch {
    // Nothing remembered, or Play services missing: there is nothing to forget.
  }
}

/** Grants Calendar access for the signed-in guide. Null when cancelled. */
export async function connectGoogleCalendar(webClientId: string, email?: string): Promise<GoogleAccount | null> {
  const code = await serverCode(webClientId, { calendar: true, accountName: email });
  return code ? connectGoogleCalendarNative({ code }) : null;
}

/** What to tell the person after a failed Google step: null when they cancelled; the server's own message otherwise. */
export function googleErrorText(error: unknown): string | null {
  if (!isErrorWithCode(error)) return errMsg(error);
  if (error.code === statusCodes.SIGN_IN_CANCELLED) return null;
  if (error.code === statusCodes.IN_PROGRESS) return 'Google sign-in is already open.';
  if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return 'Google Play services is missing or out of date on this phone. Update it, or use your email and password.';
  // DEVELOPER_ERROR (10): this build's signing key is not registered on the Android OAuth client.
  return 'Google sign-in is not available in this version of the app. Please use your email and password.';
}
