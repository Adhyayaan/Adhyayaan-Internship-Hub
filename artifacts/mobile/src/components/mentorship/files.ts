import { File, Paths } from 'expo-file-system';
import { getDownloadMentorshipAttachmentUrl, requestMentorshipUpload } from '@workspace/api-client-react';
import { decryptFile, encryptFile, type SecureAttachment } from '../../../../adhyayaan/src/lib/chat-crypto';
import { apiUrl, authHeaders } from '../../lib/api';
import type { Picked } from '../projects/files';

// The phone's side of mentorship files (the web's loadMentorshipFile and uploadSecureFile in pages/mentorship.tsx).
// Files are decrypted on the phone into its private cache; only encrypted bytes reach the server.

const safeName = (name: string) => name.replace(/[^\w.-]+/g, '_').slice(-80) || 'file';

/** Downloads a chat file, decrypts it if needed, and returns a local file:// uri. */
export async function loadMentorshipFile(attachment: { id: string; fileName: string; encrypted?: boolean }, secure?: SecureAttachment): Promise<string> {
  if (attachment.encrypted && (!secure?.key || !secure.iv)) throw new Error('This file cannot be opened on this device.');
  const target = new File(Paths.cache, `m-${attachment.id}-${safeName(attachment.fileName)}`);
  if (target.exists) return target.uri;
  const raw = new File(Paths.cache, `m-${attachment.id}.download`);
  if (raw.exists) raw.delete();
  const downloaded = await File.downloadFileAsync(apiUrl(getDownloadMentorshipAttachmentUrl(attachment.id)), raw, { headers: authHeaders() });
  try {
    if (!attachment.encrypted) { downloaded.move(target); return target.uri; }
    const bytes = await downloaded.bytes();
    const plain = await decryptFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, secure!.key!, secure!.iv!);
    target.create({ overwrite: true });
    target.write(new Uint8Array(plain));
    return target.uri;
  } finally { if (raw.exists) raw.delete(); }
}

async function put(url: string, body: Uint8Array) {
  // A relative URL is the API's own upload route, which needs the session; a signed storage URL carries its own token.
  const relative = url.startsWith('/');
  const response = await fetch(relative ? apiUrl(url) : url, {
    method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', ...(relative ? authHeaders() : {}) }, body: body as unknown as BodyInit,
  });
  if (response.status === 413) throw new Error('The server rejected the upload size.');
  if (!response.ok) throw new Error('The attachment could not be uploaded. Please try again.');
}

/** Encrypts a picked file on the phone and uploads only the encrypted bytes. */
export async function uploadSecureFile(enrollmentId: string, file: Picked, contentType: string, progress: (percent: number) => void) {
  const bytes = await new File(file.uri).bytes();
  const sealed = await encryptFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const signed = await requestMentorshipUpload(enrollmentId, { size: sealed.bytes.byteLength });
  const chunk = signed.chunkSize;
  if (!chunk) await put(signed.uploadUrl, sealed.bytes);
  else {
    for (let offset = 0; offset < sealed.bytes.length; offset += chunk) {
      const end = Math.min(offset + chunk, sealed.bytes.length);
      const url = `${signed.uploadUrl}${signed.uploadUrl.includes('?') ? '&' : '?'}part=${offset / chunk}`;
      const part = sealed.bytes.slice(offset, end);
      await put(url, part).catch(() => put(url, part));
      progress(Math.floor((end * 100) / sealed.bytes.length));
    }
  }
  const secure: SecureAttachment = { id: signed.attachmentId, name: file.name, type: contentType, size: file.size, key: sealed.key, iv: sealed.iv };
  return { token: signed.uploadToken, file: secure };
}
