import type { AiInput, AiMessage } from '@workspace/api-client-react';

type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; message: AiMessage }
  | { type: 'error'; error: string };

/** Thrown for failed AI requests; `data.error` is what `errMsg` shows. */
export class AiStreamError extends Error {
  data: { error: string };
  constructor(message: string, readonly status = 0, readonly code = '') {
    super(message);
    this.data = { error: message };
  }
}

/** The conversation already has its maximum number of questions. */
export const isConversationFull = (e: unknown) => e instanceof AiStreamError && e.code === 'conversation_full';

/**
 * Asks the AI mentor and reports the answer as it is written.
 * `onText` receives the whole answer so far after every chunk.
 * Resolves with the saved message; rejects with AiStreamError, or an AbortError when `signal` aborts.
 */
export async function streamAi(input: AiInput, { onText, signal }: { onText: (text: string) => void; signal?: AbortSignal }): Promise<AiMessage> {
  const res = await fetch('/api/ai/messages/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    credentials: 'include',
    body: JSON.stringify(input),
    signal,
  });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null) as { error?: string; code?: string } | null;
    throw new AiStreamError(body?.error ?? 'The AI mentor could not respond right now. Please retry shortly.', res.status, body?.code ?? '');
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += value;
    const lines = buffer.split('\n');
    buffer = done ? '' : lines.pop() ?? '';
    for (const raw of lines) {
      if (!raw.trim()) continue;
      const event = JSON.parse(raw) as StreamEvent;
      if (event.type === 'delta') { text += event.text; onText(text); }
      else if (event.type === 'done') return event.message;
      else throw new AiStreamError(event.error);
    }
    if (done) break;
  }
  throw new AiStreamError('The answer was cut off. Please retry.');
}

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
