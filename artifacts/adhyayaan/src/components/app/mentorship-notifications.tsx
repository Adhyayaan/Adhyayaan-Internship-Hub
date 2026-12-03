import { useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import {
  getListMentorshipThreadsQueryKey, type MentorshipMessage, type MentorshipThread,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/app';
import { subscribeChatRealtime } from '@/lib/chat-realtime';

export function MentorshipNotifications() {
  const { user } = useAuth();
  const [location] = useLocation();
  const queryClient = useQueryClient();
  const locationRef = useRef(location);
  const canReceive = !!user && (user.isGuide || (!user.isAdmin && !user.isSuperadmin));

  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  useEffect(() => {
    if (!canReceive || !user) return;
    return subscribeChatRealtime(user.id, (event) => {
      if (event.type === 'resync' || (event.type === 'connection' && event.reconnected)) {
        void queryClient.invalidateQueries({ queryKey: getListMentorshipThreadsQueryKey() });
        return;
      }
      if (event.type !== 'mentorship.notification'
        || typeof event.enrollmentId !== 'string'
        || typeof event.messageId !== 'string'
        || !event.message) return;
      const message = { enrollmentId: event.enrollmentId, messageId: event.messageId };
      if (locationRef.current !== `/mentorship/${message.enrollmentId}`) {
        const detail = event.message as MentorshipMessage;
        const preview = detail.deletedAt ? 'Message deleted'
          : detail.kind === 'meeting' ? `Google Meet session${detail.meetingAgenda ? ` · ${detail.meetingAgenda}` : ''}`
            : detail.kind === 'question' ? `Learning question · ${detail.body.trim().replace(/\s+/g, ' ').slice(0, 130)}`
              : detail.kind === 'question_response' ? `Question response · ${detail.body.trim().replace(/\s+/g, ' ').slice(0, 130)}`
                : detail.body.trim().replace(/\s+/g, ' ').slice(0, 160) || 'Shared an attachment';
        queryClient.setQueryData<MentorshipThread[]>(getListMentorshipThreadsQueryKey(), (threads) => threads?.map((thread) => {
          if (thread.enrollmentId !== message.enrollmentId) return thread;
          const isLatest = !thread.lastMessageAt || detail.createdAt >= thread.lastMessageAt;
          return {
            ...thread,
            ...(isLatest ? { lastMessagePreview: preview, lastMessageAt: detail.createdAt } : {}),
            messageCount: thread.messageCount + 1,
            unreadCount: thread.unreadCount + 1,
          };
        }));
      }
    });
  }, [canReceive, queryClient, user]);

  return null;
}
