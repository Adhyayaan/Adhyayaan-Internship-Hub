import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { MentorshipThread } from '@workspace/api-client-react';
import type { MessageContext, SecurePayload } from './chat-crypto';
import { openPreviewMessage, useChatKeys } from './secure-chat';

type LastMessage = NonNullable<MentorshipThread['lastMessage']>;
type Preview = { message: LastMessage; text: string | null };

const EMPTY_THREADS: MentorshipThread[] = [];
const EMPTY_PREVIEWS = new Map<string, Preview>();

function snippet(text?: string | null) {
  return text?.replace(/\s+/g, ' ').trim().slice(0, 160) || null;
}

function previewText(kind: LastMessage['kind'], payload: SecurePayload) {
  const content = snippet(kind === 'meeting' ? payload.meetingAgenda : payload.body);
  if (content) return content;
  const attachment = payload.attachments?.[0];
  if (!attachment) return null;
  return attachment.type.startsWith('audio/') ? 'Voice note' : snippet(`Shared ${attachment.name}`);
}

function messageContext(enrollmentId: string, last: LastMessage): MessageContext {
  return { enrollmentId, messageId: last.id, senderId: last.senderId, kind: last.kind };
}

export function useMentorshipPreviews(userId?: string, threads = EMPTY_THREADS) {
  const qc = useQueryClient();
  const { account, earlier } = useChatKeys(userId);
  const [resolved, setResolved] = useState<{
    account: typeof account; earlier: typeof earlier; previews: Map<string, Preview>;
  } | null>(null);
  const previews = account && resolved?.account === account && resolved.earlier === earlier ? resolved.previews : EMPTY_PREVIEWS;

  useEffect(() => {
    if (!account || !userId) {
      setResolved(null);
      return;
    }
    const missing = threads.filter((thread) => {
      const last = thread.lastMessage;
      return !!last?.ciphertext && last !== previews.get(thread.enrollmentId)?.message;
    });
    if (!missing.length) return;
    let cancelled = false;
    void Promise.all(missing.map(async ({ enrollmentId, lastMessage }): Promise<[string, Preview]> => {
      const last = lastMessage!;
      let text: string | null = null;
      try {
        const payload = await openPreviewMessage(qc, account, earlier, userId, messageContext(enrollmentId, last), last.ciphertext!);
        text = previewText(last.kind, payload);
      } catch { /* A message that cannot be opened keeps its generic label. */ }
      return [enrollmentId, { message: last, text }];
    })).then((entries) => {
      if (cancelled) return;
      const next = new Map(previews);
      for (const entry of entries) next.set(...entry);
      setResolved({ account, earlier, previews: next });
    });
    return () => { cancelled = true; };
  }, [account, earlier, previews, qc, threads, userId]);

  return (thread: MentorshipThread) => {
    if (!thread.lastMessageAt) return 'Start a private project conversation';
    const last = thread.lastMessage;
    const lookup = previews.get(thread.enrollmentId);
    const text = account && last ? (lookup?.message === last ? lookup.text : null) ?? snippet(last.archivedText) : null;
    if (!text) return thread.lastMessagePreview || 'Message';
    return last?.senderId === userId ? `You: ${text}` : text;
  };
}
