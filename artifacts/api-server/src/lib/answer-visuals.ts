/**
 * Lets AI answers include one small diagram. The app draws it
 * (artifacts/adhyayaan/src/components/app/answer-visual.tsx); keep the two in step.
 */
export const VISUAL_GUIDE = `Diagrams: students understand faster with a picture. Include ONE diagram block, placed next to the text it supports, whenever your answer:
- explains a process, method or sequence of steps (use flow), or something that repeats (cycle);
- compares or contrasts two or three things, or explains a difference (compare);
- breaks a topic, system or plan into parts or categories (tree);
- discusses numbers the student gave you, or well-known figures (bars).
Do NOT add one to greetings, one-line facts or definitions, short follow-up questions, or replies to a single answer in a quiz or viva. In a quiz or viva, never use a diagram that gives away an answer.
Write it exactly like this, with valid JSON and nothing else inside the fence:
\`\`\`visual
{"type":"flow","title":"How a survey project runs","steps":[{"label":"Plan questions","detail":"Decide what you need to learn"},{"label":"Collect answers","detail":"Visit households with consent"},{"label":"Clean data","detail":"Fix typos and remove duplicates"}]}
\`\`\`
Types:
- flow: steps in order, 2 to 6 steps. {"type":"flow","title":string,"steps":[{"label":string,"detail":string}]}
- cycle: steps that repeat, 3 to 6. Same shape with "type":"cycle".
- compare: 2 or 3 options side by side, up to 5 short points each. {"type":"compare","title":string,"columns":[{"title":string,"points":[string]}]}
- tree: a whole and its 2 to 6 parts, each with up to 4 short items. {"type":"tree","title":string,"root":string,"branches":[{"label":string,"items":[string]}]}
- bars: compare 2 to 8 non-negative numbers. {"type":"bars","title":string,"unit":string,"items":[{"label":string,"value":number}],"note":string}. Only use numbers the student gave you or well-established facts; never invent data. In note, say where the numbers come from: "From your survey" (or similar) when the student gave them, or the source of a known figure. Write "Example numbers, for illustration" only when you chose illustrative numbers yourself.
Keep labels under 40 characters and details under 100. Write all text in the answer language. The diagram supports your explanation; it never replaces it, so the text must still make sense without it.`;
