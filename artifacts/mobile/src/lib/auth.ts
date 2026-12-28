import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { getGetSessionQueryKey, useGetSession, useLogout, type Session } from '@workspace/api-client-react';
import { saveToken } from './api';
import { forgetGoogleAccount } from './google-sign-in';
import { unregisterPush } from './push';

export function useAuth() {
  const q = useGetSession({ query: { queryKey: getGetSessionQueryKey(), staleTime: 60_000 } });
  return { user: q.data?.user ?? null, isLoading: q.isLoading, error: q.error, refetch: q.refetch };
}

/**
 * After sign-in, register, reset or profile save: drop every cached query from the previous
 * session (user-specific data must never leak across accounts) and adopt the new session.
 * Login also returns the token in its body; other routes send it in X-Session-Token (see api.ts).
 */
export function useResetForSession() {
  const qc = useQueryClient();
  return async (session: Session & { sessionToken?: string }) => {
    if (session.sessionToken) await saveToken(session.sessionToken);
    const key = getGetSessionQueryKey();
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== key[0] });
    qc.setQueryData(key, { user: session.user });
  };
}

export function useSignOut() {
  const logout = useLogout();
  const qc = useQueryClient();
  const signOut = async () => {
    // The server drops the session row; the device forgets the token and every cached query either way.
    await unregisterPush();
    await logout.mutateAsync().catch(() => {});
    await saveToken(null);
    // Next Google sign-in asks which account to use, rather than reusing this one.
    await forgetGoogleAccount();
    await qc.cancelQueries();
    qc.clear();
    qc.setQueryData(getGetSessionQueryKey(), { user: null });
    router.replace('/login');
  };
  return { signOut, isPending: logout.isPending };
}
