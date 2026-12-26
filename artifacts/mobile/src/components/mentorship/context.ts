import { createContext, useContext } from 'react';
import type { SecureAttachment } from '../../../../adhyayaan/src/lib/chat-crypto';
import type { SecureThread } from '../../../../adhyayaan/src/lib/secure-chat';

/** What the message pieces need from the open conversation: its encrypt function, file keys and the reader. */
export const SecureChat = createContext<{ encrypt: SecureThread['encrypt']; files: Map<string, SecureAttachment>; viewerId: string } | null>(null);
export const useSecureChat = () => useContext(SecureChat);

/** Splits text into plain runs and http(s) links (trailing punctuation stays text). React Native's URL cannot parse hosts. */
export function linkParts(text: string): { text: string; url?: string }[] {
  const parts: { text: string; url?: string }[] = [];
  let last = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"`{}]+/gi)) {
    const url = match[0].replace(/[.,!?;:'…)\]]+$/, '');
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: url, url });
    last = match.index + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
