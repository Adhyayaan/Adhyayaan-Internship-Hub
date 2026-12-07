/** Browser-side encryption for verified mentorship chat and earlier message history. */
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const PIN_ITERATIONS = 600_000;
export const CIPHERTEXT_PREFIX = 'v1';

/** TypeScript 5.7+ wants ArrayBuffer-backed views for Web Crypto. */
type Bytes = Uint8Array<ArrayBuffer>;

export function toB64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64(value: string): Bytes {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function random(length: number): Bytes {
  return globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(length)));
}

const text = (value: string): Bytes => enc.encode(value) as Bytes;

export class WrongPinError extends Error {
  constructor() { super('That PIN is not correct.'); this.name = 'WrongPinError'; }
}

export class WrongSecretError extends Error {
  constructor(message = 'That recovery code did not open this chat key.') { super(message); this.name = 'WrongSecretError'; }
}

export class DecryptError extends Error {
  constructor(message = 'This message could not be decrypted on this device.') { super(message); this.name = 'DecryptError'; }
}

/* ------------------------------------------------------------------ */
/* Identity key, protected by the chat PIN                             */
/* ------------------------------------------------------------------ */

export interface ChatIdentityRecord {
  keyId: string;
  publicKey: string;
  encryptedPrivateKey: string;
  iv: string;
  salt: string;
  iterations: number;
}

async function pinKey(pin: string, salt: Bytes, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', text(pin), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

const identityAad = (userId: string, keyId: string) => text(`adhyayaan/chat-identity/v1/${userId}/${keyId}`);

/** The private key stays non-extractable once imported: page scripts can use it but not copy it out. */
function importPrivateKey(pkcs8: Bytes): Promise<CryptoKey> {
  return subtle().importKey('pkcs8', pkcs8, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
}

function importPublicKey(spki: string): Promise<CryptoKey> {
  return subtle().importKey('spki', fromB64(spki), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
}

export async function createIdentity(userId: string, pin: string, iterations = PIN_ITERATIONS): Promise<{ record: ChatIdentityRecord; privateKey: CryptoKey }> {
  const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const publicKey = await subtle().exportKey('spki', pair.publicKey);
  const pkcs8 = new Uint8Array(await subtle().exportKey('pkcs8', pair.privateKey));
  const keyId = globalThis.crypto.randomUUID();
  const salt = random(16);
  const iv = random(12);
  const sealed = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: identityAad(userId, keyId) }, await pinKey(pin, salt, iterations), pkcs8);
  const privateKey = await importPrivateKey(pkcs8);
  pkcs8.fill(0);
  return {
    record: { keyId, publicKey: toB64(publicKey), encryptedPrivateKey: toB64(sealed), iv: toB64(iv), salt: toB64(salt), iterations },
    privateKey,
  };
}

async function openLegacyIdentity(userId: string, record: ChatIdentityRecord, pin: string): Promise<Bytes> {
  try {
    const key = await pinKey(pin, fromB64(record.salt), record.iterations);
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(record.iv), additionalData: identityAad(userId, record.keyId) }, key, fromB64(record.encryptedPrivateKey)));
  } catch {
    throw new WrongPinError();
  }
}

export async function unlockIdentity(userId: string, record: ChatIdentityRecord, pin: string): Promise<CryptoKey> {
  const pkcs8 = await openLegacyIdentity(userId, record, pin);
  try { return await importPrivateKey(pkcs8); } finally { pkcs8.fill(0); }
}

export type RecoveryRecord = Omit<ChatIdentityRecord, 'iterations'>;
/** A key record that an account key replaced, kept sealed exactly as it was stored. Its own PIN or recovery code opens it. */
export type ArchivedChatKey = RecoveryRecord & { iterations: number; recoveryCodeProtected: boolean };
export type RecoveredIdentity = {
  keyId: string;
  publicKey: string;
  privateKey: CryptoKey;
  historyKey: CryptoKey;
  legacy?: { keyId: string; privateKey: CryptoKey };
  archived?: ArchivedChatKey;
};

/** Keeps the sealed record small enough for the server's size limit. A record nested deeper than this is dropped. */
const MAX_ARCHIVED_KEY_LENGTH = 1_400;

function archivedChatKey(value: unknown): ArchivedChatKey | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const strings = ['keyId', 'publicKey', 'encryptedPrivateKey', 'iv', 'salt'] as const;
  if (!strings.every((field) => typeof record[field] === 'string')) return undefined;
  if (typeof record.iterations !== 'number' || typeof record.recoveryCodeProtected !== 'boolean') return undefined;
  return {
    keyId: record.keyId as string, publicKey: record.publicKey as string, encryptedPrivateKey: record.encryptedPrivateKey as string,
    iv: record.iv as string, salt: record.salt as string, iterations: record.iterations, recoveryCodeProtected: record.recoveryCodeProtected,
  };
}

export function newRecoveryCode(): string {
  return toB64(random(32));
}

async function recoveryKey(code: string, salt: Bytes, info: string): Promise<CryptoKey> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(code) || toB64(fromB64(code)) !== code) {
    throw new Error('Enter the recovery code you saved when you set up chat.');
  }
  const base = await subtle().importKey('raw', fromB64(code), 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: text(info) }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function recoveryAad(userId: string, record: Pick<RecoveryRecord, 'keyId' | 'publicKey'>) {
  return text(JSON.stringify(['adhyayaan/chat-identity/v2', userId, record.keyId, record.publicKey]));
}

export async function createRecoveryIdentity(
  userId: string, code: string, previous?: { record: ChatIdentityRecord; pin: string }, replaced?: ArchivedChatKey,
) {
  const legacyBytes = previous ? await openLegacyIdentity(userId, previous.record, previous.pin) : null;
  try {
    const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    const publicKey = toB64(await subtle().exportKey('spki', pair.publicKey));
    const pkcs8 = new Uint8Array(await subtle().exportKey('pkcs8', pair.privateKey));
    try {
      const keyId = globalThis.crypto.randomUUID();
      const salt = random(16);
      const iv = random(12);
      const record = { keyId, publicKey, salt: toB64(salt), iv: toB64(iv) };
      const legacy = previous && legacyBytes ? { keyId: previous.record.keyId, pkcs8: toB64(legacyBytes) } : undefined;
      const fits = replaced ? JSON.stringify(replaced).length <= MAX_ARCHIVED_KEY_LENGTH : false;
      const archived = replaced && fits ? archivedChatKey(replaced) : undefined;
      const historyKey = await recoveryKey(code, salt, 'adhyayaan/chat-history/v2');
      const sealed = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: recoveryAad(userId, record) },
        await recoveryKey(code, salt, 'adhyayaan/chat-identity/v2'), text(JSON.stringify({ pkcs8: toB64(pkcs8), legacy, archived })));
      const identity: RecoveredIdentity = { keyId, publicKey, historyKey, privateKey: await importPrivateKey(pkcs8), archived };
      if (legacy && legacyBytes) identity.legacy = { keyId: legacy.keyId, privateKey: await importPrivateKey(legacyBytes) };
      return { record: { ...record, encryptedPrivateKey: toB64(sealed) }, identity };
    } finally { pkcs8.fill(0); }
  } finally { legacyBytes?.fill(0); }
}

export async function unlockRecoveryIdentity(userId: string, record: RecoveryRecord, code: string): Promise<RecoveredIdentity> {
  const salt = fromB64(record.salt);
  const key = await recoveryKey(code, salt, 'adhyayaan/chat-identity/v2');
  let plain: ArrayBuffer;
  try {
    plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(record.iv), additionalData: recoveryAad(userId, record) },
      key, fromB64(record.encryptedPrivateKey));
  } catch {
    throw new WrongSecretError();
  }
  const importEncoded = async (encoded: string) => {
    const bytes = fromB64(encoded);
    try { return await importPrivateKey(bytes); } finally { bytes.fill(0); }
  };
  try {
    const payload = JSON.parse(dec.decode(plain)) as { pkcs8: string; legacy?: { keyId: string; pkcs8: string }; archived?: unknown };
    const identity: RecoveredIdentity = {
      keyId: record.keyId, publicKey: record.publicKey, privateKey: await importEncoded(payload.pkcs8),
      historyKey: await recoveryKey(code, salt, 'adhyayaan/chat-history/v2'), archived: archivedChatKey(payload.archived),
    };
    if (payload.legacy) identity.legacy = { keyId: payload.legacy.keyId, privateKey: await importEncoded(payload.legacy.pkcs8) };
    return identity;
  } finally { new Uint8Array(plain).fill(0); }
}

/**
 * The account's chat key, opened with the secret the server derives from the user ID. Any browser the
 * person signs in to gets the same secret, so it opens the same key and reads the same history.
 * When it replaces an older key that a PIN or recovery code protects, the older record travels with it.
 */
export function createAccountIdentity(userId: string, accountSecret: string, replaced?: ArchivedChatKey) {
  return createRecoveryIdentity(userId, accountSecret, undefined, replaced);
}

export function unlockAccountIdentity(userId: string, record: RecoveryRecord, accountSecret: string) {
  return unlockRecoveryIdentity(userId, record, accountSecret);
}

export type VerifiedParticipant = { userId: string; publicKey: string };

export async function chatFingerprint(participant: VerifiedParticipant): Promise<string> {
  const hash = new Uint8Array(await subtle().digest('SHA-256',
    text(JSON.stringify(['adhyayaan/chat-contact/v2', participant.userId, participant.publicKey]))));
  const hex = Array.from(hash.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{8}/g)!.join('-').toUpperCase();
}

export async function deriveVerifiedThreadKey(
  privateKey: CryptoKey, me: VerifiedParticipant, peer: VerifiedParticipant, enrollmentId: string, threadKeyId: string,
): Promise<CryptoKey> {
  const ordered = me.userId < peer.userId ? [me, peer] : [peer, me];
  const info = text(JSON.stringify(['adhyayaan/verified-thread/v2', enrollmentId, threadKeyId,
    ordered.map((participant) => [participant.userId, participant.publicKey])]));
  return wrappingKey(privateKey, await importPublicKey(peer.publicKey), info, true);
}

function historyAad(enrollmentId: string, userId: string, keyId: string, threadKeyId: string) {
  return text(JSON.stringify(['adhyayaan/thread-history/v2', enrollmentId, userId, keyId, threadKeyId]));
}

export async function sealThreadKeyBackup(identity: RecoveredIdentity, userId: string, enrollmentId: string, threadKeyId: string, key: CryptoKey) {
  const raw = new Uint8Array(await subtle().exportKey('raw', key));
  const iv = random(12);
  try {
    const wrappedKey = await subtle().encrypt({ name: 'AES-GCM', iv,
      additionalData: historyAad(enrollmentId, userId, identity.keyId, threadKeyId) }, identity.historyKey, raw);
    return { threadKeyId, recipientKeyId: identity.keyId, iv: toB64(iv), wrappedKey: toB64(wrappedKey) };
  } finally { raw.fill(0); }
}

export async function openThreadKeyBackup(identity: RecoveredIdentity, userId: string, enrollmentId: string,
  backup: { threadKeyId: string; recipientKeyId: string; ephemeralPublicKey: string | null; iv: string; wrappedKey: string },
): Promise<CryptoKey | null> {
  if (backup.ephemeralPublicKey) {
    if (!identity.legacy || backup.recipientKeyId !== identity.legacy.keyId) return null;
    return unwrapThreadKey({ ...backup, ephemeralPublicKey: backup.ephemeralPublicKey }, identity.legacy.privateKey, {
      enrollmentId, recipientId: userId, recipientKeyId: backup.recipientKeyId, threadKeyId: backup.threadKeyId,
    });
  }
  if (backup.recipientKeyId !== identity.keyId) return null;
  const raw = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(backup.iv),
    additionalData: historyAad(enrollmentId, userId, identity.keyId, backup.threadKeyId) }, identity.historyKey, fromB64(backup.wrappedKey)));
  try { return await subtle().importKey('raw', raw, 'AES-GCM', false, ['decrypt']); } finally { raw.fill(0); }
}

/* ------------------------------------------------------------------ */
/* Conversation key, wrapped for each participant                      */
/* ------------------------------------------------------------------ */

export interface WrapContext { enrollmentId: string; recipientId: string; recipientKeyId: string; threadKeyId: string }
export interface WrappedThreadKey { ephemeralPublicKey: string; iv: string; wrappedKey: string }

const wrapInfo = (c: WrapContext) => text(`adhyayaan/thread-key/v1/${c.enrollmentId}/${c.recipientId}/${c.recipientKeyId}/${c.threadKeyId}`);

async function wrappingKey(privateKey: CryptoKey, publicKey: CryptoKey, info: Bytes, extractable = false): Promise<CryptoKey> {
  const shared = await subtle().deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const hkdf = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(new ArrayBuffer(32)), info }, hkdf, { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt']);
}

/** A new conversation key. It is extractable only so it can be wrapped for the other participant. */
export async function newThreadKey(): Promise<{ threadKeyId: string; key: CryptoKey }> {
  const key = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']) as CryptoKey;
  return { threadKeyId: globalThis.crypto.randomUUID(), key };
}

export async function wrapThreadKey(threadKey: CryptoKey, recipientPublicKey: string, context: WrapContext): Promise<WrappedThreadKey> {
  const ephemeral = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const info = wrapInfo(context);
  const key = await wrappingKey(ephemeral.privateKey, await importPublicKey(recipientPublicKey), info);
  const raw = new Uint8Array(await subtle().exportKey('raw', threadKey));
  const iv = random(12);
  const wrapped = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: info }, key, raw);
  raw.fill(0);
  return { ephemeralPublicKey: toB64(await subtle().exportKey('spki', ephemeral.publicKey)), iv: toB64(iv), wrappedKey: toB64(wrapped) };
}

export async function unwrapThreadKey(wrap: WrappedThreadKey, privateKey: CryptoKey, context: WrapContext): Promise<CryptoKey> {
  const info = wrapInfo(context);
  let raw: Bytes;
  try {
    const key = await wrappingKey(privateKey, await importPublicKey(wrap.ephemeralPublicKey), info);
    raw = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(wrap.iv), additionalData: info }, key, fromB64(wrap.wrappedKey)));
  } catch {
    throw new DecryptError('The conversation key could not be opened with your chat key.');
  }
  try { return await subtle().importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']); } finally { raw.fill(0); }
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

export type SecureMessageKind = 'text' | 'meeting' | 'question' | 'question_response';
export interface MessageContext { enrollmentId: string; messageId: string; senderId: string; kind: SecureMessageKind }

export interface SecureAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  /** The file's own AES key and iv. Absent for files shared before secure chat, which are stored as sent. */
  key?: string;
  iv?: string;
}

export interface SecurePayload {
  v: 1;
  body: string;
  meetingUrl?: string | null;
  meetingStartsAt?: string | null;
  meetingAgenda?: string;
  question?: { type: 'multiple_choice' | 'open_response'; options: string[] } | null;
  attachments?: SecureAttachment[];
}

const messageAad = (c: MessageContext) => text(`adhyayaan/message/v1/${c.enrollmentId}/${c.messageId}/${c.senderId}/${c.kind}`);

export function ciphertextKeyId(ciphertext: string): string | null {
  const parts = ciphertext.split('.');
  return parts.length === 4 && parts[0] === CIPHERTEXT_PREFIX ? parts[1]! : null;
}

export async function encryptPayload(threadKey: CryptoKey, threadKeyId: string, context: MessageContext, payload: SecurePayload): Promise<string> {
  const iv = random(12);
  const data = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: messageAad(context) }, threadKey, text(JSON.stringify(payload)));
  return `${CIPHERTEXT_PREFIX}.${threadKeyId}.${toB64(iv)}.${toB64(data)}`;
}

export async function decryptPayload(threadKey: CryptoKey, context: MessageContext, ciphertext: string): Promise<SecurePayload> {
  const [version, , iv, data] = ciphertext.split('.');
  if (version !== CIPHERTEXT_PREFIX || !iv || !data) throw new DecryptError();
  let plain: ArrayBuffer;
  try {
    plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(iv), additionalData: messageAad(context) }, threadKey, fromB64(data));
  } catch {
    throw new DecryptError();
  }
  const payload = normalizePayload(JSON.parse(dec.decode(plain)));
  if (!payload) throw new DecryptError('This message is not in a format this app can show.');
  return payload;
}

export type PublicChatDevice = { id: string; publicKey: string; signingPublicKey: string };
export type ChatRecipient = PublicChatDevice & { userId: string };

type DeviceBackup = PublicChatDevice & { iv: string; sealed: ArrayBuffer };
export type StoredChatDevice = DeviceBackup & ({ localKey: CryptoKey; pinSalt?: never } | { localKey?: never; pinSalt: string });
export type OpenChatDevice = PublicChatDevice & { privateKey: CryptoKey; signingKey: CryptoKey };

const CHAT_PIN = /^\d{6,12}$/;
export const DEVICE_MESSAGE_PREFIX = 'v3';
const signingParams = { name: 'ECDSA', hash: 'SHA-256' };

function deviceBackupAad(userId: string, device: PublicChatDevice): Bytes {
  return text(JSON.stringify(['adhyayaan/local-device/v1', userId, device.id, device.publicKey, device.signingPublicKey]));
}

async function sealLocalDevice(userId: string, device: PublicChatDevice, raw: BufferSource, pin?: string): Promise<StoredChatDevice> {
  if (pin !== undefined && !CHAT_PIN.test(pin)) throw new Error('Use a PIN of 6 to 12 digits.');
  const iv = random(12);
  const seal = async (key: CryptoKey) => await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: deviceBackupAad(userId, device) }, key, raw);
  const backup = { id: device.id, publicKey: device.publicKey, signingPublicKey: device.signingPublicKey, iv: toB64(iv) };
  if (pin !== undefined) {
    const salt = random(16);
    return { ...backup, pinSalt: toB64(salt), sealed: await seal(await pinKey(pin, salt, PIN_ITERATIONS)) };
  }
  const localKey = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { ...backup, localKey, sealed: await seal(localKey) };
}

async function openLocalDevice(userId: string, device: StoredChatDevice, pin?: string): Promise<ArrayBuffer> {
  if (device.pinSalt && (!pin || !CHAT_PIN.test(pin))) throw new WrongPinError();
  const key = device.localKey ?? await pinKey(pin!, fromB64(device.pinSalt!), PIN_ITERATIONS);
  try {
    return await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(device.iv), additionalData: deviceBackupAad(userId, device) }, key, device.sealed);
  } catch {
    if (device.pinSalt) throw new WrongPinError();
    throw new Error('This browser could not open its chat key.');
  }
}

export async function createChatDevice(userId: string): Promise<StoredChatDevice> {
  const [encryption, signing] = await Promise.all([
    subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as Promise<CryptoKeyPair>,
    subtle().generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as Promise<CryptoKeyPair>,
  ]);
  const [publicKey, signingPublicKey, privateBytes, signingBytes] = await Promise.all([
    subtle().exportKey('spki', encryption.publicKey),
    subtle().exportKey('spki', signing.publicKey),
    subtle().exportKey('pkcs8', encryption.privateKey),
    subtle().exportKey('pkcs8', signing.privateKey),
  ]);
  const raw = text(JSON.stringify([toB64(privateBytes), toB64(signingBytes)]));
  try {
    return await sealLocalDevice(userId, { id: globalThis.crypto.randomUUID(), publicKey: toB64(publicKey), signingPublicKey: toB64(signingPublicKey) }, raw);
  } finally {
    raw.fill(0);
    new Uint8Array(privateBytes).fill(0);
    new Uint8Array(signingBytes).fill(0);
  }
}

export async function openChatDevice(userId: string, device: StoredChatDevice, pin?: string): Promise<OpenChatDevice> {
  const raw = await openLocalDevice(userId, device, pin);
  try {
    const [encodedPrivateKey, encodedSigningKey] = JSON.parse(dec.decode(raw)) as [string, string];
    const privateBytes = fromB64(encodedPrivateKey);
    const signingBytes = fromB64(encodedSigningKey);
    try {
      const [privateKey, signingKey] = await Promise.all([
        importPrivateKey(privateBytes),
        subtle().importKey('pkcs8', signingBytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']),
      ]);
      return { id: device.id, publicKey: device.publicKey, signingPublicKey: device.signingPublicKey, privateKey, signingKey };
    } finally {
      privateBytes.fill(0);
      signingBytes.fill(0);
    }
  } finally { new Uint8Array(raw).fill(0); }
}

export async function changeDevicePin(userId: string, device: StoredChatDevice, currentPin?: string, nextPin?: string) {
  const raw = await openLocalDevice(userId, device, currentPin);
  try { return await sealLocalDevice(userId, device, raw, nextPin); }
  finally { new Uint8Array(raw).fill(0); }
}

export async function chatRosterFingerprint(devices: ChatRecipient[]) {
  const parts = devices.map(({ id, userId, publicKey, signingPublicKey }) => [id, userId, publicKey, signingPublicKey])
    .sort(([left], [right]) => left!.localeCompare(right!));
  const hash = new Uint8Array(await subtle().digest('SHA-256', text(JSON.stringify(['adhyayaan/devices/v3', parts]))));
  const hex = Array.from(hash.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{8}/g)!.join('-').toUpperCase();
}

type DeviceMessageHeader = {
  deviceId: string;
  signingPublicKey: string;
  ephemeralPublicKey: string;
  recipients: [deviceId: string, iv: string, encryptedMessageKey: string][];
};

function deviceMessageAad(context: MessageContext, rosterId: string, recipientId: string) {
  return text(JSON.stringify(['adhyayaan/device-wrap/v3', context.enrollmentId, context.messageId, context.senderId, context.kind, rosterId, recipientId]));
}

function deviceMessageSignature(context: MessageContext, unsigned: string) {
  return text(JSON.stringify(['adhyayaan/device-message/v3', context.enrollmentId, context.messageId, context.senderId, context.kind, unsigned]));
}

export async function encryptDeviceMessage(sender: OpenChatDevice, devices: ChatRecipient[], rosterId: string,
  context: MessageContext, payload: SecurePayload,
): Promise<string> {
  if (!devices.some((device) => device.id === sender.id && device.userId === context.senderId && device.signingPublicKey === sender.signingPublicKey)
    || !devices.some((device) => device.userId !== context.senderId)) throw new Error('The conversation devices changed. Try sending again.');
  const ephemeral = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const rawKey = random(32);
  try {
    const contentKey = await subtle().importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
    const iv = random(12);
    const [encrypted, recipients, ephemeralPublicKey] = await Promise.all([
      subtle().encrypt({ name: 'AES-GCM', iv, additionalData: messageAad(context) }, contentKey, text(JSON.stringify(payload))),
      Promise.all(devices.map(async ({ id, publicKey }): Promise<DeviceMessageHeader['recipients'][number]> => {
        const additionalData = deviceMessageAad(context, rosterId, id);
        const key = await wrappingKey(ephemeral.privateKey, await importPublicKey(publicKey), additionalData);
        const wrapIv = random(12);
        const wrap = await subtle().encrypt({ name: 'AES-GCM', iv: wrapIv, additionalData }, key, rawKey);
        return [id, toB64(wrapIv), toB64(wrap)];
      })),
      subtle().exportKey('spki', ephemeral.publicKey),
    ]);
    const header: DeviceMessageHeader = { deviceId: sender.id, signingPublicKey: sender.signingPublicKey,
      ephemeralPublicKey: toB64(ephemeralPublicKey), recipients };
    const unsigned = `${DEVICE_MESSAGE_PREFIX}.${rosterId}.${toB64(text(JSON.stringify(header)))}.${toB64(iv)}.${toB64(encrypted)}`;
    const signature = await subtle().sign(signingParams, sender.signingKey, deviceMessageSignature(context, unsigned));
    return `${unsigned}.${toB64(signature)}`;
  } finally { rawKey.fill(0); }
}

export async function decryptDeviceMessage(device: OpenChatDevice, context: MessageContext, ciphertext: string,
  devices: ChatRecipient[],
): Promise<SecurePayload> {
  const parts = ciphertext.split('.');
  const [version, rosterId, encodedHeader, iv, encrypted, signature] = parts;
  if (parts.length !== 6 || version !== DEVICE_MESSAGE_PREFIX || !rosterId || !encodedHeader || !iv || !encrypted || !signature) {
    throw new DecryptError();
  }
  const header = JSON.parse(dec.decode(fromB64(encodedHeader))) as DeviceMessageHeader;
  const published = devices.find((entry) => entry.id === header.deviceId);
  if (published && (published.userId !== context.senderId || published.signingPublicKey !== header.signingPublicKey)) throw new DecryptError();
  const signingKey = await subtle().importKey('spki', fromB64(header.signingPublicKey),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const signed = await subtle().verify(signingParams, signingKey, fromB64(signature),
    deviceMessageSignature(context, parts.slice(0, -1).join('.')));
  const wrap = header.recipients.find(([id]) => id === device.id);
  if (!signed || !wrap) throw new DecryptError();
  const additionalData = deviceMessageAad(context, rosterId, device.id);
  const wrapping = await wrappingKey(device.privateKey, await importPublicKey(header.ephemeralPublicKey), additionalData);
  const raw = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(wrap[1]), additionalData }, wrapping, fromB64(wrap[2])));
  try {
    const key = await subtle().importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const bytes = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(iv), additionalData: messageAad(context) }, key, fromB64(encrypted));
    const payload = normalizePayload(JSON.parse(dec.decode(bytes)));
    if (!payload) throw new DecryptError('This message is not in a format this app can show.');
    return payload;
  } finally { raw.fill(0); }
}

const str = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : '';

/** The other participant wrote this payload, so it is checked like any untrusted input. */
export function normalizePayload(value: unknown): SecurePayload | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v.v !== 1) return null;
  const q = v.question as Record<string, unknown> | null | undefined;
  const question = q && (q.type === 'multiple_choice' || q.type === 'open_response')
    ? { type: q.type as 'multiple_choice' | 'open_response', options: Array.isArray(q.options) ? q.options.filter((o): o is string => typeof o === 'string').slice(0, 6).map((o) => o.slice(0, 200)) : [] }
    : null;
  const attachments = Array.isArray(v.attachments) ? v.attachments.slice(0, 6).flatMap((item) => {
    const a = item as Record<string, unknown>;
    if (!a || typeof a.id !== 'string' || typeof a.name !== 'string') return [];
    return [{
      id: a.id,
      name: str(a.name, 160) || 'attachment',
      type: str(a.type, 120) || 'application/octet-stream',
      size: typeof a.size === 'number' && Number.isFinite(a.size) ? Math.max(0, Math.round(a.size)) : 0,
      ...(typeof a.key === 'string' && typeof a.iv === 'string' ? { key: a.key, iv: a.iv } : {}),
    }];
  }) : [];
  return {
    v: 1,
    body: str(v.body, 5000),
    meetingUrl: typeof v.meetingUrl === 'string' ? v.meetingUrl.slice(0, 500) : null,
    meetingStartsAt: typeof v.meetingStartsAt === 'string' && !Number.isNaN(Date.parse(v.meetingStartsAt)) ? v.meetingStartsAt : null,
    meetingAgenda: str(v.meetingAgenda, 1000),
    question,
    attachments,
  };
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

export async function encryptFile(data: ArrayBuffer): Promise<{ bytes: Bytes; key: string; iv: string }> {
  const key = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']) as CryptoKey;
  const iv = random(12);
  const bytes = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, data));
  return { bytes, key: toB64(await subtle().exportKey('raw', key)), iv: toB64(iv) };
}

export async function decryptFile(data: ArrayBuffer, key: string, iv: string): Promise<ArrayBuffer> {
  try {
    const fileKey = await subtle().importKey('raw', fromB64(key), 'AES-GCM', false, ['decrypt']);
    return await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, fileKey, data);
  } catch {
    throw new DecryptError('This file could not be decrypted.');
  }
}
