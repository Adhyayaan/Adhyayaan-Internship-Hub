import { useCallback, useEffect, useState } from 'react';

/**
 * Topics a student has marked as studied, kept in this browser per account. A topic is identified by its
 * normalised text, the same rule the server uses to merge syllabi, so a topic ticked in one notice counts
 * in every notice that includes it.
 */
export function topicKey(topic: string) {
  return topic.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}

const storageKey = (userId: string) => `adhyayaan-jobhunt-studied:${userId}`;
const EVENT = 'adhyayaan-jobhunt-studied';

function read(userId: string): Set<string> {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '[]');
    return new Set(Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);
  } catch { return new Set(); }
}

export function useStudiedTopics(userId?: string) {
  const [studied, setStudied] = useState<Set<string>>(() => userId ? read(userId) : new Set());

  useEffect(() => {
    if (!userId) return;
    setStudied(read(userId));
    const sync = (event: Event) => {
      if (event instanceof StorageEvent && event.key !== storageKey(userId)) return;
      setStudied(read(userId));
    };
    window.addEventListener('storage', sync);
    window.addEventListener(EVENT, sync);
    return () => { window.removeEventListener('storage', sync); window.removeEventListener(EVENT, sync); };
  }, [userId]);

  const toggle = useCallback((topic: string) => {
    if (!userId) return;
    const next = read(userId);
    const key = topicKey(topic);
    if (next.has(key)) next.delete(key); else next.add(key);
    try { localStorage.setItem(storageKey(userId), JSON.stringify([...next])); } catch { /* Storage full or blocked: keep it for this visit. */ }
    setStudied(next);
    window.dispatchEvent(new Event(EVENT));
  }, [userId]);

  const isStudied = useCallback((topic: string) => studied.has(topicKey(topic)), [studied]);
  return { isStudied, toggle };
}
