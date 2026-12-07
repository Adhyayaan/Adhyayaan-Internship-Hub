import { createHash, createPublicKey, verify } from "node:crypto";
import { isBase64Url, MAX_CIPHERTEXT_LENGTH } from "./mentorship-keys";

export const DEVICE_CHAT_VERSION = 3;
export const MAX_CHAT_DEVICES_PER_ACCOUNT = 12;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);

export type PublishedChatDevice = { id: string; userId: string; publicKey: string; signingPublicKey: string };

function publicKey(encoded: string) {
  if (!isBase64Url(encoded, 91, 91)) return null;
  try {
    const key = createPublicKey({ key: Buffer.from(encoded, "base64url"), format: "der", type: "spki" });
    return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1" ? key : null;
  } catch {
    return null;
  }
}

export function isChatDevicePublicKey(encoded: string): boolean {
  return !!publicKey(encoded);
}

export function chatDeviceRosterId(enrollmentId: string, epoch: string, devices: PublishedChatDevice[]): string {
  const members = devices.map(({ id, userId, publicKey, signingPublicKey }) => [id, userId, publicKey, signingPublicKey])
    .sort(([left], [right]) => left!.localeCompare(right!));
  const hash = createHash("sha256").update(JSON.stringify([enrollmentId, epoch, members])).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x80;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const value = hash.subarray(0, 16).toString("hex");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

export function parseDeviceMessage(ciphertext: unknown) {
  if (typeof ciphertext !== "string" || ciphertext.length > MAX_CIPHERTEXT_LENGTH) return null;
  const [version, rosterId, header, iv, body, signature, extra] = ciphertext.split(".");
  if (version !== "v3" || !isId(rosterId) || extra !== undefined || !isBase64Url(header, 40, 3800)
    || !isBase64Url(iv, 12, 12) || !isBase64Url(body, 16, MAX_CIPHERTEXT_LENGTH)
    || !isBase64Url(signature, 64, 64)) return null;
  try {
    const { deviceId, signingPublicKey, ephemeralPublicKey, recipients } = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    if (!isId(deviceId) || !isBase64Url(signingPublicKey, 91, 91) || !isBase64Url(ephemeralPublicKey, 91, 91)
      || !Array.isArray(recipients) || recipients.length < 2 || recipients.length > 2 * MAX_CHAT_DEVICES_PER_ACCOUNT) return null;
    const recipientIds: string[] = [];
    for (const wrap of recipients) {
      if (!Array.isArray(wrap) || wrap.length !== 3 || !isId(wrap[0])
        || !isBase64Url(wrap[1], 12, 12) || !isBase64Url(wrap[2], 48, 48)) return null;
      recipientIds.push(wrap[0]);
    }
    return {
      rosterId, deviceId, signingPublicKey, recipientIds,
      unsigned: `v3.${rosterId}.${header}.${iv}.${body}`, signature,
    };
  } catch {
    return null;
  }
}

export function verifyDeviceMessage(
  envelope: NonNullable<ReturnType<typeof parseDeviceMessage>>,
  context: { enrollmentId: string; messageId: string; senderId: string; kind: string },
  devices: PublishedChatDevice[],
) {
  const sender = devices.find((device) => device.id === envelope.deviceId && device.userId === context.senderId);
  if (!sender || sender.signingPublicKey !== envelope.signingPublicKey) return false;
  const recipients = new Set(envelope.recipientIds);
  if (recipients.size !== devices.length || recipients.size !== envelope.recipientIds.length
    || !devices.every((device) => recipients.has(device.id))) return false;
  const key = publicKey(sender.signingPublicKey);
  if (!key) return false;
  const { enrollmentId, messageId, senderId, kind } = context;
  const signed = JSON.stringify(["adhyayaan/device-message/v3", enrollmentId, messageId, senderId, kind, envelope.unsigned]);
  return verify("sha256", Buffer.from(signed), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(envelope.signature, "base64url"));
}
