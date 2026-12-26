import * as DocumentPicker from 'expo-document-picker';
import { apiUrl } from '../../lib/api';
import { uploadContentType } from '../../shared';

/** A file chosen on the phone: the web's File, as far as the upload needs it. */
export type Picked = { uri: string; name: string; size: number; type: string | null };

/** Opens the system file picker; an empty list when the learner cancels. */
export async function pickFiles(): Promise<Picked[]> {
  const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: '*/*' });
  if (res.canceled) return [];
  return res.assets.map((a) => ({ uri: a.uri, name: a.name, size: a.size ?? 0, type: a.mimeType ?? null }));
}

/** Sends the file's bytes to the upload URL the API handed out (a signed storage URL, or our own /api path). */
export async function putFile(file: Picked, uploadUrl: string) {
  const body = await (await fetch(file.uri)).blob();
  const res = await fetch(apiUrl(uploadUrl), { method: 'PUT', headers: { 'Content-Type': uploadContentType(file.name, file.type) }, body });
  if (!res.ok) throw new Error(`Could not upload ${file.name}. Please try again.`);
}
