import type { CourseStudyBookModule, StudyBookBlock } from '@workspace/api-client-react';

// The guide study-book editor's rules, shared by the website (pages/guide-curriculum.tsx) and the mobile app.

export const BLOCK_OPTIONS: { value: StudyBookBlock['type']; label: string }[] = [
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'worked_example', label: 'Worked example' },
  { value: 'activity', label: 'Activity' },
  { value: 'visual', label: 'Visual' },
  { value: 'animation', label: 'Animation' },
  { value: 'video', label: 'Video script' },
  { value: 'reflection', label: 'Reflection' },
  { value: 'callout', label: 'Callout' },
];

export function freshBlock(type: StudyBookBlock['type']): StudyBookBlock {
  switch (type) {
    case 'html': return { type, html: '<section class="fieldbook-section"><h2>New section</h2><p>Add your lesson text here.</p></section>' };
    case 'paragraph': return { type, heading: 'New section', body: 'Write a clear explanation in plain language.' };
    case 'callout': return { type, tone: 'note', heading: 'Keep in mind', body: 'Add a short note for the learner.' };
    case 'list': return { type, heading: 'Key points', items: ['Add a point'] };
    case 'steps': return { type, heading: 'Steps', steps: [{ title: 'Step 1', body: 'Describe this step.' }] };
    case 'table': return { type, heading: 'Comparison', columns: ['Item', 'Details'], rows: [['Example', 'Add details']] };
    case 'worked_example': return { type, heading: 'Worked example', context: 'Describe a fictional situation.', steps: [{ title: 'Step 1', body: 'Explain the action.' }], takeaway: 'State the key lesson.' };
    case 'activity': return { type, heading: 'Try it', prompt: 'Describe a practical task for the learner.', deliverable: 'A short practice artefact', minutes: 20 };
    case 'visual': return { type, visualKind: 'process', heading: 'Process map', description: 'Describe what this diagram teaches.', altText: 'A process map', labels: ['Start', 'Next step'] };
    case 'animation': return { type, heading: 'Process walkthrough', reducedMotionSummary: 'A short summary of the steps.', steps: [{ title: 'Step 1', description: 'Describe the first step.' }] };
    case 'video': return { type, heading: 'Teacher script', transcript: 'Write the lesson script or transcript.', durationMinutes: 2 };
    case 'reflection': return { type, heading: 'Pause and reflect', prompt: 'Ask a question that helps the learner examine their approach.' };
    case 'code': return { type, language: 'text', code: 'Add a short example.', explanation: 'Explain what the example shows.' };
    case 'quiz': return { type, heading: 'Check yourself', questions: [{ prompt: 'Write a question.', options: ['Correct answer', 'Another option'], answer: 0, explanation: 'Explain why the answer is right.' }] };
    case 'glossary': return { type, heading: 'Key terms', terms: [{ term: 'Term', definition: 'A plain-language definition.' }] };
    case 'checklist': return { type, heading: 'Checklist', items: ['Add an item to tick off'] };
  }
}

export function sameLearningStructure(before: CourseStudyBookModule[], after: CourseStudyBookModule[]) {
  return before.length === after.length && before.every((module, moduleIndex) => {
    const updated = after[moduleIndex];
    return module.id === updated.id
      && module.extended === updated.extended
      && module.hours60 === updated.hours60
      && module.hours120 === updated.hours120
      && module.lessons.length === updated.lessons.length
      && module.lessons.every((lesson, lessonIndex) => lesson.id === updated.lessons[lessonIndex].id && lesson.minutes === updated.lessons[lessonIndex].minutes);
  });
}

export function isSafeMediaUrl(value?: string) {
  if (!value?.trim()) return true;
  const url = value.trim();
  if (/^\/api\/[A-Za-z0-9/_?=&%-]+$/.test(url)) return true;
  return /^https:\/\/[^\s]+$/i.test(url);
}

export function languageName(code: string) {
  const names: Record<string, string> = { en: 'English', hi: 'हिन्दी', bn: 'বাংলা' };
  return names[code] ?? code.toUpperCase();
}
