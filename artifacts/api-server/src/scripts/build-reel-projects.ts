/**
 * Writes one HyperFrames project per seed reel, ready to render:
 *   pnpm --filter @workspace/scripts run reels:projects     (after reels:narrate)
 * Reels whose scene data is a list of key points use the card design below; the others name one of the designs in reel-templates.ts.
 * Pass slugs to build only those:  pnpm --filter @workspace/scripts run reels:projects -- en-check-the-source
 * Reads src/content-seed/reels/reels.json, compositions/beats.json and generated-artifacts/reels/<slug>.wav + .cues.json.
 * Writes generated-artifacts/reels/projects/<slug>/ (not in git). Render each with:
 *   node <hyperframes skill>/scripts/plugin-cli.mjs render --quality delivery -o ../../<slug>.mp4   (run inside the project folder)
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { CaptionCue } from "../lib/caption-cues";
import { templateReelHtml, type Scene } from "./reel-templates";

type Lang = "en" | "hi" | "bn";
type ManifestReel = { slug: string; language: Lang; category: "educational" | "motivational"; title: string };
type Beat = { sentence: number; text: string };

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const seedDir = here("../content-seed/reels/");
const outDir = here("../../../../generated-artifacts/reels/");
const manifest = JSON.parse(await readFile(`${seedDir}reels.json`, "utf8")) as ManifestReel[];
const beatsBySlug = JSON.parse(await readFile(`${seedDir}compositions/beats.json`, "utf8")) as Record<string, Beat[] | Scene>;

const VOICE_AT = 0.3; // The narration starts just after the first frame, so frame 0 already shows the title.
const END_CARD = 2.4;
const LABELS: Record<Lang, { educational: string; motivational: string; points: (n: number) => string; tagline: string }> = {
  en: { educational: "Learn", motivational: "Keep going", points: (n) => `${n} key points`, tagline: "Learn something in a minute" },
  hi: { educational: "सीखिए", motivational: "आगे बढ़िए", points: (n) => `${n} ज़रूरी बातें`, tagline: "एक मिनट में कुछ नया सीखिए" },
  bn: { educational: "শেখো", motivational: "এগিয়ে চলো", points: (n) => `${String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]!)}টি জরুরি কথা`, tagline: "এক মিনিটে নতুন কিছু শেখো" },
};
const FONT: Record<Lang, string> = {
  en: "'Lato', sans-serif",
  hi: "'Noto Sans Devanagari', 'Lato', sans-serif",
  bn: "'Noto Sans Bengali', 'Lato', sans-serif",
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const t = (n: number) => Number(n.toFixed(3));

export function reelHtml(reel: ManifestReel, beats: Beat[], cues: CaptionCue[], narration: number) {
  const total = t(VOICE_AT + narration + END_CARD);
  const main = t(total - END_CARD);
  const sentenceStart = (i: number) => VOICE_AT + (cues.find((c) => c.sentence >= i)?.start ?? 0);
  const starts = beats.map((b) => t(sentenceStart(b.sentence)));
  const label = LABELS[reel.language];
  const clip = (id: string, start: number, end: number, track: number, inner: string, cls = "") =>
    `<div id="${id}" class="clip ${cls}" data-start="${t(start)}" data-duration="${t(end - start)}" data-track-index="${track}">${inner}</div>`;

  const beatClips = beats.map((b, i) => clip(`beat-${i}`, starts[i]!, starts[i + 1] ?? main, 2,
    `<div id="beat-${i}-inner" class="beat"><span id="beat-${i}-num" class="beat-num">${i + 1}</span><span class="beat-text">${esc(b.text)}</span></div>`, "beat-slot"));
  const capClips = cues.map((c, i) => clip(`cap-${i}`, VOICE_AT + c.start, VOICE_AT + c.end, 3,
    `<span id="cap-${i}-text" class="cap-text">${esc(c.text)}</span>`, "cap"));

  const script = [
    `tl.to("#orb-1", { x: 120, y: 260, duration: ${total}, ease: "sine.inOut" }, 0);`,
    `tl.to("#orb-2", { x: -140, y: -200, duration: ${total}, ease: "sine.inOut" }, 0);`,
    `tl.to("#orb-3", { x: 80, y: -120, duration: ${total}, ease: "sine.inOut" }, 0);`,
    `tl.fromTo("#title-text", { y: 28 }, { y: 0, duration: 0.7, ease: "power3.out" }, 0);`,
    `tl.fromTo("#kicker-text", { opacity: 0, x: -24 }, { opacity: 1, x: 0, duration: 0.5, ease: "power3.out" }, 0.15);`,
    `tl.fromTo("#intro-text", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.45);`,
    `tl.fromTo("#progress-fill", { scaleX: 0 }, { scaleX: 1, duration: ${main}, ease: "none" }, 0);`,
    ...beats.flatMap((_, i) => {
      const end = starts[i + 1] ?? main;
      return [
        `tl.fromTo("#beat-${i}-inner", { opacity: 0, y: 70 }, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out" }, ${starts[i]});`,
        `tl.fromTo("#beat-${i}-num", { scale: 0.5 }, { scale: 1, duration: 0.5, ease: "back.out(2)" }, ${t(starts[i]! + 0.1)});`,
        `tl.to("#beat-${i}-inner", { opacity: 0, y: -30, duration: 0.25, ease: "power2.in" }, ${t(end - 0.3)});`,
        `tl.to("#dot-${i}", { backgroundColor: "hsl(40 88% 52%)", scale: 1.35, duration: 0.3, ease: "power2.out" }, ${starts[i]});`,
      ];
    }),
    ...cues.map((c, i) => `tl.fromTo("#cap-${i}-text", { opacity: 0 }, { opacity: 1, duration: 0.12, ease: "power1.out" }, ${t(VOICE_AT + c.start)});`),
    `tl.fromTo("#end-inner", { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.5, ease: "power3.out" }, ${main});`,
  ].join("\n      ");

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
      html, body { width: 1080px; height: 1920px; overflow: hidden; background: var(--deep); }
      #root { position: relative; width: 1080px; height: 1920px; font-family: var(--font); color: #fff; }
      #bg { position: absolute; inset: 0; background: linear-gradient(180deg, var(--navy), var(--deep)); overflow: hidden; }
      .orb { position: absolute; border-radius: 50%; }
      #orb-1 { width: 760px; height: 760px; left: -300px; top: -220px; background: hsl(40 88% 52% / .16); }
      #orb-2 { width: 640px; height: 640px; right: -260px; top: 820px; background: hsl(178 42% 30% / .45); }
      #orb-3 { width: 420px; height: 420px; left: -120px; bottom: -80px; background: hsl(12 78% 54% / .18); }
      #brand { position: absolute; left: 120px; top: 300px; }
      .brand-pill { display: inline-flex; align-items: center; height: 88px; padding: 0 30px; border-radius: 44px; background: var(--cream); }
      .brand-pill img { height: 54px; }
      #kicker { position: absolute; left: 120px; top: 420px; }
      #kicker-text { display: inline-block; font-size: 30px; font-weight: 700; color: var(--turmeric); }
      #root:lang(en) #kicker-text { letter-spacing: .12em; text-transform: uppercase; } /* Spacing would pull Devanagari and Bengali letters apart. */
      #title { position: absolute; left: 120px; top: 486px; width: 768px; }
      #title-text { display: block; font-size: 76px; font-weight: 800; line-height: 1.12; }
      #intro { position: absolute; left: 120px; top: 790px; width: 660px; }
      #intro-text { display: block; font-size: 48px; font-weight: 700; color: var(--turmeric); }
      .beat-slot { position: absolute; left: 120px; top: 720px; width: 660px; }
      .beat { display: flex; align-items: center; gap: 26px; min-height: 250px; padding: 32px 30px; border-radius: 34px; background: hsl(0 0% 100% / .09); border-left: 10px solid var(--turmeric); }
      .beat-num { flex: none; display: flex; align-items: center; justify-content: center; width: 92px; height: 92px; border-radius: 50%; background: var(--coral); font-family: 'Lato', sans-serif; font-size: 52px; font-weight: 900; }
      .beat-text { font-size: 54px; font-weight: 700; line-height: 1.18; }
      #dots { position: absolute; left: 120px; top: 1010px; display: flex; gap: 22px; }
      .dot { width: 22px; height: 22px; border-radius: 50%; background: hsl(0 0% 100% / .28); }
      .cap { position: absolute; left: 120px; width: 660px; bottom: 680px; text-align: center; }
      .cap-text { display: inline-block; padding: 10px 22px; border-radius: 16px; background: hsl(232 58% 12% / .72); font-size: 44px; font-weight: 700; line-height: 1.28; }
      #progress { position: absolute; left: 120px; top: 1290px; width: 660px; height: 8px; border-radius: 4px; background: hsl(0 0% 100% / .18); overflow: hidden; }
      #progress-fill { width: 100%; height: 100%; background: var(--coral); transform-origin: left center; }
      #endcard { position: absolute; inset: 0; background: linear-gradient(180deg, var(--navy), var(--deep)); }
      #end-inner { position: absolute; left: 120px; top: 560px; width: 768px; display: flex; flex-direction: column; align-items: center; gap: 44px; text-align: center; }
      #end-inner .brand-pill { height: 120px; padding: 0 44px; border-radius: 60px; }
      #end-inner .brand-pill img { height: 66px; }
      .end-tag { font-size: 54px; font-weight: 700; line-height: 1.2; }
      .end-sub { font-size: 34px; font-weight: 700; letter-spacing: .16em; color: var(--turmeric); }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="1080" data-height="1920">
      <div id="bg" data-layout-ignore><div id="orb-1" class="orb"></div><div id="orb-2" class="orb"></div><div id="orb-3" class="orb"></div></div>
      ${clip("brand", 0, main, 1, `<span class="brand-pill"><img src="assets/adhyayaan-logo.png" alt="Adhyayaan" /></span>`)}
      ${clip("kicker", 0, main, 1, `<span id="kicker-text">${esc(label[reel.category])}</span>`)}
      ${clip("title", 0, main, 1, `<span id="title-text">${esc(reel.title)}</span>`)}
      ${clip("intro", 0, starts[0] ?? main, 2, `<span id="intro-text">${esc(label.points(beats.length))}</span>`)}
      ${beatClips.join("\n      ")}
      ${clip("dots", 0, main, 4, beats.map((_, i) => `<span id="dot-${i}" class="dot"></span>`).join(""))}
      ${capClips.join("\n      ")}
      ${clip("progress", 0, main, 4, `<div id="progress-fill"></div>`)}
      ${clip("endcard", main, total, 5, `<div id="end-inner"><span class="brand-pill"><img src="assets/adhyayaan-logo.png" alt="Adhyayaan" /></span><p class="end-tag">${esc(label.tagline)}</p><p class="end-sub">REELS</p></div>`)}
      <audio id="narration" class="clip" src="assets/narration.wav" data-start="${VOICE_AT}" data-duration="${t(narration)}" data-track-index="6" data-volume="1"></audio>
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      ${script}
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`;
}

const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
for (const reel of manifest.filter((r) => !only.length || only.includes(r.slug))) {
  const beats = beatsBySlug[reel.slug];
  if (!beats || (Array.isArray(beats) && !beats.length)) throw new Error(`No scene data for ${reel.slug} in compositions/beats.json.`);
  const { durationSeconds, cues } = JSON.parse(await readFile(`${outDir}${reel.slug}.cues.json`, "utf8")) as { durationSeconds: number; cues: CaptionCue[] };
  const project = `${outDir}projects/${reel.slug}/`;
  await mkdir(`${project}assets/fonts`, { recursive: true });
  await copyFile(`${outDir}${reel.slug}.wav`, `${project}assets/narration.wav`);
  await copyFile(`${seedDir}compositions/assets/adhyayaan-logo.png`, `${project}assets/adhyayaan-logo.png`);
  for (const font of ["NotoSansDevanagari.ttf", "NotoSansBengali.ttf", "OFL.txt"]) await copyFile(`${seedDir}compositions/assets/fonts/${font}`, `${project}assets/fonts/${font}`);
  await writeFile(`${project}index.html`, Array.isArray(beats) ? reelHtml(reel, beats, cues, durationSeconds) : templateReelHtml(reel, beats, cues, durationSeconds));
  await writeFile(`${project}hyperframes.json`, JSON.stringify({
    $schema: "https://hyperframes.heygen.com/schema/hyperframes.json",
    paths: { blocks: "compositions", components: "compositions/components", assets: "assets" },
    media: { autoProxy: true },
    authoringSkill: "hyperframes",
  }, null, 2));
  await writeFile(`${project}meta.json`, JSON.stringify({ id: reel.slug, name: reel.slug }, null, 2));
  console.log(`${reel.slug}: ${project}`);
}
