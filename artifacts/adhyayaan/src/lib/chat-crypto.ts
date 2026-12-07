/**
 * End-to-end encryption for mentorship chat, built on the browser's Web Crypto API.
 *
 * - Each user has an ECDH P-256 key pair. The private key is encrypted with AES-GCM under a key
 *   derived from their chat PIN (PBKDF2-SHA256), so the server stores it but cannot use it.
 * - Each conversation has one random AES-256-GCM key. It is wrapped for each participant with an
 *   ephemeral ECDH key, HKDF-SHA256 and AES-GCM.
 * - Each message is a JSON payload encrypted with the conversation key. The conversation, message,
 *   sender and kind are bound in as additional data, so the server cannot move or relabel it.
 * - Each file is encrypted with its own random key, which travels inside the message.
 *
 * This file has no app imports so it can be tested in Node.
 */

const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const PIN_ITERATIONS = 600_000;
export const PIN_PATTERN = /^\d{6,12}$/;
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

export async function unlockIdentity(userId: string, record: ChatIdentityRecord, pin: string): Promise<CryptoKey> {
  let pkcs8: Bytes;
  try {
    const key = await pinKey(pin, fromB64(record.salt), record.iterations);
    pkcs8 = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(record.iv), additionalData: identityAad(userId, record.keyId) }, key, fromB64(record.encryptedPrivateKey)));
  } catch {
    throw new WrongPinError();
  }
  try { return await importPrivateKey(pkcs8); } finally { pkcs8.fill(0); }
}

/* ------------------------------------------------------------------ */
/* Conversation key, wrapped for each participant                      */
/* ------------------------------------------------------------------ */

export interface WrapContext { enrollmentId: string; recipientId: string; recipientKeyId: string; threadKeyId: string }
export interface WrappedThreadKey { ephemeralPublicKey: string; iv: string; wrappedKey: string }

const wrapInfo = (c: WrapContext) => text(`adhyayaan/thread-key/v1/${c.enrollmentId}/${c.recipientId}/${c.recipientKeyId}/${c.threadKeyId}`);

async function wrappingKey(privateKey: CryptoKey, publicKey: CryptoKey, info: Bytes): Promise<CryptoKey> {
  const shared = await subtle().deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const hkdf = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(new ArrayBuffer(32)), info }, hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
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
