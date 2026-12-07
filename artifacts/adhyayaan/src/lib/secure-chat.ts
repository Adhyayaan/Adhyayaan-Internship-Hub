import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  backUpMentorshipThreadKey, getGetMentorshipThreadKeysQueryKey, getMentorshipThreadKeys, getMyChatKey, getMyChatSecret,
  reencryptMentorshipMessage, saveMyChatKey,
  type MentorshipThreadKeyBackup, type MentorshipThreadKeys, type MentorshipThreadParticipantKey,
} from '@workspace/api-client-react';
import {
  ciphertextKeyId, createAccountIdentity, decryptDeviceMessage, decryptPayload, DEVICE_MESSAGE_PREFIX, deriveVerifiedThreadKey,
  encryptPayload, openChatDevice, openThreadKeyBackup, sealThreadKeyBackup, unlockAccountIdentity, unlockIdentity,
  unlockRecoveryIdentity, unwrapThreadKey, WrongSecretError,
  type MessageContext, type OpenChatDevice, type RecoveredIdentity, type SecurePayload, type StoredChatDevice,
} from './chat-crypto';

/*
 * Chat is encrypted with keys that belong to the account, not to a browser. The server derives a secret
 * from the user ID (GET /mentorship/chat-secret) that opens the account's private key, which the server
 * stores encrypted. Both participants derive the conversation key from their account keys, and each keeps
 * an encrypted copy of every conversation key it has used, so the whole history opens in any browser.
 *
 * Earlier versions kept keys in this browser's IndexedDB. Those keys are read here only to open older
 * messages and to move the person's own older messages to the account key.
 */

const DB_NAME = 'adhyayaan-secure-chat';
const IDENTITIES = 'identity';
const DEVICES = 'devices';
const VERIFICATIONS = 'verified-rosters';

export const EARLIER_MESSAGE_ERROR = 'This earlier message was encrypted for one browser only.';

type ArchiveIdentity = (Pick<RecoveredIdentity, 'keyId' | 'privateKey'> & { historyKey?: never }) | RecoveredIdentity;

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      for (const name of [IDENTITIES, DEVICES, VERIFICATIONS]) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close older Adhyayaan tabs and reload to finish updating secure chat.'));
  });
}

async function storeRequest<T>(name: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(name, mode);
      const request = run(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(request.error ?? transaction.error);
    });
  } finally { db.close(); }
}

function httpStatus(error: unknown): number | undefined {
  return typeof error === 'object' && error && 'status' in error && typeof error.status === 'number' ? error.status : undefined;
}

/* ------------------------------------------------------------------ */
/* Account key                                                          */
/* ------------------------------------------------------------------ */

const accountQueryKey = (userId?: string) => ['mentorship-chat-account', userId] as const;

async function loadAccount(userId: string, attempt = 0): Promise<RecoveredIdentity> {
  const [{ secret }, { key }] = await Promise.all([getMyChatSecret(), getMyChatKey()]);
  if (key?.recoveryCodeProtected) {
    try { return await unlockAccountIdentity(userId, key, secret); }
    catch (error) { if (!(error instanceof WrongSecretError)) throw error; }
  }
  // No account key yet, or one from before chat keys moved to the account. The earlier record goes
  // inside the new one, still sealed, so its PIN or recovery code can open earlier messages later.
  const replaced = key ? {
    keyId: key.keyId, publicKey: key.publicKey, encryptedPrivateKey: key.encryptedPrivateKey, iv: key.iv, salt: key.salt,
    iterations: key.iterations, recoveryCodeProtected: key.recoveryCodeProtected,
  } : undefined;
  const { record, identity } = await createAccountIdentity(userId, secret, replaced);
  try {
    await saveMyChatKey({ ...record, previousKeyId: key?.keyId ?? null });
    return identity;
  } catch (error) {
    // Another tab or browser saved the account key first. Open that one instead.
    if (httpStatus(error) === 409 && attempt < 2) return loadAccount(userId, attempt + 1);
    throw error;
  }
}

/** Mounted once for signed-in learners and guides, so the account key exists before anyone writes to them. */
export function useChatAccount(userId?: string) {
  return useQuery({
    queryKey: accountQueryKey(userId),
    queryFn: () => loadAccount(userId!),
    enabled: !!userId,
    staleTime: Infinity,
    retry: 1,
  });
}

/* ------------------------------------------------------------------ */
/* Keys from earlier versions, kept in this browser                     */
/* ------------------------------------------------------------------ */

export type EarlierKeys = { device: OpenChatDevice | null; lockedDevice: StoredChatDevice | null; archive: ArchiveIdentity | null };
const NO_EARLIER_KEYS: EarlierKeys = { device: null, lockedDevice: null, archive: null };
const earlierKeysQueryKey = (userId?: string) => ['mentorship-earlier-chat-keys', userId] as const;

async function loadEarlierKeys(userId: string): Promise<EarlierKeys> {
  try {
    const [stored, archive] = await Promise.all([
      storeRequest<StoredChatDevice | undefined>(DEVICES, 'readonly', (store) => store.get(userId)),
      storeRequest<ArchiveIdentity | undefined>(IDENTITIES, 'readonly', (store) => store.get(userId)),
    ]);
    const device = stored && !stored.pinSalt ? await openChatDevice(userId, stored).catch(() => null) : null;
    return { device, lockedDevice: stored?.pinSalt ? stored : null, archive: archive ?? null };
  } catch { return NO_EARLIER_KEYS; }
}

function useEarlierKeys(userId?: string) {
  return useQuery({
    queryKey: earlierKeysQueryKey(userId),
    queryFn: () => loadEarlierKeys(userId!),
    enabled: !!userId,
    staleTime: Infinity,
  }).data ?? NO_EARLIER_KEYS;
}

async function openArchiveBackup(identity: ArchiveIdentity, userId: string, enrollmentId: string, backup: MentorshipThreadKeyBackup) {
  if (identity.historyKey) return openThreadKeyBackup(identity, userId, enrollmentId, backup);
  if (!backup.ephemeralPublicKey || backup.recipientKeyId !== identity.keyId) return null;
  return unwrapThreadKey({ ...backup, ephemeralPublicKey: backup.ephemeralPublicKey }, identity.privateKey, {
    enrollmentId, recipientId: userId, recipientKeyId: backup.recipientKeyId, threadKeyId: backup.threadKeyId,
  });
}

/** Unlocked earlier keys are removed on sign-out. */
export async function clearSecureChatKeys(): Promise<void> {
  try { await storeRequest(IDENTITIES, 'readwrite', (store) => store.clear()); }
  catch { /* No earlier key saved on this browser. */ }
}

/* ------------------------------------------------------------------ */
/* Conversation keys                                                    */
/* ------------------------------------------------------------------ */

type CurrentKey = { id: string; key: CryptoKey };
type KeyRing = { current: CurrentKey | null; keys: Map<string, CryptoKey>; portable: Set<string> };

async function currentThreadKey(account: RecoveredIdentity, userId: string, enrollmentId: string, keys: MentorshipThreadKeys) {
  const me = keys.participants.find((person) => person.userId === userId);
  const peer = keys.participants.find((person) => person.userId !== userId);
  if (!keys.threadKeyId || me?.keyId !== account.keyId || !peer?.publicKey) return null;
  const key = await deriveVerifiedThreadKey(account.privateKey, { userId, publicKey: account.publicKey },
    { userId: peer.userId, publicKey: peer.publicKey }, enrollmentId, keys.threadKeyId);
  return { id: keys.threadKeyId, key };
}

const rings = new WeakMap<MentorshipThreadKeys, { account: RecoveredIdentity; archive: ArchiveIdentity | null; ring: Promise<KeyRing> }>();

/** Every conversation key this person can open: the current one, their account's backups and any unlocked earlier key. */
function keyRing(account: RecoveredIdentity, archive: ArchiveIdentity | null, userId: string, enrollmentId: string, keys: MentorshipThreadKeys) {
  const cached = rings.get(keys);
  if (cached?.account === account && cached.archive === archive) return cached.ring;
  const ring = (async (): Promise<KeyRing> => {
    const opened = new Map<string, CryptoKey>();
    const portable = new Set<string>();
    await Promise.all(keys.backups.map(async (backup) => {
      try {
        if (!backup.ephemeralPublicKey && backup.recipientKeyId === account.keyId) {
          const key = await openThreadKeyBackup(account, userId, enrollmentId, backup);
          if (key) { opened.set(backup.threadKeyId, key); portable.add(backup.threadKeyId); }
        } else if (archive) {
          const key = await openArchiveBackup(archive, userId, enrollmentId, backup);
          if (key && !opened.has(backup.threadKeyId)) opened.set(backup.threadKeyId, key);
        }
      } catch { /* A damaged backup cannot block the rest of the conversation history. */ }
    }));
    const current = await currentThreadKey(account, userId, enrollmentId, keys);
    if (current) { opened.set(current.id, current.key); portable.add(current.id); }
    return { current, keys: opened, portable };
  })();
  ring.catch(() => { if (rings.get(keys)?.ring === ring) rings.delete(keys); });
  rings.set(keys, { account, archive, ring });
  return ring;
}

function fetchThreadKeys(qc: QueryClient, enrollmentId: string, userId: string, staleTime: number) {
  return qc.fetchQuery({
    queryKey: [...getGetMentorshipThreadKeysQueryKey(enrollmentId), userId],
    queryFn: ({ signal }) => getMentorshipThreadKeys(enrollmentId, { signal }),
    staleTime,
  });
}

/** Opens a message with the account's keys, or with a key this browser kept from an earlier version. */
function openMessage(ring: KeyRing, earlier: EarlierKeys, keys: MentorshipThreadKeys, context: MessageContext, ciphertext: string) {
  if (ciphertext.startsWith(`${DEVICE_MESSAGE_PREFIX}.`)) {
    if (!earlier.device) throw new Error(EARLIER_MESSAGE_ERROR);
    return decryptDeviceMessage(earlier.device, context, ciphertext, keys.devices);
  }
  const keyId = ciphertextKeyId(ciphertext);
  const key = keyId ? ring.keys.get(keyId) : null;
  if (!key) throw new Error(EARLIER_MESSAGE_ERROR);
  return decryptPayload(key, context, ciphertext);
}

/** Decrypts the last message of a conversation for the conversation list. */
export async function openPreviewMessage(
  qc: QueryClient, account: RecoveredIdentity, earlier: EarlierKeys, userId: string, context: MessageContext, ciphertext: string,
) {
  const keys = await fetchThreadKeys(qc, context.enrollmentId, userId, 15_000);
  const ring = await keyRing(account, earlier.archive, userId, context.enrollmentId, keys);
  return openMessage(ring, earlier, keys, context, ciphertext);
}

export function useChatKeys(userId?: string) {
  const account = useChatAccount(userId).data ?? null;
  const earlier = useEarlierKeys(account ? userId : undefined);
  return { account, earlier };
}

/* ------------------------------------------------------------------ */
/* One conversation                                                     */
/* ------------------------------------------------------------------ */

type SecureChatStatus = 'loading' | 'waiting' | 'ready' | 'error';

export interface SecureThread {
  status: SecureChatStatus;
  error: string;
  counterpart: MentorshipThreadParticipantKey | null;
  unlocked: boolean;
  /** What unlocks earlier messages that only an older key opens, or null when nothing is left to unlock. */
  earlierProtection: 'pin' | 'recovery' | null;
  openEarlier: (secret: string) => Promise<void>;
  /** True when a message opens only with a key from an earlier version, so other browsers cannot read it yet. */
  isEarlier: (ciphertext: string) => boolean;
  /** True when a message uses the current conversation key, which editing requires. */
  isCurrent: (ciphertext: string) => boolean;
  moveToAccountKey: (context: Omit<MessageContext, 'enrollmentId'>, payload: SecurePayload) => Promise<void>;
  encrypt: (context: Omit<MessageContext, 'enrollmentId'>, payload: SecurePayload) => Promise<string>;
  decrypt: (context: Omit<MessageContext, 'enrollmentId'>, ciphertext: string) => Promise<SecurePayload>;
  refresh: () => void;
}

export function useSecureThread(enrollmentId: string, userId?: string): SecureThread {
  const qc = useQueryClient();
  const accountQuery = useChatAccount(userId);
  const account = accountQuery.data ?? null;
  const earlier = useEarlierKeys(account ? userId : undefined);
  const [opened, setOpened] = useState<{ keys: MentorshipThreadKeys; account: RecoveredIdentity; earlier: EarlierKeys; ring: KeyRing } | null>(null);
  const [ringError, setRingError] = useState<Error | null>(null);
  const backedUp = useRef(new Set<string>());
  const reloadedFor = useRef('');

  const keysQuery = useQuery({
    queryKey: [...getGetMentorshipThreadKeysQueryKey(enrollmentId), userId],
    queryFn: ({ signal }) => getMentorshipThreadKeys(enrollmentId, { signal }),
    enabled: !!account && !!enrollmentId,
    refetchInterval: 15_000,
  });
  const keys = keysQuery.data;
  const counterpart = keys?.participants.find((person) => person.userId !== userId) ?? null;
  const ring = opened && opened.keys === keys && opened.account === account && opened.earlier === earlier ? opened.ring : null;

  useEffect(() => {
    if (!account || !keys || !userId) return;
    let cancelled = false;
    const me = keys.participants.find((person) => person.userId === userId);
    // Another browser replaced the account key after this one loaded it, or the key was removed on the
    // server. Load the saved key again; with none saved, a new one is created.
    const serverKeyId = me ? me.keyId ?? 'none' : null;
    if (serverKeyId && serverKeyId !== account.keyId && reloadedFor.current !== serverKeyId) {
      reloadedFor.current = serverKeyId;
      void qc.invalidateQueries({ queryKey: accountQueryKey(userId) });
      return;
    }
    void keyRing(account, earlier.archive, userId, enrollmentId, keys).then(async (next) => {
      if (cancelled) return;
      setRingError(null);
      setOpened({ keys, account, earlier, ring: next });
      const current = next.current;
      const saved = current && keys.backups.some((backup) => backup.threadKeyId === current.id && backup.recipientKeyId === account.keyId);
      if (!current || saved || backedUp.current.has(current.id)) return;
      backedUp.current.add(current.id);
      // A copy of the conversation key sealed for this account keeps history readable after either account key changes.
      try {
        await backUpMentorshipThreadKey(enrollmentId, await sealThreadKeyBackup(account, userId, enrollmentId, current.id, current.key));
      } catch { backedUp.current.delete(current.id); }
    }, (error: unknown) => {
      if (!cancelled) setRingError(error instanceof Error ? error : new Error('The conversation key could not be opened.'));
    });
    return () => { cancelled = true; };
  }, [account, earlier, enrollmentId, keys, qc, userId]);

  const openEarlier = useCallback(async (secret: string) => {
    if (!userId || !account) throw new Error('Secure chat has not loaded yet.');
    const code = secret.trim();
    const archived = account.archived;
    let archive: ArchiveIdentity | null = null;
    if (archived) {
      try {
        archive = archived.recoveryCodeProtected
          ? await unlockRecoveryIdentity(userId, archived, code)
          : { keyId: archived.keyId, privateKey: await unlockIdentity(userId, archived, code) };
      } catch { /* Try this browser's own earlier key next. */ }
    }
    const device = earlier.lockedDevice ? await openChatDevice(userId, earlier.lockedDevice, code).catch(() => null) : null;
    if (!archive && !device) throw new Error('That PIN or recovery code did not open your earlier messages.');
    if (archive) {
      const unlocked = archive;
      try { await storeRequest(IDENTITIES, 'readwrite', (store) => store.put(unlocked, userId)); }
      catch { /* Keep the earlier messages open in this tab. */ }
    }
    qc.setQueryData<EarlierKeys>(earlierKeysQueryKey(userId), (current) => ({
      ...(current ?? NO_EARLIER_KEYS), ...(archive ? { archive } : {}), ...(device ? { device, lockedDevice: null } : {}),
    }));
  }, [account, earlier.lockedDevice, qc, userId]);

  const refresh = useCallback(() => {
    if (accountQuery.error) void qc.invalidateQueries({ queryKey: accountQueryKey(userId) });
    void qc.invalidateQueries({ queryKey: getGetMentorshipThreadKeysQueryKey(enrollmentId) });
  }, [accountQuery.error, enrollmentId, qc, userId]);

  const encrypt = useCallback(async (context: Omit<MessageContext, 'enrollmentId'>, payload: SecurePayload) => {
    if (!account || !userId) throw new Error('Secure chat has not loaded yet.');
    const latest = await fetchThreadKeys(qc, enrollmentId, userId, 1000);
    const current = await currentThreadKey(account, userId, enrollmentId, latest);
    if (!current) throw new Error('Your contact needs to sign in once before they can receive encrypted messages.');
    return encryptPayload(current.key, current.id, { ...context, enrollmentId }, payload);
  }, [account, enrollmentId, qc, userId]);

  const decrypt = useCallback(async (context: Omit<MessageContext, 'enrollmentId'>, ciphertext: string) => {
    if (!ring || !keys) throw new Error('Secure chat has not loaded yet.');
    return openMessage(ring, earlier, keys, { ...context, enrollmentId }, ciphertext);
  }, [earlier, enrollmentId, keys, ring]);

  const isEarlier = useCallback((ciphertext: string) => {
    if (ciphertext.startsWith(`${DEVICE_MESSAGE_PREFIX}.`)) return true;
    const keyId = ciphertextKeyId(ciphertext);
    return !!ring && !!keyId && !ring.portable.has(keyId);
  }, [ring]);

  const isCurrent = useCallback((ciphertext: string) => {
    const keyId = ciphertextKeyId(ciphertext);
    return !!keyId && keyId === ring?.current?.id;
  }, [ring]);

  const moveToAccountKey = useCallback(async (context: Omit<MessageContext, 'enrollmentId'>, payload: SecurePayload) => {
    const ciphertext = await encrypt(context, payload);
    await reencryptMentorshipMessage(enrollmentId, context.messageId, { ciphertext });
  }, [encrypt, enrollmentId]);

  const failed = accountQuery.error ?? keysQuery.error ?? ringError;
  const status: SecureChatStatus = failed ? 'error'
    : !account || !keys || !ring ? 'loading'
    : ring.current ? 'ready' : 'waiting';
  const archived = account?.archived;
  const archiveOpen = !!archived && earlier.archive?.keyId === archived.keyId;
  const earlierProtection = earlier.lockedDevice || (archived && !archiveOpen && !archived.recoveryCodeProtected) ? 'pin'
    : archived && !archiveOpen ? 'recovery' : null;

  return {
    status, error: failed?.message ?? '', counterpart, unlocked: !!ring,
    earlierProtection, openEarlier, isEarlier, isCurrent, moveToAccountKey, encrypt, decrypt, refresh,
  };
}
