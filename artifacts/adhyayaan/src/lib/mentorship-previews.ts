import { useEffect, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getGetMentorshipThreadKeysQueryKey, getMentorshipThreadKeys, type MentorshipThread, type MentorshipThreadKeys } from '@workspace/api-client-react';
import {
  ciphertextKeyId, decryptDeviceMessage, decryptPayload, DEVICE_MESSAGE_PREFIX, type MessageContext, type SecurePayload,
} from './chat-crypto';
import { openMentorshipArchiveBackup, useMentorshipArchiveIdentity, useUnlockedMentorshipDevice } from './secure-chat';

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

async function archivedPreview(
  qc: QueryClient, archive: NonNullable<ReturnType<typeof useMentorshipArchiveIdentity>>,
  userId: string, enrollmentId: string, last: LastMessage, ciphertext: string,
) {
  const keyId = ciphertextKeyId(ciphertext);
  if (!keyId) return null;
  const keys = await qc.fetchQuery({
    queryKey: [...getGetMentorshipThreadKeysQueryKey(enrollmentId), userId],
    queryFn: ({ signal }) => getMentorshipThreadKeys(enrollmentId, { signal }),
    staleTime: 15_000,
  });
  const backup = keys.backups.find((entry) => entry.threadKeyId === keyId);
  const key = backup ? await openMentorshipArchiveBackup(archive, userId, enrollmentId, backup) : null;
  return key ? previewText(last.kind, await decryptPayload(key, messageContext(enrollmentId, last), ciphertext)) : null;
}

export function useMentorshipPreviews(userId?: string, threads = EMPTY_THREADS) {
  const qc = useQueryClient();
  const { key: device } = useUnlockedMentorshipDevice(userId);
  const archive = useMentorshipArchiveIdentity(device ? userId : undefined);
  const [resolved, setResolved] = useState<{
    device: typeof device; archive: typeof archive; previews: Map<string, Preview>;
  } | null>(null);
  const previews = device && resolved?.device === device && resolved.archive === archive ? resolved.previews : EMPTY_PREVIEWS;

  useEffect(() => {
    if (!device || !userId) {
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
      const ciphertext = last.ciphertext!;
      let text: string | null = null;
      try {
        if (ciphertext.startsWith(`${DEVICE_MESSAGE_PREFIX}.`)) {
          const known = qc.getQueryData<MentorshipThreadKeys>([...getGetMentorshipThreadKeysQueryKey(enrollmentId), userId]);
          text = previewText(last.kind, await decryptDeviceMessage(device, messageContext(enrollmentId, last), ciphertext, known?.devices ?? []));
        } else if (archive) {
          text = await archivedPreview(qc, archive, userId, enrollmentId, last, ciphertext);
        }
      } catch { /* A message that cannot be opened retains its generic label. */ }
      return [enrollmentId, { message: last, text }];
    })).then((entries) => {
      if (cancelled) return;
      const next = new Map(previews);
      for (const entry of entries) next.set(...entry);
      setResolved({ device, archive, previews: next });
    });
    return () => { cancelled = true; };
  }, [archive, device, previews, qc, threads, userId]);

  return (thread: MentorshipThread) => {
    if (!thread.lastMessageAt) return 'Start a private project conversation';
    const last = thread.lastMessage;
    const lookup = previews.get(thread.enrollmentId);
    const text = device && last ? (lookup?.message === last ? lookup.text : null) ?? snippet(last.archivedText) : null;
    if (!text) return thread.lastMessagePreview || 'Message';
    return last?.senderId === userId ? `You: ${text}` : text;
  };
}
