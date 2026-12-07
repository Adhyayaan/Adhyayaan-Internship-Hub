import {
  createJobhuntApplication, createLog, enroll, markAllNotificationsRead, removeJobhuntSavedJob, saveJobhuntJob,
  type AdhyaAgentAction, type AdhyaAgentReply, type CareerApplicationStatus,
} from '@workspace/api-client-react';

/** One turn in the conversation with Adhya, kept in the browser for this session. */
export type AgentTurn =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; reply: AdhyaAgentReply; actionState?: 'done' | 'cancelled'; actionNote?: string };

/** Elements outside Adhya herself that a step can point at. */
const DOCK = '[data-adhya-dock]';

function labelOf(element: HTMLElement) {
  const text = element.getAttribute('aria-label') || element.getAttribute('placeholder') || element.innerText || element.getAttribute('title') || '';
  return text.replace(/\s+/g, ' ').trim().slice(0, 100);
}

function visible(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
}

/**
 * The controls on the screen now, so Adhya can point at what the student actually sees.
 * Only labelled controls with a test id are sent; message text and other content are left out.
 */
export function collectTargets() {
  const seen = new Set<string>();
  const out: { id: string; label: string; kind: string }[] = [];
  const nodes = document.querySelectorAll<HTMLElement>('button[data-testid], a[data-testid], input[data-testid], select[data-testid], textarea[data-testid], [role="tab"][data-testid], [role="combobox"][data-testid], [role="switch"][data-testid], nav[data-testid], section[data-testid]');
  for (const element of nodes) {
    const id = element.dataset.testid!;
    if (seen.has(id) || element.closest(DOCK) || !visible(element) || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(id)) continue;
    // Chat pages show other people's words in buttons and links; keep only controls named by the app.
    if (/message|reaction|attachment/.test(id) && !/^(input|button-send|button-attach)/.test(id)) continue;
    seen.add(id);
    const kind = element.getAttribute('role') ?? element.tagName.toLowerCase();
    out.push({ id, label: labelOf(element) || id, kind: kind.slice(0, 20) });
    if (out.length >= 100) break;
  }
  return out;
}

/** The element a step points at, if it is on the screen. */
export function findTarget(id: string) {
  const element = document.querySelector<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`);
  return element && !element.closest(DOCK) && visible(element) ? element : null;
}

/** Carries out a confirmed action through the same endpoint the page itself uses. */
export async function runAction(action: AdhyaAgentAction, edits?: { activity?: string; learning?: string; hours?: number; date?: string }) {
  switch (action.kind) {
    case 'save_job': await saveJobhuntJob(action.jobId!); return 'Saved to your notices.';
    case 'unsave_job': await removeJobhuntSavedJob(action.jobId!); return 'Removed from your saved notices.';
    case 'track_application':
      await createJobhuntApplication({ jobId: action.jobId!, status: (action.status ?? 'interested') as CareerApplicationStatus });
      return 'Added to your application tracker.';
    case 'enroll_course': await enroll({ courseId: action.courseId!, hours: action.hours === 120 ? 120 : 60 }); return 'You have joined this internship. It is in My learning.';
    case 'log_work':
      await createLog({
        enrollmentId: action.enrollmentId!,
        date: edits?.date ?? action.date!,
        hours: edits?.hours ?? action.hours!,
        activity: (edits?.activity ?? action.activity ?? '').trim(),
        learning: (edits?.learning ?? action.learning ?? '').trim(),
      });
      return 'Your log entry is saved.';
    case 'mark_notifications_read': await markAllNotificationsRead(); return 'All notifications are marked as read.';
  }
}

/** Where to go to see the result of an action. */
export function actionResultLink(action: AdhyaAgentAction): { href: string; label: string } | null {
  switch (action.kind) {
    case 'save_job': case 'unsave_job': return { href: '/jobhunt/saved', label: 'Saved notices' };
    case 'track_application': return { href: '/jobhunt/applications', label: 'Tracker' };
    case 'enroll_course': return { href: '/my-learning', label: 'My learning' };
    case 'log_work': return { href: '/logbook', label: 'Logbook' };
    default: return null;
  }
}

const storeKey = (userId: string) => `adhya-agent:${userId}`;

export function loadTurns(userId: string | undefined): AgentTurn[] {
  if (!userId) return [];
  try {
    const value = JSON.parse(sessionStorage.getItem(storeKey(userId)) ?? '[]');
    return Array.isArray(value) ? value.slice(-30) : [];
  } catch { return []; }
}

export function saveTurns(userId: string | undefined, turns: AgentTurn[]) {
  if (!userId) return;
  try { sessionStorage.setItem(storeKey(userId), JSON.stringify(turns.slice(-30))); } catch { /* Storage blocked: keep it for this page only. */ }
}

export function clearTurns(userId: string | undefined) {
  if (!userId) return;
  try { sessionStorage.removeItem(storeKey(userId)); } catch { /* nothing to clear */ }
}

/** What the model sees of earlier turns: the words, not the cards. */
export function historyFor(turns: AgentTurn[]) {
  return turns.slice(-10).map((turn) => turn.role === 'user'
    ? { role: 'user' as const, content: turn.text.slice(0, 2500) }
    : {
      role: 'assistant' as const,
      content: [
        turn.reply.reply,
        turn.reply.navigate ? `(Opened ${turn.reply.navigate.path})` : '',
        turn.reply.steps.length ? `Steps: ${turn.reply.steps.map((step, i) => `${i + 1}. ${step.text}`).join(' ')}` : '',
        turn.reply.action ? `(Proposed: ${turn.reply.action.summary} — ${turn.actionState === 'done' ? 'the student confirmed it and it was done' : turn.actionState === 'cancelled' ? 'the student cancelled it' : 'waiting for the student'})` : '',
      ].filter(Boolean).join('\n').slice(0, 2500),
    });
}

/** Suggestions for the page the student is on. */
export function suggestionsFor(path: string): string[] {
  if (path.startsWith('/jobhunt/jobs/')) return ['Save this notice', 'Am I eligible for this?', 'Show me the syllabus'];
  if (path.startsWith('/jobhunt')) return ['Find open SSC notices', 'Open my study map', 'How do I track an application?'];
  if (path.startsWith('/logbook')) return ['How do I add a log entry?', 'Log today’s work for me'];
  if (path.startsWith('/study')) return ['Quiz me on this lesson', 'How do I mark this lesson as read?'];
  if (path.startsWith('/explore') || path.startsWith('/courses')) return ['Which internships are about data?', 'How do I enrol?'];
  if (path.startsWith('/practice')) return ['How does practice work?', 'Start practice for my course'];
  return ['What can you do?', 'Open my learning', 'Find government jobs for me'];
}
