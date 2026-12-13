/**
 * Five reel designs, each with its own colours, layout and flow, for seed reels whose scene data names a style
 * (compositions/beats.json). The original key-point cards stay in build-reel-projects.ts.
 * Everything that matters is kept above y=1400 and inside x=100..880: below and to the right, the app's own
 * title overlay and buttons sit on top of the video on phones.
 */
import type { CaptionCue } from "../lib/caption-cues";

export type Lang = "en" | "hi" | "bn";
export type TemplateReel = { slug: string; language: Lang; category: "educational" | "motivational"; title: string };
export type Scene =
  | { style: "myth"; rounds: { sentence: number; myth: string; factSentence: number; fact: string }[] }
  | { style: "quiz"; askSentence: number; question: string; options: string[]; optionSentences: number[]; answer: number; revealSentence: number; takeaway: { sentence: number; text: string } }
  | { style: "chat"; chatName: string; messages: { sentence: number; side: "me" | "them"; who?: string; text: string }[]; lesson: { sentence: number; text: string } }
  | { style: "kinetic"; emphasis: string[] }
  | { style: "steps"; steps: { sentence: number; text: string }[] };

export const VOICE_AT = 0.3; // The narration starts just after the first frame, so frame 0 already shows the title.
export const END_CARD = 2.4;

const WORDS: Record<Lang, {
  tagline: string; myth: string; fact: string; myths: string; quiz: string; think: string; remember: string;
  lesson: string; online: string; keepGoing: string; steps: (n: number) => string;
}> = {
  en: { tagline: "Learn something in a minute", myth: "MYTH", fact: "FACT", myths: "2 myths, busted", quiz: "QUICK QUIZ", think: "Think…", remember: "Remember", lesson: "The lesson", online: "online", keepGoing: "KEEP GOING", steps: (n) => `${n} steps` },
  hi: { tagline: "एक मिनट में कुछ नया सीखिए", myth: "ग़लतफ़हमी", fact: "सच", myths: "दो ग़लतफ़हमियाँ", quiz: "छोटा सवाल", think: "सोचिए…", remember: "याद रखिए", lesson: "सीख", online: "ऑनलाइन", keepGoing: "आगे बढ़िए", steps: (n) => `${n} कदम` },
  bn: { tagline: "এক মিনিটে নতুন কিছু শেখো", myth: "ভুল ধারণা", fact: "আসলে", myths: "দুটো ভুল ধারণা", quiz: "ছোট্ট প্রশ্ন", think: "ভাবো…", remember: "মনে রাখো", lesson: "শিক্ষা", online: "অনলাইন", keepGoing: "এগিয়ে চলো", steps: (n) => `${bnDigits(n)}টি ধাপ` },
};
const FONT: Record<Lang, string> = {
  en: "'Lato', sans-serif",
  hi: "'Noto Sans Devanagari', 'Lato', sans-serif",
  bn: "'Noto Sans Bengali', 'Lato', sans-serif",
};

function bnDigits(n: number) { return String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]!); }
const digits = (lang: Lang, n: number) => (lang === "bn" ? bnDigits(n) : String(n));
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const t = (n: number) => Number(n.toFixed(3));
const clip = (id: string, start: number, end: number, track: number, inner: string, cls = "") =>
  `<div id="${id}" class="clip ${cls}" data-start="${t(start)}" data-duration="${t(Math.max(0.1, end - start))}" data-track-index="${track}">${inner}</div>`;
const logo = (cls = "") => `<img class="logo ${cls}" src="assets/adhyayaan-logo.png" alt="Adhyayaan" />`;

type Parts = { css: string; body: string[]; script: string[] };
type Ctx = { reel: TemplateReel; cues: CaptionCue[]; total: number; main: number; at: (sentence: number) => number; w: (typeof WORDS)[Lang] };

/** Captions as one clip per cue; each design styles .cap and .cap-text its own way. */
function captions(c: Ctx, track: number) {
  return {
    body: c.cues.map((q, i) => clip(`cap-${i}`, VOICE_AT + q.start, VOICE_AT + q.end, track, `<span id="cap-${i}-text" class="cap-text">${esc(q.text)}</span>`, "cap")),
    script: c.cues.map((q, i) => `tl.fromTo("#cap-${i}-text", { opacity: 0 }, { opacity: 1, duration: 0.12, ease: "power1.out" }, ${t(VOICE_AT + q.start)});`),
  };
}

function myth(c: Ctx, s: Extract<Scene, { style: "myth" }>): Parts {
  const body: string[] = []; const script: string[] = [];
  const first = c.at(s.rounds[0]!.sentence);
  body.push(clip("intro", 0, first, 2, `<p id="intro-text">${esc(c.w.myths)}</p>`));
  script.push(`tl.fromTo("#intro-text", { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.5, ease: "back.out(1.6)" }, 0.3);`);
  s.rounds.forEach((r, i) => {
    const start = c.at(r.sentence), factAt = c.at(r.factSentence), end = i + 1 < s.rounds.length ? c.at(s.rounds[i + 1]!.sentence) : c.main;
    body.push(clip(`count-${i}`, start, end, 1, `<span class="count">${digits(c.reel.language, i + 1)} / ${digits(c.reel.language, s.rounds.length)}</span>`, "count-slot"));
    body.push(clip(`myth-${i}`, start, end, 2, `<div id="myth-${i}-in" class="myth"><span id="stamp-${i}" class="stamp">${esc(c.w.myth)}</span><p class="myth-text"><span>${esc(r.myth)}</span><i id="strike-${i}" class="strike"></i></p></div>`, "myth-slot"));
    body.push(clip(`fact-${i}`, factAt, end, 3, `<div id="fact-${i}-in" class="fact"><span class="fact-label">✓ ${esc(c.w.fact)}</span><p class="fact-text">${esc(r.fact)}</p></div>`, "fact-slot"));
    script.push(
      `tl.fromTo("#myth-${i}-in", { opacity: 0, x: -80 }, { opacity: 1, x: 0, duration: 0.5, ease: "power3.out" }, ${t(start)});`,
      `tl.fromTo("#stamp-${i}", { scale: 2.2, opacity: 0, rotation: -18 }, { scale: 1, opacity: 1, rotation: -6, duration: 0.45, ease: "back.out(2.2)" }, ${t(start + 0.25)});`,
      `tl.fromTo("#strike-${i}", { scaleX: 0 }, { scaleX: 1, duration: 0.45, ease: "power2.inOut" }, ${t(factAt)});`,
      `tl.to("#myth-${i}-in", { opacity: 0.45, duration: 0.4 }, ${t(factAt + 0.2)});`,
      `tl.fromTo("#fact-${i}-in", { opacity: 0, y: 120 }, { opacity: 1, y: 0, duration: 0.55, ease: "power3.out" }, ${t(factAt + 0.15)});`,
      `tl.to(["#myth-${i}-in", "#fact-${i}-in"], { opacity: 0, duration: 0.25, ease: "power2.in" }, ${t(end - 0.3)});`,
    );
  });
  return {
    css: `
      #bg { background: var(--cream) repeating-linear-gradient(135deg, transparent 0 46px, hsl(232 40% 30% / .04) 46px 48px); }
      #root { color: var(--navy); }
      .logo { height: 66px; }
      #brand { position: absolute; left: 120px; top: 230px; }
      #title { position: absolute; left: 120px; top: 340px; width: 780px; }
      #title-text { font-size: 72px; font-weight: 800; line-height: 1.12; }
      #intro { position: absolute; left: 120px; top: 700px; width: 760px; }
      #intro-text { display: inline-block; padding: 26px 40px; border: 6px dashed var(--coral); border-radius: 28px; font-size: 64px; font-weight: 800; color: var(--coral); }
      .count-slot { position: absolute; left: 120px; top: 600px; }
      .count { font-size: 34px; font-weight: 800; letter-spacing: .1em; color: hsl(232 30% 45%); }
      .myth-slot { position: absolute; left: 120px; top: 670px; width: 760px; }
      .stamp { display: inline-block; padding: 8px 26px; border: 6px solid var(--coral); border-radius: 14px; color: var(--coral); font-size: 40px; font-weight: 900; }
      .myth-text { position: relative; margin-top: 26px; font-size: 56px; font-weight: 700; line-height: 1.2; }
      .strike { position: absolute; left: -10px; right: -10px; top: 50%; height: 10px; border-radius: 5px; background: var(--coral); transform-origin: left center; }
      .fact-slot { position: absolute; left: 120px; top: 990px; width: 760px; }
      .fact { padding: 34px 40px; border-radius: 32px; background: var(--teal); color: #fff; box-shadow: 0 24px 60px hsl(178 42% 20% / .35); }
      .fact-label { font-size: 36px; font-weight: 900; color: hsl(40 88% 70%); }
      .fact-text { margin-top: 12px; font-size: 52px; font-weight: 800; line-height: 1.2; }
      .cap { position: absolute; left: 120px; width: 760px; top: 1290px; text-align: center; }
      .cap-text { display: inline-block; padding: 10px 24px; border-radius: 14px; background: #fff; border: 3px solid var(--navy); font-size: 40px; font-weight: 700; line-height: 1.28; }
      #endcard { background: var(--cream); }
      #end-inner { position: absolute; left: 120px; top: 620px; width: 760px; display: flex; flex-direction: column; gap: 36px; }
      #end-inner .logo { height: 96px; align-self: flex-start; }
      .end-tag { font-size: 64px; font-weight: 800; line-height: 1.15; }
      .end-rule { width: 220px; height: 14px; border-radius: 7px; background: var(--coral); }`,
    body: [
      clip("brand", 0, c.main, 1, logo()),
      clip("title", 0, c.main, 1, `<span id="title-text">${esc(c.reel.title)}</span>`),
      ...body,
      clip("endcard", c.main, c.total, 6, `<div id="end-inner">${logo()}<p class="end-tag">${esc(c.w.tagline)}</p><i id="end-rule" class="end-rule"></i></div>`),
    ],
    script: [
      `tl.fromTo("#title-text", { y: 30 }, { y: 0, duration: 0.6, ease: "power3.out" }, 0);`,
      ...script,
      `tl.fromTo("#end-inner", { opacity: 0, x: -60 }, { opacity: 1, x: 0, duration: 0.5, ease: "power3.out" }, ${c.main});`,
      `tl.fromTo("#end-rule", { scaleX: 0 }, { scaleX: 1, transformOrigin: "left center", duration: 0.6, ease: "power3.out" }, ${t(c.main + 0.3)});`,
    ],
  };
}

function quiz(c: Ctx, s: Extract<Scene, { style: "quiz" }>): Parts {
  const reveal = c.at(s.revealSentence), take = c.at(s.takeaway.sentence);
  const optAt = s.optionSentences.map((n) => c.at(n));
  const thinkFrom = c.at(s.optionSentences.at(-1)! + 1);
  const letters = ["A", "B", "C", "D"];
  const script: string[] = [
    `tl.fromTo("#label-text", { y: -30 }, { y: 0, duration: 0.45, ease: "back.out(2)" }, 0);`,
    `tl.fromTo("#question-text", { y: 40 }, { y: 0, duration: 0.6, ease: "power3.out" }, 0);`,
    `tl.fromTo("#timer-fill", { scaleX: 0 }, { scaleX: 1, duration: ${t(Math.max(0.3, reveal - thinkFrom))}, ease: "none" }, ${t(thinkFrom)});`,
  ];
  const options = s.options.map((o, i) => {
    const right = i === s.answer;
    script.push(`tl.fromTo("#opt-${i}-in", { opacity: 0, x: 90 }, { opacity: 1, x: 0, duration: 0.45, ease: "power3.out" }, ${t(optAt[i]!)});`);
    script.push(right
      ? `tl.to("#opt-${i}-in", { backgroundColor: "hsl(40 88% 52%)", color: "hsl(232 58% 18%)", scale: 1.05, duration: 0.4, ease: "back.out(2)" }, ${t(reveal)});`
      : `tl.to("#opt-${i}-in", { opacity: 0.3, duration: 0.4 }, ${t(reveal)});`);
    if (right) script.push(`tl.fromTo("#tick-${i}", { opacity: 0, scale: 0 }, { opacity: 1, scale: 1, duration: 0.4, ease: "back.out(3)" }, ${t(reveal + 0.15)});`);
    return clip(`opt-${i}`, optAt[i]!, take, 3, `<div id="opt-${i}-in" class="opt"><span class="opt-letter">${letters[i]}</span><span class="opt-text">${esc(o)}</span>${right ? `<span id="tick-${i}" class="tick">✓</span>` : ""}</div>`, `opt-slot opt-slot-${i}`);
  });
  script.push(
    `tl.fromTo("#take-in", { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.5, ease: "back.out(1.7)" }, ${t(take)});`,
    `tl.fromTo("#end-ring", { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: 0.6, ease: "back.out(1.8)" }, ${c.main});`,
    `tl.fromTo("#end-text", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, ${t(c.main + 0.25)});`,
  );
  return {
    css: `
      #bg { background-color: hsl(178 45% 22%); background-image: linear-gradient(hsl(0 0% 100% / .06) 2px, transparent 2px), linear-gradient(90deg, hsl(0 0% 100% / .06) 2px, transparent 2px); background-size: 72px 72px; }
      #brand { position: absolute; left: 120px; top: 220px; }
      .logo-pill { display: inline-flex; align-items: center; height: 80px; padding: 0 28px; border-radius: 40px; background: #fff; }
      .logo { height: 50px; }
      #label { position: absolute; left: 120px; top: 340px; }
      #label-text { display: inline-block; padding: 12px 26px; border-radius: 12px; background: var(--turmeric); color: var(--deep); font-size: 34px; font-weight: 900; }
      #root:lang(en) #label-text { letter-spacing: .14em; }
      #question { position: absolute; left: 120px; top: 440px; width: 800px; }
      #question-text { font-size: 62px; font-weight: 800; line-height: 1.18; }
      .opt-slot { position: absolute; left: 120px; width: 760px; }
      .opt-slot-0 { top: 720px; } .opt-slot-1 { top: 870px; } .opt-slot-2 { top: 1020px; } .opt-slot-3 { top: 1170px; }
      .opt { position: relative; display: flex; align-items: center; gap: 26px; min-height: 124px; padding: 18px 26px; border-radius: 26px; background: hsl(0 0% 100% / .12); border: 3px solid hsl(0 0% 100% / .3); color: #fff; }
      .opt-letter { flex: none; display: grid; place-items: center; width: 74px; height: 74px; border-radius: 50%; background: #fff; color: hsl(178 45% 22%); font-family: 'Lato', sans-serif; font-size: 40px; font-weight: 900; }
      .opt-text { font-size: 44px; font-weight: 700; line-height: 1.18; }
      .tick { position: absolute; right: 26px; font-size: 64px; font-weight: 900; }
      #timer { position: absolute; left: 120px; top: 1180px; width: 760px; display: flex; align-items: center; gap: 24px; }
      .timer-label { font-size: 36px; font-weight: 800; color: var(--turmeric); }
      .timer-track { flex: 1; height: 14px; border-radius: 7px; background: hsl(0 0% 100% / .2); overflow: hidden; }
      #timer-fill { width: 100%; height: 100%; background: var(--turmeric); transform-origin: left center; }
      #take { position: absolute; left: 120px; top: 760px; width: 760px; }
      #take-in { padding: 44px; border-radius: 36px; background: #fff; color: var(--deep); }
      .take-label { font-size: 36px; font-weight: 900; color: var(--coral); }
      .take-text { margin-top: 16px; font-size: 58px; font-weight: 800; line-height: 1.2; }
      .cap { position: absolute; left: 120px; width: 760px; top: 1290px; text-align: center; }
      .cap-text { display: inline-block; font-size: 42px; font-weight: 700; line-height: 1.28; text-shadow: 0 3px 12px hsl(178 60% 8% / .9); }
      #endcard { background: hsl(178 45% 22%); }
      #end-inner { position: absolute; left: 120px; top: 560px; width: 760px; display: flex; flex-direction: column; align-items: center; gap: 44px; text-align: center; }
      #end-ring { display: grid; place-items: center; width: 220px; height: 220px; border-radius: 50%; border: 14px solid var(--turmeric); font-size: 110px; font-weight: 900; color: var(--turmeric); }
      #end-text { display: flex; flex-direction: column; align-items: center; gap: 28px; }
      .end-tag { font-size: 56px; font-weight: 800; line-height: 1.2; }`,
    body: [
      clip("brand", 0, c.main, 1, `<span class="logo-pill">${logo()}</span>`),
      clip("label", 0, c.main, 1, `<span id="label-text">${esc(c.w.quiz)}</span>`),
      clip("question", 0, c.main, 2, `<span id="question-text">${esc(s.question)}</span>`),
      ...options,
      clip("timer", thinkFrom, reveal, 4, `<span class="timer-label">${esc(c.w.think)}</span><span class="timer-track"><span id="timer-fill"></span></span>`),
      clip("take", take, c.main, 4, `<div id="take-in"><p class="take-label">${esc(c.w.remember)}</p><p class="take-text">${esc(s.takeaway.text)}</p></div>`),
      clip("endcard", c.main, c.total, 6, `<div id="end-inner"><span id="end-ring">?</span><div id="end-text"><span class="logo-pill">${logo()}</span><p class="end-tag">${esc(c.w.tagline)}</p></div></div>`),
    ],
    script,
  };
}

function chat(c: Ctx, s: Extract<Scene, { style: "chat" }>): Parts {
  const lessonAt = c.at(s.lesson.sentence);
  const script: string[] = [
    `tl.fromTo("#title-text", { y: 30 }, { y: 0, duration: 0.6, ease: "power3.out" }, 0);`,
    `tl.fromTo("#phone-in", { y: 140 }, { y: 0, duration: 0.7, ease: "power3.out" }, 0);`,
  ];
  const body: string[] = [];
  let lastThem = -Infinity;
  s.messages.forEach((m, i) => {
    // Two replies at the same sentence come one after the other, not on top of each other.
    const at = t(Math.max(c.at(m.sentence), m.side === "them" ? lastThem + 0.9 : 0));
    if (m.side === "them") {
      lastThem = at;
      if (i === 0 || s.messages[i - 1]!.side !== "them") {
        body.push(clip(`typing-${i}`, Math.max(0, at - 0.9), at, 3, `<div class="typing"><i id="dot-${i}-a"></i><i id="dot-${i}-b"></i><i id="dot-${i}-c"></i></div>`, "typing-slot"));
        ["a", "b", "c"].forEach((d, k) => script.push(`tl.fromTo("#dot-${i}-${d}", { y: 0 }, { y: -12, duration: 0.2, yoyo: true, repeat: 1, ease: "sine.inOut" }, ${t(Math.max(0, at - 0.85) + k * 0.12)});`));
      }
    }
    body.push(`<div id="msg-${i}" class="clip msg ${m.side}" data-start="${at}" data-duration="${t(lessonAt - at)}" data-track-index="2"><div id="msg-${i}-in" class="bubble">${m.who ? `<b class="who">${esc(m.who)}</b>` : ""}${esc(m.text)}</div></div>`);
    script.push(`tl.fromTo("#msg-${i}-in", { opacity: 0, scale: 0.6, y: 30 }, { opacity: 1, scale: 1, y: 0, duration: 0.4, ease: "back.out(1.8)" }, ${at});`);
  });
  script.push(
    `tl.to("#phone-in", { opacity: 0.25, scale: 0.96, duration: 0.4 }, ${t(lessonAt - 0.3)});`,
    ...s.messages.map((_, i) => `tl.to("#msg-${i}-in", { opacity: 0, duration: 0.25 }, ${t(lessonAt - 0.3)});`),
    `tl.fromTo("#lesson-in", { opacity: 0, y: 160, rotation: -3 }, { opacity: 1, y: 0, rotation: 0, duration: 0.6, ease: "power3.out" }, ${t(lessonAt + 0.1)});`,
    `tl.fromTo("#end-bubble", { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, transformOrigin: "left bottom", duration: 0.5, ease: "back.out(1.8)" }, ${c.main});`,
  );
  return {
    css: `
      #bg { background: linear-gradient(160deg, hsl(225 45% 96%), hsl(12 60% 93%)); }
      #root { color: var(--deep); }
      .logo { height: 60px; }
      #brand { position: absolute; left: 120px; top: 220px; }
      #title { position: absolute; left: 120px; top: 320px; width: 780px; }
      #title-text { font-size: 66px; font-weight: 800; line-height: 1.12; }
      #phone { position: absolute; left: 120px; top: 520px; width: 760px; }
      #phone-in { height: 740px; border-radius: 44px; background: #fff; box-shadow: 0 30px 80px hsl(232 40% 30% / .18); overflow: hidden; }
      .phone-head { display: flex; align-items: center; gap: 20px; padding: 24px 30px; background: var(--navy); color: #fff; }
      .avatar { display: grid; place-items: center; width: 70px; height: 70px; border-radius: 50%; background: var(--turmeric); color: var(--deep); font-size: 36px; font-weight: 900; }
      .head-name { font-size: 36px; font-weight: 800; }
      .head-sub { font-size: 30px; opacity: .75; }
      #thread { position: absolute; left: 120px; top: 672px; width: 760px; padding: 0 28px; display: flex; flex-direction: column; gap: 16px; }
      .msg { display: flex; }
      .msg.me { justify-content: flex-end; }
      .bubble { max-width: 560px; padding: 18px 24px; border-radius: 28px; font-size: 36px; font-weight: 600; line-height: 1.25; }
      .me .bubble { background: var(--navy); color: #fff; border-bottom-right-radius: 8px; transform-origin: right bottom; }
      .them .bubble { background: hsl(225 30% 92%); color: var(--deep); border-bottom-left-radius: 8px; transform-origin: left bottom; }
      .who { display: block; font-size: 30px; color: var(--coral); }
      .typing-slot { position: absolute; left: 148px; top: 1180px; }
      .typing { display: flex; gap: 10px; padding: 22px 26px; border-radius: 28px; background: hsl(225 30% 92%); }
      .typing i { width: 16px; height: 16px; border-radius: 50%; background: hsl(232 20% 55%); }
      #lesson { position: absolute; left: 120px; top: 720px; width: 760px; }
      #lesson-in { padding: 46px; border-radius: 40px; background: var(--coral); color: #fff; box-shadow: 0 30px 70px hsl(12 70% 40% / .35); }
      .lesson-label { font-size: 36px; font-weight: 900; opacity: .9; }
      .lesson-text { margin-top: 14px; font-size: 60px; font-weight: 800; line-height: 1.18; }
      .cap { position: absolute; left: 120px; width: 760px; top: 1300px; text-align: center; }
      .cap-text { display: inline-block; padding: 10px 24px; border-radius: 40px; background: var(--deep); color: #fff; font-size: 38px; font-weight: 700; line-height: 1.3; }
      #endcard { background: linear-gradient(160deg, hsl(225 45% 96%), hsl(12 60% 93%)); }
      #end-inner { position: absolute; left: 120px; top: 620px; width: 760px; display: flex; flex-direction: column; gap: 40px; }
      #end-bubble { align-self: flex-start; padding: 40px 48px; border-radius: 48px 48px 48px 10px; background: var(--navy); color: #fff; font-size: 58px; font-weight: 800; line-height: 1.18; }
      #end-inner .logo { height: 80px; align-self: flex-start; }`,
    body: [
      clip("brand", 0, c.main, 1, logo()),
      clip("title", 0, c.main, 1, `<span id="title-text">${esc(c.reel.title)}</span>`),
      clip("phone", 0, c.main, 1, `<div id="phone-in"><div class="phone-head"><span class="avatar">${esc([...s.chatName][0] ?? "")}</span><div><p class="head-name">${esc(s.chatName)}</p><p class="head-sub">${esc(c.w.online)}</p></div></div></div>`),
      `<div id="thread">${body.filter((b) => b.includes("msg ")).join("")}</div>`,
      ...body.filter((b) => !b.includes("msg ")),
      clip("lesson", lessonAt, c.main, 4, `<div id="lesson-in"><p class="lesson-label">${esc(c.w.lesson)}</p><p class="lesson-text">${esc(s.lesson.text)}</p></div>`),
      clip("endcard", c.main, c.total, 6, `<div id="end-inner"><p id="end-bubble">${esc(c.w.tagline)}</p>${logo()}</div>`),
    ],
    script,
  };
}

function kinetic(c: Ctx, s: Extract<Scene, { style: "kinetic" }>): Parts {
  const strong = (word: string) => s.emphasis.some((e) => word.replace(/[.,?!।:]/g, "") === e || word.startsWith(e));
  const script: string[] = [
    `tl.fromTo("#label-text", { x: -40 }, { x: 0, duration: 0.5, ease: "power3.out" }, 0);`,
    `tl.to("#slab", { rotation: 4, x: 120, duration: ${t(c.main)}, ease: "sine.inOut" }, 0);`,
    `tl.to("#ring", { rotation: 180, duration: ${t(c.total)}, ease: "none" }, 0);`,
  ];
  const lastSentence = c.cues.at(-1)!.sentence;
  const segs = Array.from({ length: lastSentence + 1 }, (_, i) => `<i id="seg-${i}" class="seg"></i>`).join("");
  const lines = c.cues.map((q, i) => {
    const words = q.text.split(/\s+/);
    const start = VOICE_AT + q.start;
    script.push(`tl.fromTo("#line-${i} .w", { opacity: 0, y: 70, rotation: 4 }, { opacity: 1, y: 0, rotation: 0, duration: 0.35, stagger: ${t(Math.min(0.08, (q.end - q.start) / Math.max(4, words.length * 3)))}, ease: "power3.out" }, ${t(start)});`);
    if (i === 0 || c.cues[i - 1]!.sentence !== q.sentence) script.push(`tl.to("#seg-${q.sentence}", { backgroundColor: "hsl(232 58% 18%)", duration: 0.3 }, ${t(start)});`);
    return clip(`line-${i}`, start, VOICE_AT + q.end, 2, words.map((w) => `<span class="w${strong(w) ? " hot" : ""}">${esc(w)}</span>`).join(" "), "line");
  });
  script.push(`tl.fromTo("#end-inner", { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: 0.55, ease: "power3.out" }, ${c.main});`);
  return {
    css: `
      #bg { background: var(--turmeric); overflow: hidden; }
      #slab { position: absolute; left: -200px; top: 1300px; width: 1500px; height: 260px; background: var(--deep); transform: rotate(-8deg); }
      #ring { position: absolute; right: -180px; top: -180px; width: 620px; height: 620px; border-radius: 50%; border: 40px dashed hsl(12 78% 54% / .55); }
      #root { color: var(--deep); }
      .logo-pill { display: inline-flex; align-items: center; height: 80px; padding: 0 28px; border-radius: 40px; background: #fff; }
      .logo { height: 50px; }
      #brand { position: absolute; left: 120px; top: 220px; }
      #label { position: absolute; left: 120px; top: 340px; }
      #label-text { font-size: 38px; font-weight: 900; }
      #root:lang(en) #label-text { letter-spacing: .14em; }
      .line { position: absolute; left: 120px; top: 560px; width: 780px; font-size: 96px; font-weight: 900; line-height: 1.12; }
      .w { display: inline-block; }
      .hot { padding: 0 14px; border-radius: 14px; background: var(--deep); color: var(--turmeric); }
      #segs { position: absolute; left: 120px; top: 1060px; width: 760px; display: flex; gap: 12px; }
      .seg { flex: 1; height: 14px; border-radius: 7px; background: hsl(232 58% 18% / .2); }
      #endcard { background: var(--deep); color: var(--turmeric); }
      #end-inner { position: absolute; left: 120px; top: 600px; width: 760px; display: flex; flex-direction: column; gap: 40px; }
      .end-tag { font-size: 88px; font-weight: 900; line-height: 1.08; }`,
    body: [
      `<div id="deco" data-layout-ignore><div id="slab"></div><div id="ring"></div></div>`,
      clip("brand", 0, c.main, 1, `<span class="logo-pill">${logo()}</span>`),
      clip("label", 0, c.main, 1, `<span id="label-text">${esc(c.reel.category === "motivational" ? c.w.keepGoing : c.reel.title)}</span>`),
      ...lines,
      clip("segs", 0, c.main, 3, segs),
      clip("endcard", c.main, c.total, 6, `<div id="end-inner"><span class="logo-pill">${logo()}</span><p class="end-tag">${esc(c.w.tagline)}</p></div>`),
    ],
    script,
  };
}

function steps(c: Ctx, s: Extract<Scene, { style: "steps" }>): Parts {
  const at = s.steps.map((x) => c.at(x.sentence));
  const top = (i: number) => 640 + i * 150;
  const script: string[] = [
    `tl.fromTo("#title-text", { y: 30 }, { y: 0, duration: 0.6, ease: "power3.out" }, 0);`,
    `tl.fromTo("#chip-text", { scale: 0.7 }, { scale: 1, duration: 0.45, ease: "back.out(2)" }, 0);`,
    `tl.set("#rail-fill", { scaleY: 0 }, 0);`,
    `tl.to("#glow", { x: -160, y: 260, duration: ${t(c.total)}, ease: "sine.inOut" }, 0);`,
    ...s.steps.map((_, i) => `tl.fromTo("#node-${i}", { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.35, ease: "back.out(2)" }, ${t(0.5 + i * 0.12)});`),
  ];
  const nodes = s.steps.map((_, i) => `<span id="node-${i}" class="node" style="top:${top(i)}px"><b id="num-${i}">${digits(c.reel.language, i + 1)}</b><b id="chk-${i}" class="chk">✓</b></span>`).join("");
  const texts = s.steps.map((x, i) => {
    const next = at[i + 1] ?? c.main;
    script.push(
      `tl.to("#node-${i}", { backgroundColor: "hsl(12 78% 54%)", borderColor: "hsl(12 78% 54%)", scale: 1.15, duration: 0.35, ease: "back.out(2)" }, ${t(at[i]!)});`,
      `tl.fromTo("#step-${i}-in", { opacity: 0, x: 60 }, { opacity: 1, x: 0, duration: 0.45, ease: "power3.out" }, ${t(at[i]! + 0.05)});`,
      `tl.to("#node-${i}", { scale: 1, duration: 0.3 }, ${t(next - 0.2)});`,
      `tl.to("#num-${i}", { opacity: 0, duration: 0.2 }, ${t(next - 0.2)});`,
      `tl.fromTo("#chk-${i}", { opacity: 0, scale: 0 }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(3)" }, ${t(next - 0.15)});`,
      `tl.to("#step-${i}-in", { opacity: 0.55, duration: 0.3 }, ${t(next - 0.1)});`,
    );
    if (i > 0) script.push(`tl.to("#rail-fill", { scaleY: ${t(i / (s.steps.length - 1))}, duration: 0.4, ease: "power2.inOut" }, ${t(at[i]! - 0.3)});`);
    return clip(`step-${i}`, at[i]!, c.main, 2, `<p id="step-${i}-in" class="step-text">${esc(x.text)}</p>`, "step").replace('class="clip step"', `class="clip step" style="top:${top(i) - 4}px"`);
  });
  script.push(`tl.fromTo("#end-inner", { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.5, ease: "power3.out" }, ${c.main});`);
  return {
    css: `
      #bg { background: hsl(225 16% 11%); overflow: hidden; }
      #glow { position: absolute; right: -260px; top: 200px; width: 800px; height: 820px; border-radius: 50%; background: radial-gradient(circle, hsl(12 78% 54% / .35), transparent 65%); }
      .logo-pill { display: inline-flex; align-items: center; height: 80px; padding: 0 28px; border-radius: 40px; background: var(--cream); }
      .logo { height: 50px; }
      #brand { position: absolute; left: 120px; top: 220px; }
      #title { position: absolute; left: 120px; top: 340px; width: 780px; }
      #title-text { font-size: 70px; font-weight: 800; line-height: 1.12; }
      #chip { position: absolute; left: 120px; top: 540px; }
      #chip-text { display: inline-block; padding: 8px 22px; border-radius: 30px; border: 3px solid var(--coral); color: var(--coral); font-size: 32px; font-weight: 800; }
      #rail { position: absolute; left: 161px; top: 690px; width: 8px; height: ${(s.steps.length - 1) * 150}px; border-radius: 4px; background: hsl(0 0% 100% / .15); }
      #rail-fill { width: 100%; height: 100%; background: var(--coral); transform-origin: top center; }
      .node { position: absolute; left: 120px; display: grid; place-items: center; width: 90px; height: 90px; border-radius: 50%; border: 4px solid hsl(0 0% 100% / .35); background: hsl(225 16% 16%); font-family: 'Lato', sans-serif; font-size: 42px; font-weight: 900; }
      #root:lang(bn) .node { font-family: var(--font); }
      .node b { grid-area: 1 / 1; }
      .chk { opacity: 0; }
      .step { position: absolute; left: 250px; width: 630px; min-height: 100px; display: flex; align-items: center; }
      .step-text { font-size: 48px; font-weight: 700; line-height: 1.18; }
      .cap { position: absolute; left: 120px; width: 760px; top: 1290px; }
      .cap-text { display: inline-block; padding: 10px 22px; border-left: 8px solid var(--coral); background: hsl(0 0% 100% / .08); font-size: 40px; font-weight: 700; line-height: 1.28; }
      #endcard { background: hsl(225 16% 11%); }
      #end-inner { position: absolute; left: 120px; top: 600px; width: 760px; display: flex; flex-direction: column; align-items: center; gap: 40px; text-align: center; }
      .end-ring { width: 150px; height: 150px; border-radius: 50%; border: 14px solid var(--coral); }
      .end-tag { font-size: 58px; font-weight: 800; line-height: 1.2; }`,
    body: [
      `<div id="glowbox" data-layout-ignore><div id="glow"></div></div>`,
      clip("brand", 0, c.main, 1, `<span class="logo-pill">${logo()}</span>`),
      clip("title", 0, c.main, 1, `<span id="title-text">${esc(c.reel.title)}</span>`),
      clip("chip", 0, c.main, 1, `<span id="chip-text">${esc(c.w.steps(s.steps.length))}</span>`),
      clip("rail", 0, c.main, 1, `<div id="rail-fill"></div>`),
      clip("nodes", 0, c.main, 1, nodes, "nodes"),
      ...texts,
      clip("endcard", c.main, c.total, 6, `<div id="end-inner"><i class="end-ring"></i><span class="logo-pill">${logo()}</span><p class="end-tag">${esc(c.w.tagline)}</p></div>`),
    ],
    script,
  };
}

/** A whole HyperFrames page for one reel in one of the five designs. */
export function templateReelHtml(reel: TemplateReel, scene: Scene, cues: CaptionCue[], narration: number) {
  const total = t(VOICE_AT + narration + END_CARD);
  const main = t(total - END_CARD);
  const ctx: Ctx = { reel, cues, total, main, w: WORDS[reel.language], at: (i) => t(VOICE_AT + (cues.find((q) => q.sentence >= i)?.start ?? 0)) };
  const parts = scene.style === "myth" ? myth(ctx, scene) : scene.style === "quiz" ? quiz(ctx, scene) : scene.style === "chat" ? chat(ctx, scene)
    : scene.style === "kinetic" ? kinetic(ctx, scene) : steps(ctx, scene);
  const caps = scene.style === "kinetic" ? { body: [], script: [] } : captions(ctx, 5); // In the kinetic design the words on screen are the captions.
  return `<!doctype html>
<html lang="${reel.language}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      @font-face { font-family: "Noto Sans Devanagari"; src: url("assets/fonts/NotoSansDevanagari.ttf") format("truetype"); font-weight: 100 900; }
      @font-face { font-family: "Noto Sans Bengali"; src: url("assets/fonts/NotoSansBengali.ttf") format("truetype"); font-weight: 100 900; }
      :root { --navy: hsl(232 55% 28%); --deep: hsl(232 58% 18%); --coral: hsl(12 78% 54%); --turmeric: hsl(40 88% 52%); --teal: hsl(178 42% 30%); --cream: hsl(40 45% 95%); --font: ${FONT[reel.language]}; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: 1080px; height: 1920px; overflow: hidden; background: #000; }
      #root { position: relative; width: 1080px; height: 1920px; font-family: var(--font); color: #fff; overflow: hidden; }
      #bg { position: absolute; inset: 0; }
      #endcard { position: absolute; inset: 0; }
      ${parts.css}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="1080" data-height="1920">
      <div id="bg" data-layout-ignore></div>
      ${[...parts.body, ...caps.body].join("\n      ")}
      <audio id="narration" class="clip" src="assets/narration.wav" data-start="${VOICE_AT}" data-duration="${t(narration)}" data-track-index="7" data-volume="1"></audio>
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      ${[...parts.script, ...caps.script].join("\n      ")}
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`;
}
