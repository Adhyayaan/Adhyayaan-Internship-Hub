import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGetMentorshipThreadKeysQueryKey, getGetMyChatKeyQueryKey, getMentorshipThreadKeys, getMyChatKey,
  saveMyChatKey, shareMentorshipThreadKeys,
  type MentorshipThreadKeys, type MentorshipThreadParticipantKey,
} from '@workspace/api-client-react';
import {
  createIdentity, encryptPayload, newThreadKey, unlockIdentity, unwrapThreadKey, wrapThreadKey,
  type MessageContext, type SecurePayload,
} from './chat-crypto';

/* ------------------------------------------------------------------ */
/* Unlocked chat keys, kept in this browser                            */
/* ------------------------------------------------------------------ */

const DB_NAME = 'adhyayaan-secure-chat';
const STORE = 'identity';
type CachedIdentity = { keyId: string; privateKey: CryptoKey };
const memory = new Map<string, CachedIdentity>();

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeRequest<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

/** The private key is a non-extractable CryptoKey: it can be stored and used here, but not read out. */
async function cacheIdentity(userId: string, identity: CachedIdentity) {
  memory.set(userId, identity);
  try { await storeRequest('readwrite', (store) => store.put(identity, userId)); } catch { /* private browsing: memory only */ }
}

async function cachedIdentity(userId: string): Promise<CachedIdentity | null> {
  const inMemory = memory.get(userId);
  if (inMemory) return inMemory;
  try {
    const stored = await storeRequest<CachedIdentity | undefined>('readonly', (store) => store.get(userId));
    if (stored?.privateKey && stored.keyId) { memory.set(userId, stored); return stored; }
  } catch { /* no IndexedDB */ }
  return null;
}

/** Forget every unlocked chat key in this browser. Called on sign-out and from "Lock secure chat". */
export async function clearSecureChatKeys(): Promise<void> {
  memory.clear();
  try { await storeRequest('readwrite', (store) => store.clear()); } catch { /* nothing stored */ }
}

/* ------------------------------------------------------------------ */
/* One conversation                                                    */
/* ------------------------------------------------------------------ */

export type SecureChatStatus = 'loading' | 'setup' | 'locked' | 'waiting' | 'ready' | 'error';

export interface SecureThread {
  status: SecureChatStatus;
  error: string;
  /** The other participant, for messages such as "waiting for Asha". */
  counterpart: MentorshipThreadParticipantKey | null;
  threadKey: CryptoKey | null;
  threadKeyId: string | null;
  setUp: (pin: string) => Promise<void>;
  unlock: (pin: string) => Promise<void>;
  resetPin: (pin: string) => Promise<void>;
  lock: () => Promise<void>;
  encrypt: (context: Omit<MessageContext, 'enrollmentId'>, payload: SecurePayload) => Promise<string>;
  refresh: () => void;
}

export function useSecureThread(enrollmentId: string, userId: string | undefined): SecureThread {
  const qc = useQueryClient();
  const myKeyQuery = useQuery({ queryKey: getGetMyChatKeyQueryKey(), queryFn: () => getMyChatKey(), enabled: !!userId, staleTime: 60_000 });
  const record = myKeyQuery.data?.key ?? null;
  const [identity, setIdentity] = useState<CachedIdentity | null>(null);
  const [identityChecked, setIdentityChecked] = useState(false);
  const [threadKey, setThreadKey] = useState<{ id: string; key: CryptoKey } | null>(null);
  const [status, setStatus] = useState<SecureChatStatus>('loading');
  const [error, setError] = useState('');
  const sharing = useRef(false);

  // Use the key unlocked earlier in this browser, if it is still this account's current key.
  useEffect(() => {
    let cancelled = false;
    setIdentityChecked(false);
    if (!userId || !record) { setIdentity(null); setIdentityChecked(!!userId && myKeyQuery.isSuccess); return; }
    void cachedIdentity(userId).then((cached) => {
      if (cancelled) return;
      setIdentity(cached && cached.keyId === record.keyId ? cached : null);
      setIdentityChecked(true);
    });
    return () => { cancelled = true; };
  }, [userId, record?.keyId, myKeyQuery.isSuccess]); // eslint-disable-line react-hooks/exhaustive-deps

  const keysQuery = useQuery({
    queryKey: getGetMentorshipThreadKeysQueryKey(enrollmentId),
    queryFn: () => getMentorshipThreadKeys(enrollmentId),
    enabled: !!identity && !!enrollmentId,
    // Realtime events normally announce key changes; polling covers a dropped connection. Poll while
    // this user waits for the key, or while the other participant still lacks it.
    refetchInterval: (query) => {
      const data = query.state.data;
      return data && (!data.myWrap || data.participants.some((participant) => !participant.hasThreadKey)) ? 15_000 : false;
    },
  });
  const keys = keysQuery.data;
  const counterpart = keys?.participants.find((participant) => participant.userId !== userId) ?? null;

  // Open the conversation key, start one, or share it with a participant who lacks it.
  useEffect(() => {
    if (!userId || !identity || !keys) return;
    let cancelled = false;
    const run = async () => {
      const me = keys.participants.find((participant) => participant.userId === userId);
      if (!me || me.keyId !== identity.keyId) return;
      let current: { id: string; key: CryptoKey } | null = null;
      if (keys.myWrap) {
        current = {
          id: keys.myWrap.threadKeyId,
          key: await unwrapThreadKey(keys.myWrap, identity.privateKey, { enrollmentId, recipientId: userId, recipientKeyId: identity.keyId, threadKeyId: keys.myWrap.threadKeyId }),
        };
      } else if (!keys.threadKeyId) {
        const fresh = await newThreadKey();
        current = { id: fresh.threadKeyId, key: fresh.key };
      } else {
        if (!cancelled) { setThreadKey(null); setStatus('waiting'); }
        return;
      }
      const missing = keys.participants.filter((participant) => participant.publicKey && participant.keyId
        && (participant.userId === userId ? !keys.myWrap : !participant.hasThreadKey));
      if (missing.length && !sharing.current) {
        sharing.current = true;
        try {
          const wraps = await Promise.all(missing.map(async (participant) => ({
            userId: participant.userId,
            threadKeyId: current!.id,
            recipientKeyId: participant.keyId!,
            ...await wrapThreadKey(current!.key, participant.publicKey!, { enrollmentId, recipientId: participant.userId, recipientKeyId: participant.keyId!, threadKeyId: current!.id }),
          })));
          const updated = await shareMentorshipThreadKeys(enrollmentId, { wraps });
          qc.setQueryData<MentorshipThreadKeys>(getGetMentorshipThreadKeysQueryKey(enrollmentId), updated);
          // Someone else started a key at the same moment: use theirs.
          if (!keys.myWrap && updated.myWrap?.threadKeyId !== current.id) return;
        } finally { sharing.current = false; }
      }
      if (!cancelled) { setThreadKey(current); setStatus('ready'); setError(''); }
    };
    run().catch((reason: unknown) => {
      if (cancelled) return;
      // 409: the other participant started or changed a key at the same moment. Reload and use it.
      if ((reason as { status?: number })?.status === 409) { void keysQuery.refetch(); return; }
      setStatus('error');
      setError(reason instanceof Error ? reason.message : 'Secure chat could not start.');
      void keysQuery.refetch();
    });
    return () => { cancelled = true; };
  }, [enrollmentId, identity, keys, qc, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!userId || myKeyQuery.isLoading) { setStatus('loading'); return; }
    if (myKeyQuery.isError) { setStatus('error'); setError('Secure chat settings could not be loaded.'); return; }
    if (!record) { setStatus('setup'); setThreadKey(null); return; }
    if (!identityChecked) { setStatus('loading'); return; }
    if (!identity) { setStatus('locked'); setThreadKey(null); return; }
    if (keysQuery.isError) { setStatus('error'); setError('The conversation key could not be loaded.'); return; }
    if (!keys) setStatus('loading');
  }, [userId, myKeyQuery.isLoading, myKeyQuery.isError, record, identityChecked, identity, keys, keysQuery.isError]);

  useEffect(() => { setThreadKey(null); }, [enrollmentId]);

  const saveIdentity = useCallback(async (pin: string) => {
    if (!userId) throw new Error('Sign in first.');
    const created = await createIdentity(userId, pin);
    const saved = await saveMyChatKey(created.record);
    qc.setQueryData(getGetMyChatKeyQueryKey(), saved);
    await cacheIdentity(userId, { keyId: created.record.keyId, privateKey: created.privateKey });
    setIdentity({ keyId: created.record.keyId, privateKey: created.privateKey });
    setIdentityChecked(true);
    await qc.invalidateQueries({ queryKey: getGetMentorshipThreadKeysQueryKey(enrollmentId) });
  }, [enrollmentId, qc, userId]);

  const unlock = useCallback(async (pin: string) => {
    if (!userId || !record) throw new Error('Secure chat is not set up yet.');
    const privateKey = await unlockIdentity(userId, record, pin);
    await cacheIdentity(userId, { keyId: record.keyId, privateKey });
    setIdentity({ keyId: record.keyId, privateKey });
    setIdentityChecked(true);
  }, [record, userId]);

  const lock = useCallback(async () => {
    await clearSecureChatKeys();
    setIdentity(null);
    setThreadKey(null);
    setStatus(record ? 'locked' : 'setup');
  }, [record]);

  const encrypt = useCallback(async (context: Omit<MessageContext, 'enrollmentId'>, payload: SecurePayload) => {
    if (!threadKey) throw new Error('Unlock secure chat before sending.');
    return encryptPayload(threadKey.key, threadKey.id, { ...context, enrollmentId }, payload);
  }, [enrollmentId, threadKey]);

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: getGetMyChatKeyQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetMentorshipThreadKeysQueryKey(enrollmentId) });
  }, [enrollmentId, qc]);

  return {
    status, error, counterpart,
    threadKey: status === 'ready' ? threadKey?.key ?? null : null,
    threadKeyId: status === 'ready' ? threadKey?.id ?? null : null,
    setUp: saveIdentity, unlock, resetPin: saveIdentity, lock, encrypt, refresh,
  };
}
