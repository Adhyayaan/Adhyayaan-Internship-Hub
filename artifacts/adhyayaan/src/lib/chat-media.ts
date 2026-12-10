export const CHAT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const CHAT_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

const mediaTypesByExtension: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

function normalizeContentType(type: string) {
  return type.split(';', 1)[0]!.trim().toLowerCase();
}

export function chatAttachmentType(file: { name: string; type: string }) {
  const type = normalizeContentType(file.type);
  // Some mobile file pickers omit the MIME type for photos and videos.
  if (type && type !== 'application/octet-stream') return type;
  const extension = file.name.match(/\.([a-z\d]+)$/i)?.[1]?.toLowerCase();
  return extension && Object.hasOwn(mediaTypesByExtension, extension) ? mediaTypesByExtension[extension]! : type;
}

export function chatMediaKind(contentType: string): 'image' | 'video' | null {
  const type = normalizeContentType(contentType);
  if (CHAT_IMAGE_TYPES.includes(type)) return 'image';
  if (CHAT_VIDEO_TYPES.includes(type)) return 'video';
  return null;
}

export async function uploadChatCiphertext(
  uploadUrl: string,
  bytes: Uint8Array<ArrayBuffer>,
  chunkSize: number | undefined,
  progress: (percent: number) => void,
) {
  const upload = (url: string | URL, body: Uint8Array<ArrayBuffer>) => fetch(url, {
    method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body,
  });
  const check = (response: Response) => {
    if (response.status === 413) throw new Error('The server rejected the upload size.');
    if (!response.ok) throw new Error('The attachment could not be uploaded. Please try again.');
  };
  if (!chunkSize) {
    check(await upload(uploadUrl, bytes));
    return;
  }

  const url = new URL(uploadUrl);
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const end = Math.min(offset + chunkSize, bytes.length);
    url.searchParams.set('part', String(offset / chunkSize));
    const chunk = bytes.subarray(offset, end);
    const response = await upload(url, chunk).catch(() => upload(url, chunk));
    check(response);
    progress(Math.floor(end * 100 / bytes.length));
  }
}

type ChatTextPart = { text: string; url?: URL };
const WEB_LINK = /(?<![\w@./-])(?:https?:\/\/|www\.)[^\s<>"`{}]+/gi;
const TRAILING_PUNCTUATION = /[.,!?;:'…]/;

function trimLink(candidate: string) {
  let end = candidate.length;
  let parentheses = 0;
  let brackets = 0;
  for (const char of candidate) {
    if (char === '(') parentheses += 1;
    if (char === ')') parentheses -= 1;
    if (char === '[') brackets += 1;
    if (char === ']') brackets -= 1;
  }
  while (end > 0) {
    const char = candidate[end - 1]!;
    if (char === ')' && parentheses < 0) parentheses += 1;
    else if (char === ']' && brackets < 0) brackets += 1;
    else if (!TRAILING_PUNCTUATION.test(char)) break;
    end -= 1;
  }
  return candidate.slice(0, end);
}

export function splitChatLinks(message: string): ChatTextPart[] {
  const parts: ChatTextPart[] = [];
  let end = 0;
  for (const match of message.matchAll(WEB_LINK)) {
    const text = trimLink(match[0]);
    let url: URL;
    try {
      url = new URL(/^www\./i.test(text) ? `https://${text}` : text);
    } catch {
      continue;
    }
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname || url.username || url.password) continue;
    if (match.index > end) parts.push({ text: message.slice(end, match.index) });
    parts.push({ text, url });
    end = match.index + text.length;
  }
  if (end < message.length) parts.push({ text: message.slice(end) });
  return parts;
}
