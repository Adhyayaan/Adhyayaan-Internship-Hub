import type { AiInputTool, PracticeAttempt } from '@workspace/api-client-react';
import { replyIn, type AiLang } from '../../lib/ai-languages.ts';
import { DIFF } from '../practice/stats.ts';

// What the coach sends, shared by the website and the mobile app so both ask the same thing.

export type CoachMove = { id: string; label: string; level?: string; request: string; tool?: AiInputTool };

const MAX = 11800;

export function clip(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n)}\n[...trimmed for length]` : s;
}

/** The whole message for one coach question: rules, the page's context, the last answer and the request. */
export function coachMessage({ lang, contextLabel, context, lastAnswer, request }: { lang: AiLang; contextLabel: string; context: string; lastAnswer?: string; request: string }) {
  const parts = [
    'You are a formative learning coach inside Adhyayaan, a practical internship companion for final-year students in West Bengal.',
    'Use cognitive and adaptive principles: check understanding, connect to application, invite reasoning. Ask the student to think before revealing everything. Be concise and concrete.',
    'Do not award grades, do not claim progress was marked, do not write log entries or reflections on the student\'s behalf, and do not claim to have opened any link.',
    `Respond in ${replyIn(lang)}.`,
    '',
    `--- Context (${contextLabel}) ---`,
    clip(context.trim() || '(no additional context)', 7000),
  ];
  if (lastAnswer) parts.push('', '--- Your previous answer in this conversation ---', clip(lastAnswer, 2500));
  parts.push('', '--- Student request ---', request);
  return clip(parts.join('\n'), MAX);
}

export const followUp = (question: string) => `Follow-up question: ${clip(question, 2000)}`;

export const MODULE_MOVES: CoachMove[] = [
  { id: 'understand', level: 'Understand', label: 'Explain the core idea', request: 'Explain the core idea of this module in plain language with one everyday analogy, then ask me one short check-question to confirm I understood. Do not give the answer to your check-question yet.' },
  { id: 'apply', level: 'Apply', label: 'How would I use this?', request: 'Show how I would apply this module in a small practical task for this internship. Give a step outline and let me attempt the key step myself before you reveal it.' },
  { id: 'analyse', level: 'Analyse', label: 'Probe my reasoning', request: 'Give me one realistic scenario where this module\'s idea can go wrong. Ask me to reason about the cause and trade-offs, with a hint ladder (hint 1, hint 2) rather than the full answer.' },
];

export function moduleContext(course: { title: string; category: string; deliverable: string }, m: { title: string; type: string; content: string }, hours: number, extra = '') {
  return [
    `Internship: ${course.title} (${course.category})`,
    `Pathway: ${hours}-hour`,
    `Module: ${m.title} [${m.type}]`,
    `Module draft notes: ${m.content || '(no draft notes yet)'}`,
    `Final deliverable of the internship: ${course.deliverable}`,
    extra,
  ].filter(Boolean).join('\n');
}

export const PRACTICE_MOVES: CoachMove[] = [
  { id: 'misconceptions', level: 'Understand', label: 'Explain my misconceptions', request: 'Looking only at the questions I got wrong, explain the likely misconception behind each chosen answer and the reasoning that leads to the key. If I got everything right, explain what distinguishes the strongest distractor.' },
  { id: 'transfer', level: 'Apply', label: 'Give me a transfer problem', request: 'Write one new practice question on my weakest concept from this set, set in a different practical context. Do not reveal the answer; wait for my attempt.' },
  { id: 'why', level: 'Analyse', label: 'Why did the set adapt this way?', request: 'Explain, from my result and the adaptation reason, what my next set will likely emphasise and how I should prepare in 20 minutes.' },
];

const OPTION_NO = (i: number) => String(i + 1);

export function practiceContext(a: PracticeAttempt, title: string) {
  const fb = Object.fromEntries(a.feedback.map((f) => [f.questionId, f]));
  return [
    `Practice set result for: ${title}. Score ${a.score ?? 0}/${a.questions.length}. Difficulty ${DIFF[a.difficulty] ?? a.difficulty}; next ${DIFF[a.nextDifficulty] ?? a.nextDifficulty}.`,
    `Adaptation: ${a.adaptationReason}`,
    ...a.questions.map((q, i) => {
      const f = fb[q.id];
      return [
        `Q${i + 1} [${q.cognitiveLevel}; concept: ${q.concept}] ${q.question}`,
        `Options: ${q.options.map((o, oi) => `${OPTION_NO(oi)}) ${o}`).join(' | ')}`,
        f ? `My answer: ${OPTION_NO(f.selectedIndex)}. Key: ${OPTION_NO(f.correctIndex)}. ${f.correct ? 'Correct' : 'Incorrect'}. Shown explanation: ${f.explanation}` : 'No feedback recorded.',
      ].join('\n');
    }),
  ].join('\n\n');
}

export const PROJECT_MOVES: CoachMove[] = [
  { id: 'reflection', level: 'Reflect', label: 'Feedback on my reflection', request: 'Give formative feedback on my current reflection draft against the deliverable: what is specific and strong, what is vague, and two questions that would push it toward analysis. Do not rewrite it for me.' },
  { id: 'deliverable', level: 'Apply', label: 'Does my description fit the deliverable?', request: 'Compare what my reflection says I built with the stated deliverable. List gaps I should check or explain. You cannot see my repository; base this only on my written text.' },
  { id: 'viva', level: 'Analyse', label: 'One viva question', tool: 'viva', request: 'Based only on my reflection text, ask me one probing viva question a mentor might ask about this project. Wait for my answer.' },
];

export function projectContext(p: { courseTitle: string; deliverable: string; status: string; modulesDone: number; modules: number; loggedHours: number; hours: number; url: string; fileNames: string[]; reflection: string }) {
  return [
    `Internship: ${p.courseTitle}`,
    `Deliverable: ${p.deliverable}`,
    `Status: ${p.status}. Modules ${p.modulesDone}/${p.modules}. Hours ${p.loggedHours}/${p.hours}.`,
    `Project link entered (as text only; the coach has NOT opened it and must not claim to have seen its contents): ${p.url.trim() || '(none yet)'}`,
    `Attached project files (file contents are NOT visible to this coach): ${p.fileNames.join(', ') || '(none)'}`,
    `Current reflection draft (may be unsaved):\n${p.reflection.trim() || '(empty)'}`,
  ].join('\n');
}

export const LOGBOOK_MOVES: CoachMove[] = [
  { id: 'deepen', level: 'Reflect', label: 'Help me reflect deeper', request: 'Based on my current activity and learning notes, ask me 2 or 3 reflective questions that move from what I did to why it worked and what I would change. Do not write the log entry for me.' },
  { id: 'link', level: 'Apply', label: 'Connect to my modules', request: 'Which concepts from this internship does my activity connect to? Name them and ask me to explain one connection in my own words.' },
  { id: 'clarity', level: 'Analyse', label: 'Is my learning note specific?', request: 'Tell me whether my learning note is specific and evidence-based or vague. Point to the vague phrases and ask what evidence I could add. Do not invent activities or hours.' },
];

export function logContext(p: { courseTitle?: string; hours?: number; loggedHours?: number; date: string; entryHours: string | number; activity: string; learning: string }) {
  return [
    `Pathway: ${p.courseTitle ?? 'unknown'} (${p.hours ?? '?'}-hour, ${p.loggedHours ?? 0} hrs logged so far)`,
    `Draft entry (not yet saved): date ${p.date}, ${p.entryHours} hours`,
    `Activity: ${p.activity.trim() || '(not written yet)'}`,
    `What I learned: ${p.learning.trim() || '(not written yet)'}`,
  ].join('\n');
}
