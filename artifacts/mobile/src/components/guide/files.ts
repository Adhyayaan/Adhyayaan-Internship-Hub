import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { apiUrl, authHeaders } from '../../lib/api';

/** Downloads a signed-in file (a learner's portfolio or project file) and opens the share sheet, as chat documents do. */
export async function openDownload(downloadUrl: string, id: string, fileName: string) {
  const file = new File(Paths.cache, `${id}-${fileName.replace(/[^\w.-]+/g, '_')}`);
  if (file.exists) file.delete();
  const saved = await File.downloadFileAsync(apiUrl(downloadUrl), file, { headers: authHeaders() });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(saved.uri, { dialogTitle: fileName });
}

export const mb = (size: number) => `${(size / 1048576).toFixed(size < 1048576 ? 2 : 1)} MB`;

/** Only http(s) project links are opened. */
export function safeLink(value: string | null | undefined) {
  try { const url = new URL(value ?? ''); return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : ''; } catch { return ''; }
}
