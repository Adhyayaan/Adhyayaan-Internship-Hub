/**
 * Rules for end-to-end encrypted mentorship chat. The server stores only public keys, PIN-encrypted
 * private keys, wrapped conversation keys and ciphertext; it never sees a key it can use. These
 * helpers decide which wrapped keys to accept, so participants cannot be split onto different keys.
 */

export const CIPHERTEXT_VERSION = 1;
export const MAX_CIPHERTEXT_LENGTH = 65_536;
export const ENCRYPTED_CONTENT_TYPE = "application/octet-stream";
/** AES-GCM adds a 16-byte tag to each encrypted file. */
export const ENCRYPTION_OVERHEAD_BYTES = 16;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CIPHERTEXT_PATTERN = new RegExp(`^v1\\.(${UUID})\\.[A-Za-z0-9_-]{16}\\.[A-Za-z0-9_-]{22,}$`, "i");

/** "v1.<threadKeyId>.<iv>.<data>", all base64url. Returns the thread key id, or null if malformed. */
export function ciphertextThreadKeyId(ciphertext: unknown): string | null {
  if (typeof ciphertext !== "string" || ciphertext.length > MAX_CIPHERTEXT_LENGTH) return null;
  const match = CIPHERTEXT_PATTERN.exec(ciphertext);
  return match ? match[1]!.toLowerCase() : null;
}

/** Base64url text that decodes to between min and max bytes. */
export function isBase64Url(value: unknown, minBytes: number, maxBytes: number): value is string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return false;
  const bytes = Math.floor((value.length * 3) / 4);
  return bytes >= minBytes && bytes <= maxBytes;
}

export interface ChatIdentityInput {
  keyId: string;
  publicKey: string;
  encryptedPrivateKey: string;
  iv: string;
  salt: string;
  iterations: number;
}

/** An SPKI P-256 public key is 91 bytes; a PKCS#8 private key 67–138 bytes before the 16-byte tag. */
export function isValidChatIdentity(input: ChatIdentityInput): boolean {
  return isBase64Url(input.publicKey, 91, 91)
    && isBase64Url(input.encryptedPrivateKey, 80, 200)
    && isBase64Url(input.iv, 12, 12)
    && isBase64Url(input.salt, 16, 16)
    && Number.isInteger(input.iterations) && input.iterations >= 100_000 && input.iterations <= 5_000_000;
}

export interface Participant { userId: string; keyId: string | null }
export interface StoredWrap { userId: string; threadKeyId: string; recipientKeyId: string }
export interface IncomingWrap {
  userId: string;
  threadKeyId: string;
  recipientKeyId: string;
  ephemeralPublicKey: string;
  iv: string;
  wrappedKey: string;
}

/** A wrap is usable when it was made for the participant's current chat key. */
export function validWraps(participants: Participant[], wraps: StoredWrap[]): StoredWrap[] {
  const keyOf = new Map(participants.map((p) => [p.userId, p.keyId]));
  return wraps.filter((wrap) => keyOf.has(wrap.userId) && keyOf.get(wrap.userId) === wrap.recipientKeyId);
}

/** The conversation key in use: the one some participant can still unwrap. */
export function currentThreadKeyId(participants: Participant[], wraps: StoredWrap[]): string | null {
  return validWraps(participants, wraps)[0]?.threadKeyId ?? null;
}

export type WrapDecision =
  | { ok: true; accept: IncomingWrap[] }
  | { ok: false; status: 400 | 409; error: string };

/**
 * Which incoming wraps to store.
 * - Every wrap is for a participant's current key, and all use one conversation key.
 * - When a conversation key is in use, only that key can be shared, and only by someone who has it.
 * - When none is in use (new conversation, or every holder reset their PIN), the caller starts one
 *   and must include a wrap for themselves.
 * - A usable wrap is never replaced; wraps for old keys are.
 */
export function decideWraps(callerId: string, participants: Participant[], stored: StoredWrap[], incoming: IncomingWrap[]): WrapDecision {
  const keyOf = new Map(participants.map((p) => [p.userId, p.keyId]));
  if (!incoming.length) return { ok: false, status: 400, error: "Share the key with at least one participant." };
  const threadKeyIds = new Set(incoming.map((wrap) => wrap.threadKeyId.toLowerCase()));
  if (threadKeyIds.size !== 1) return { ok: false, status: 400, error: "Share one conversation key at a time." };
  const threadKeyId = [...threadKeyIds][0]!;
  const seen = new Set<string>();
  for (const wrap of incoming) {
    if (seen.has(wrap.userId)) return { ok: false, status: 400, error: "Share the key once per participant." };
    seen.add(wrap.userId);
    if (!keyOf.has(wrap.userId)) return { ok: false, status: 400, error: "The key can only be shared with this conversation's participants." };
    if (!keyOf.get(wrap.userId) || keyOf.get(wrap.userId) !== wrap.recipientKeyId) {
      return { ok: false, status: 409, error: "A participant's secure chat key has changed. Reload and try again." };
    }
    if (!isBase64Url(wrap.ephemeralPublicKey, 91, 91) || !isBase64Url(wrap.iv, 12, 12) || !isBase64Url(wrap.wrappedKey, 48, 48)) {
      return { ok: false, status: 400, error: "The shared key is not in the expected format." };
    }
  }
  const usable = validWraps(participants, stored);
  const current = usable[0]?.threadKeyId.toLowerCase() ?? null;
  if (current) {
    if (current !== threadKeyId) return { ok: false, status: 409, error: "This conversation already has a key. Reload to use it." };
    if (!usable.some((wrap) => wrap.userId === callerId)) {
      return { ok: false, status: 409, error: "Only a participant who holds the conversation key can share it." };
    }
  } else if (!incoming.some((wrap) => wrap.userId === callerId)) {
    return { ok: false, status: 400, error: "Include the key for yourself when starting secure chat." };
  }
  const alreadyUsable = new Set(usable.map((wrap) => wrap.userId));
  return { ok: true, accept: incoming.filter((wrap) => !alreadyUsable.has(wrap.userId)) };
}

/** Generic notification text: the server cannot read messages, so it never quotes them. */
export function mentorshipNotificationCopy(kind: "text" | "meeting" | "question" | "question_response", senderRole: "student" | "guide", senderName: string) {
  if (kind === "question" && senderRole === "guide") {
    return { type: "guide_question" as const, title: "A learning question from your guide", body: "Open the conversation to read and answer it." };
  }
  if (kind === "question_response") {
    return { type: "question_reply" as const, title: `${senderName} answered your question`, body: "Open the conversation to read the answer." };
  }
  if (kind === "meeting") {
    return { type: "direct_message" as const, title: `${senderName} shared a Google Meet session`, body: "Open the conversation for the time and link." };
  }
  return { type: "direct_message" as const, title: `New message from ${senderName}`, body: "Open the conversation to read it. Messages are end-to-end encrypted." };
}

/** Thread list previews say what kind of message arrived, never what it says. */
export function encryptedPreview(kind: "text" | "meeting" | "question" | "question_response", deleted: boolean): string {
  if (deleted) return "Message deleted";
  if (kind === "meeting") return "Google Meet session";
  if (kind === "question") return "Learning question";
  if (kind === "question_response") return "Question response";
  return "Encrypted message";
}
