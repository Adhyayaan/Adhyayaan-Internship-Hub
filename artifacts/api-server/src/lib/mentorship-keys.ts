import { createHash, createHmac } from "node:crypto";

/** Database version for messages written with a verified conversation key. */
export const CIPHERTEXT_VERSION = 2;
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
  if (typeof value !== "string" || value.length % 4 === 1 || !/^[A-Za-z0-9_-]+$/.test(value)) return false;
  const bytes = Math.floor((value.length * 3) / 4);
  return bytes >= minBytes && bytes <= maxBytes;
}

/**
 * An account key can carry the sealed key it replaced, so that earlier history stays recoverable.
 * That makes room for two private keys and the earlier key's own metadata.
 */
export const MAX_ACCOUNT_KEY_BYTES = 3_000;

export function isValidRecoveryBackup(input: { publicKey: string; encryptedPrivateKey: string; iv: string; salt: string }): boolean {
  return isBase64Url(input.publicKey, 91, 91)
    && isBase64Url(input.encryptedPrivateKey, 80, MAX_ACCOUNT_KEY_BYTES)
    && isBase64Url(input.iv, 12, 12)
    && isBase64Url(input.salt, 16, 16);
}

const MIN_CHAT_KEY_SECRET_LENGTH = 32;

/**
 * Each account's chat secret: HMAC-SHA256 of the user ID under CHAT_KEY_SECRET, as 43 base64url characters.
 * The browser uses it to open the account's private chat key, which is stored encrypted on the server,
 * so chat opens the same way in every browser the person signs in to. Returns null when the secret
 * is not configured. Changing CHAT_KEY_SECRET makes existing chat keys unopenable.
 */
export function accountChatSecret(userId: string, secret = process.env.CHAT_KEY_SECRET): string | null {
  const key = secret?.trim();
  if (!key || key.length < MIN_CHAT_KEY_SECRET_LENGTH) return null;
  return createHmac("sha256", key).update(`adhyayaan/chat-account/v1/${userId}`).digest("base64url");
}

/** The key ID changes whenever the guide assignment or either verified identity changes. */
export function verifiedThreadKeyId(enrollmentId: string, epoch: string, studentKeyId: string | null, guideKeyId: string | null): string | null {
  if (!studentKeyId || !guideKeyId) return null;
  const hash = createHash("sha256").update(JSON.stringify([enrollmentId, epoch, studentKeyId, guideKeyId])).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x80; // RFC 9562 version 8 for application-specific UUIDs.
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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
