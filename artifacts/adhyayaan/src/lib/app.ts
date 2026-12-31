import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetSession,
  useLogout,
  getGetSessionQueryKey,
  getGetDashboardQueryKey,
  getListEnrollmentsQueryKey,
  getListLogsQueryKey, getListLogsPageQueryKey,
  getListAiMessagesQueryKey,
  getListPracticeQueryKey,
  getGetGameProgressQueryKey,
  type Session,
} from '@workspace/api-client-react';
import { clearSecureChatKeys } from './secure-chat';
export { formatIndiaDate } from './date-format';
export * from './format';

export function useAuth() {
  const q = useGetSession();
  return { user: q.data?.user ?? null, isLoading: q.isLoading, error: q.error };
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Adhyayaan`;
  }, [title]);
}

export function useInvalidateAll() {
  const qc = useQueryClient();
  return () =>
    Promise.all(
      [getGetDashboardQueryKey(), getListEnrollmentsQueryKey(), getListLogsQueryKey(), getListLogsPageQueryKey(), getListAiMessagesQueryKey(), getListPracticeQueryKey()].map(
        (k) => qc.invalidateQueries({ queryKey: k }),
      ),
    );
}

export function useResetForSession() {
  const qc = useQueryClient();
  return (session: Session) => {
    const sessionKey = getGetSessionQueryKey();
    const previous = qc.getQueryData<Session>(sessionKey);
    qc.removeQueries({ queryKey: ['study-reader'] });
    qc.removeQueries({ queryKey: ['study-content'] });
    qc.removeQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && /^\/api\/(study(?:-books)?\/|assessment(?:\/|$)|admin\/|guide\/)/.test(q.queryKey[0]) });
    if (previous?.user?.id !== session.user?.id) {
      qc.removeQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && q.queryKey[0].startsWith('/api/mentorship/') });
    }
    [getGetDashboardQueryKey(), getListEnrollmentsQueryKey(), getListLogsQueryKey(), getListLogsPageQueryKey(), getListAiMessagesQueryKey(), getListPracticeQueryKey(), getGetGameProgressQueryKey()].forEach(
      (k) => qc.removeQueries({ queryKey: k }),
    );
    qc.setQueryData(sessionKey, session);
  };
}

/**
 * Sign out on the server, then load the home page fresh. A full page load (not an in-app route
 * change) drops every cached query, mounted observer and realtime connection from the signed-in
 * session, so nothing can render or refetch signed-in pages such as the dashboard afterwards.
 */
export function useSignOut() {
  const logout = useLogout();
  const qc = useQueryClient();
  const [leaving, setLeaving] = useState(false);
  const signOut = async () => {
    await logout.mutateAsync();
    setLeaving(true);
    // Clear earlier chat keys unlocked on this browser. Chat itself opens from the account on any browser.
    await clearSecureChatKeys();
    await qc.cancelQueries();
    window.location.replace(import.meta.env.BASE_URL);
  };
  return { signOut, isPending: logout.isPending || leaving };
}
