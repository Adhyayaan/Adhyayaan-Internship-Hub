import { useEffect } from 'react';
import { getListMentorshipThreadsQueryKey } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/app';
import { subscribeChatRealtime } from '@/lib/chat-realtime';

export function MentorshipNotifications() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user && (user.isGuide || (!user.isAdmin && !user.isSuperadmin)) ? user.id : undefined;

  useEffect(() => {
    if (!userId) return;
    return subscribeChatRealtime(userId, (event) => {
      if (event.type === 'mentorship.thread-updated' || event.type === 'resync'
        || (event.type === 'connection' && event.reconnected)) {
        void queryClient.invalidateQueries({ queryKey: getListMentorshipThreadsQueryKey() });
      }
    });
  }, [queryClient, userId]);

  return null;
}
