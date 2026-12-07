import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGetMentorshipThreadKeysQueryKey, getGetMyChatKeyQueryKey, getMentorshipThreadKeys, getMyChatKey,
  registerMentorshipDevice, type MentorshipThreadKeyBackup, type MentorshipThreadParticipantKey,
} from '@workspace/api-client-react';
import {
  changeDevicePin, chatRosterFingerprint, ciphertextKeyId, createChatDevice, decryptDeviceMessage,
  decryptPayload, DEVICE_MESSAGE_PREFIX, encryptDeviceMessage, openChatDevice, openThreadKeyBackup,
  unlockIdentity, unlockRecoveryIdentity, unwrapThreadKey,
  type MessageContext, type OpenChatDevice, type RecoveredIdentity, type SecurePayload, type StoredChatDevice,
} from './chat-crypto';

const DB_NAME = 'adhyayaan-secure-chat';
const IDENTITIES = 'identity';
const DEVICES = 'devices';
const VERIFICATIONS = 'verified-rosters';
const EMPTY_HISTORY = new Map<string, CryptoKey>();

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

function savedDevice(userId: string) {
  return storeRequest<StoredChatDevice | undefined>(DEVICES, 'readonly', (store) => store.get(userId));
}

async function registerBrowser(userId: string) {
  let device = await savedDevice(userId);
  if (!device) {
    const created = await createChatDevice(userId);
    try {
      await storeRequest(DEVICES, 'readwrite', (store) => store.add(created, userId));
      device = created;
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'ConstraintError') throw error;
      // A second tab may have created the browser's device in the meantime.
      device = await savedDevice(userId);
      if (!device) throw error;
    }
  }
  await registerMentorshipDevice(device.id, { userId, publicKey: device.publicKey, signingPublicKey: device.signingPublicKey });
  return device;
}

function deviceQueryKey(userId?: string) {
  return ['mentorship-chat-device', userId] as const;
}

/** Mounted once for signed-in learners and guides, so contacts can receive messages while offline. */
export function useMentorshipDevice(userId?: string) {
  return useQuery({
    queryKey: deviceQueryKey(userId),
    queryFn: () => registerBrowser(userId!),
    enabled: !!userId,
    staleTime: Infinity,
  });
}

const unlockedDeviceKey = (userId?: string, record?: StoredChatDevice) =>
  ['mentorship-open-chat-device', userId, record?.id, record?.iv] as const;

const browserTabId = Math.random().toString(36);

export function useUnlockedMentorshipDevice(userId?: string) {
  const qc = useQueryClient();
  const deviceQuery = useMentorshipDevice(userId);
  const record = deviceQuery.data;
  const queryKey = unlockedDeviceKey(userId, record);
  const openDevice = useQuery<OpenChatDevice | null>({
    queryKey,
    queryFn: () => openChatDevice(userId!, record!),
    enabled: !!userId && !!record && !record.pinSalt,
    staleTime: Infinity,
  });
  const channel = useRef<BroadcastChannel | null>(null);

  function forget() {
    qc.setQueriesData<OpenChatDevice | null>({ queryKey: ['mentorship-open-chat-device', userId] }, null);
  }

  useEffect(() => {
    if (!userId || typeof BroadcastChannel === 'undefined') return;
    const updates = new BroadcastChannel(`adhyayaan-chat-lock-${userId}`);
    channel.current = updates;
    updates.onmessage = ({ data }) => {
      if (data?.source === browserTabId) return;
      qc.setQueriesData<OpenChatDevice | null>({ queryKey: ['mentorship-open-chat-device', userId] }, null);
      if (data?.type === 'pin-changed') void qc.invalidateQueries({ queryKey: deviceQueryKey(userId) });
    };
    return () => { updates.close(); channel.current = null; };
  }, [qc, userId]);

  async function unlock(pin: string) {
    if (!userId || !record) throw new Error('This device’s chat key has not loaded.');
    qc.setQueryData(queryKey, await openChatDevice(userId, record, pin));
  }

  async function setPin(previous?: string, next?: string) {
    if (!openDevice.data || !userId || !record) throw new Error('Open secure chat before changing its PIN.');
    const updated = await changeDevicePin(userId, record, previous, next);
    await storeRequest(DEVICES, 'readwrite', (store) => store.put(updated, userId));
    qc.setQueryData(unlockedDeviceKey(userId, updated), openDevice.data);
    qc.setQueryData(deviceQueryKey(userId), updated);
    channel.current?.postMessage({ source: browserTabId, type: 'pin-changed' });
  }

  function lock() {
    forget();
    channel.current?.postMessage({ source: browserTabId, type: 'lock' });
  }

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: deviceQueryKey(userId) });
    void qc.invalidateQueries({ queryKey: ['mentorship-open-chat-device', userId] });
  }, [qc, userId]);

  return { record, key: openDevice.data ?? null, error: deviceQuery.error ?? openDevice.error, unlock, setPin, lock, refresh };
}

const archiveIdentityQueryKey = (userId?: string) => ['mentorship-open-archive', userId] as const;

export function useMentorshipArchiveIdentity(userId?: string) {
  return useQuery({
    queryKey: archiveIdentityQueryKey(userId),
    queryFn: async () => (await storeRequest<ArchiveIdentity | undefined>(IDENTITIES, 'readonly', (store) => store.get(userId!))) ?? null,
    enabled: !!userId,
    staleTime: Infinity,
  }).data;
}

export async function openMentorshipArchiveBackup(
  identity: ArchiveIdentity, userId: string, enrollmentId: string, backup: MentorshipThreadKeyBackup,
) {
  if (identity.historyKey) return openThreadKeyBackup(identity, userId, enrollmentId, backup);
  if (!backup.ephemeralPublicKey || backup.recipientKeyId !== identity.keyId) return null;
  return unwrapThreadKey({ ...backup, ephemeralPublicKey: backup.ephemeralPublicKey }, identity.privateKey, {
    enrollmentId, recipientId: userId, recipientKeyId: backup.recipientKeyId, threadKeyId: backup.threadKeyId,
  });
}

/** Legacy unlocks are removed on sign-out. The public-facing device identity stays on this browser. */
export async function clearSecureChatKeys(): Promise<void> {
  try { await storeRequest(IDENTITIES, 'readwrite', (store) => store.clear()); }
  catch { /* No legacy unlock saved on this browser. */ }
}

type SecureChatStatus = 'loading' | 'locked' | 'waiting' | 'ready' | 'error';

export interface SecureThread {
  status: SecureChatStatus;
  error: string;
  counterpart: MentorshipThreadParticipantKey | null;
  unlocked: boolean;
  hasPin: boolean;
  securityCode: string;
  verified: boolean;
  securityCodeChanged: boolean;
  archiveProtection: 'pin' | 'recovery' | null;
  archiveUnlocked: boolean;
  enablePin: (pin: string) => Promise<void>;
  removePin: (pin: string) => Promise<void>;
  unlock: (pin: string) => Promise<void>;
  verify: () => Promise<void>;
  lock: () => void;
  openArchive: (secret: string) => Promise<void>;
  encrypt: (context: Omit<MessageContext, 'enrollmentId'>, payload: SecurePayload) => Promise<string>;
  decrypt: (context: Omit<MessageContext, 'enrollmentId'>, ciphertext: string) => Promise<SecurePayload>;
  refresh: () => void;
}

export function useSecureThread(enrollmentId: string, userId?: string): SecureThread {
  const qc = useQueryClient();
  const browser = useUnlockedMentorshipDevice(userId);
  const { key: currentDevice, refresh: refreshDevice } = browser;
  const [history, setHistory] = useState<{ enrollmentId: string; identity: ArchiveIdentity; keys: Map<string, CryptoKey> } | null>(null);
  const [verification, setVerification] = useState<{ key: string; code: string; verified: boolean } | null>(null);
  const [fingerprint, setFingerprint] = useState<{ roster: string; code: string } | null>(null);

  const keysQuery = useQuery({
    queryKey: [...getGetMentorshipThreadKeysQueryKey(enrollmentId), userId],
    queryFn: ({ signal }) => getMentorshipThreadKeys(enrollmentId, { signal }),
    enabled: !!currentDevice && !!enrollmentId,
    refetchInterval: 15_000,
  });
  const keys = keysQuery.data;
  const counterpart = keys?.participants.find((person) => person.userId !== userId) ?? null;
  const roster = keys?.deviceRosterId;
  const verificationKey = userId && enrollmentId ? `${userId}/${enrollmentId}` : '';

  useEffect(() => {
    if (!roster || !keys) return;
    let cancelled = false;
    void chatRosterFingerprint(keys.devices).then((code) => { if (!cancelled) setFingerprint({ roster, code }); });
    return () => { cancelled = true; };
  }, [keys, roster]);

  useEffect(() => {
    if (!verificationKey) return;
    let cancelled = false;
    if (!fingerprint || fingerprint.roster !== roster) return;
    const current = { code: fingerprint.code, verified: false };
    void storeRequest<typeof current | undefined>(VERIFICATIONS, 'readonly', (store) => store.get(verificationKey))
      .then(async (record) => {
        if (cancelled) return;
        setVerification({ key: verificationKey, ...(record ?? current) });
        if (!record) await storeRequest(VERIFICATIONS, 'readwrite', (store) => store.add(current, verificationKey));
      })
      .catch(() => { /* Verification is optional. */ });
    return () => { cancelled = true; };
  }, [fingerprint, roster, verificationKey]);

  const archiveQuery = useQuery({
    queryKey: [...getGetMyChatKeyQueryKey(), userId],
    queryFn: ({ signal }) => getMyChatKey({ signal }),
    enabled: !!currentDevice,
    staleTime: 60_000,
  });
  const archiveRecord = archiveQuery.data?.key;
  const unlockedArchive = useMentorshipArchiveIdentity(currentDevice ? userId : undefined);
  const archiveIdentity = unlockedArchive?.keyId === archiveRecord?.keyId ? unlockedArchive : null;
  const historicalKeys = archiveIdentity && history?.identity === archiveIdentity && history.enrollmentId === enrollmentId
    ? history.keys : EMPTY_HISTORY;

  useEffect(() => {
    if (!userId || !keys || !archiveIdentity) return;
    let cancelled = false;
    const load = async () => {
      const recovered = new Map<string, CryptoKey>();
      await Promise.all(keys.backups.map(async (backup) => {
        try {
          const key = await openMentorshipArchiveBackup(archiveIdentity, userId, enrollmentId, backup);
          if (key) recovered.set(backup.threadKeyId, key);
        } catch { /* A damaged backup cannot block the rest of the conversation history. */ }
      }));
      if (!cancelled) setHistory({ enrollmentId, identity: archiveIdentity, keys: recovered });
    };
    void load();
    return () => { cancelled = true; };
  }, [archiveIdentity, enrollmentId, keys, userId]);

  const openArchive = async (secret: string) => {
    if (!userId || !archiveRecord) throw new Error('No earlier chat key was found for this account.');
    const identity = archiveRecord.recoveryCodeProtected
      ? await unlockRecoveryIdentity(userId, archiveRecord, secret.trim())
      : { keyId: archiveRecord.keyId, privateKey: await unlockIdentity(userId, archiveRecord, secret.trim()) };
    qc.setQueryData(archiveIdentityQueryKey(userId), identity);
    try { await storeRequest(IDENTITIES, 'readwrite', (store) => store.put(identity, userId)); }
    catch { /* Keep the old history open in this tab. */ }
  };

  const securityCode = roster && fingerprint?.roster === roster ? fingerprint.code : '';
  const previousCode = verification?.key === verificationKey ? verification.code : '';
  const verify = async () => {
    if (!securityCode || !verificationKey) return;
    const record = { code: securityCode, verified: true };
    await storeRequest(VERIFICATIONS, 'readwrite', (store) => store.put(record, verificationKey));
    setVerification({ key: verificationKey, ...record });
  };

  const refresh = useCallback(() => {
    refreshDevice();
    void qc.invalidateQueries({ queryKey: getGetMentorshipThreadKeysQueryKey(enrollmentId) });
  }, [enrollmentId, qc, refreshDevice]);

  const encrypt = useCallback(async (context: Omit<MessageContext, 'enrollmentId'>, payload: SecurePayload) => {
    if (!currentDevice) throw new Error('Unlock chat on this browser before sending.');
    const latest = await qc.fetchQuery({
      queryKey: [...getGetMentorshipThreadKeysQueryKey(enrollmentId), userId],
      queryFn: ({ signal }) => getMentorshipThreadKeys(enrollmentId, { signal }),
      staleTime: 1000,
    });
    if (!latest.deviceRosterId) throw new Error('Your contact needs to sign in once before they can receive encrypted messages.');
    return encryptDeviceMessage(currentDevice, latest.devices, latest.deviceRosterId, { ...context, enrollmentId }, payload);
  }, [currentDevice, enrollmentId, qc, userId]);

  const decrypt = useCallback(async (context: Omit<MessageContext, 'enrollmentId'>, ciphertext: string) => {
    if (!currentDevice || !keys) throw new Error('This browser’s chat key has not loaded.');
    const fullContext = { ...context, enrollmentId };
    if (ciphertext.startsWith(`${DEVICE_MESSAGE_PREFIX}.`)) return decryptDeviceMessage(currentDevice, fullContext, ciphertext, keys.devices);
    const keyId = ciphertextKeyId(ciphertext);
    const key = keyId ? historicalKeys.get(keyId) : null;
    if (!key) throw new Error('Unlock earlier chat history to read this message.');
    return decryptPayload(key, fullContext, ciphertext);
  }, [currentDevice, enrollmentId, historicalKeys, keys]);

  const failed = browser.error ?? keysQuery.error;
  const status: SecureChatStatus = failed ? 'error'
    : browser.record?.pinSalt && !currentDevice ? 'locked'
    : !currentDevice || !keys ? 'loading'
    : roster ? 'ready' : 'waiting';
  const archiveProtection = archiveRecord ? archiveRecord.recoveryCodeProtected ? 'recovery' : 'pin' : null;

  return {
    status, error: failed?.message ?? '', counterpart, unlocked: !!currentDevice && !!keys,
    hasPin: !!browser.record?.pinSalt, securityCode, verified: !!securityCode && securityCode === previousCode && !!verification?.verified,
    securityCodeChanged: !!securityCode && !!previousCode && securityCode !== previousCode,
    archiveProtection, archiveUnlocked: !!archiveIdentity,
    enablePin: (pin) => browser.setPin(undefined, pin), removePin: (pin) => browser.setPin(pin),
    unlock: browser.unlock, verify, lock: browser.lock, openArchive, encrypt, decrypt, refresh,
  };
}
