import { useEffect, useId, useState } from 'react';
import { CalendarDays, Pause, Play } from 'lucide-react';

/* ---------- Greeting configuration ---------- */

type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

type Greeting = { lead: string; headline: string; message: string };

/** Copy for each part of the learner's local day. The banner colours never change; only words and artwork do. */
const GREETINGS: Record<DayPart, (name: string) => Greeting> = {
  morning: (name) => ({ lead: `Good morning, ${name}.`, headline: 'Make today shine!', message: 'A fresh start, new ideas, endless possibilities.' }),
  afternoon: (name) => ({ lead: `Hello, ${name}.`, headline: 'Make today shine!', message: 'New day, new ideas, new possibilities.' }),
  evening: (name) => ({ lead: `Good evening, ${name}.`, headline: 'End on a bright note.', message: 'A little progress today makes a difference tomorrow.' }),
  night: (name) => ({ lead: `Hello, ${name}.`, headline: 'Keep your curiosity glowing.', message: 'Every little discovery brings you closer to your goals.' }),
};

/** 05:00–11:59 morning, 12:00–17:59 afternoon, 18:00–21:59 evening, 22:00–04:59 night. */
function dayPartFor(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

/**
 * The learner's local clock, re-read at each hour boundary so the greeting and date roll over
 * without polling. Re-renders only when the hour or the calendar day actually changes.
 */
function useLocalClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const d = new Date();
      const msToNextHour = ((60 - d.getMinutes()) * 60 - d.getSeconds()) * 1000 - d.getMilliseconds() + 250;
      timer = setTimeout(() => {
        setNow((prev) => {
          const next = new Date();
          return next.getHours() === prev.getHours() && next.toDateString() === prev.toDateString() ? prev : next;
        });
        schedule();
      }, msToNextHour);
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);
  return now;
}

/* ---------- Artwork ---------- */

const C = {
  ray: '#FFCE70',
  body: '#FFBF47',
  face: '#744729',
  cheek: '#F18E55',
  cloud: '#F1F0F8',
};

function Cloud({ x, y, scale, drift }: { x: number; y: number; scale: number; drift: 'a' | 'b' | 'c' }) {
  return (
    <g className={`wb-cloud wb-cloud-${drift}`}>
      <g transform={`translate(${x} ${y}) scale(${scale})`} fill={C.cloud}>
        <rect x="0" y="12" width="60" height="18" rx="9" />
        <circle cx="19" cy="14" r="12" />
        <circle cx="36" cy="10" r="15" />
        <circle cx="50" cy="19" r="10" />
      </g>
    </g>
  );
}

function Sparkle({ x, y, size = 1, delay }: { x: number; y: number; size?: number; delay: string }) {
  return (
    <g className="wb-sparkle" style={{ animationDelay: delay }}>
      <path transform={`translate(${x} ${y}) scale(${size})`} fill={C.ray}
        d="M0 -7 C0.9 -1.6 1.6 -0.9 7 0 C1.6 0.9 0.9 1.6 0 7 C-0.9 1.6 -1.6 0.9 -7 0 C-1.6 -0.9 -0.9 -1.6 0 -7Z" />
    </g>
  );
}

/** Eyes, cheeks and smile, drawn around a face centre. */
function Face({ cx, cy, spread = 13 }: { cx: number; cy: number; spread?: number }) {
  return (
    <g>
      <circle cx={cx - spread - 9} cy={cy + 8} r="5.5" fill={C.cheek} opacity="0.55" />
      <circle cx={cx + spread + 9} cy={cy + 8} r="5.5" fill={C.cheek} opacity="0.55" />
      <g className="wb-blink">
        <ellipse cx={cx - spread} cy={cy - 5} rx="3.6" ry="4.6" fill={C.face} />
        <ellipse cx={cx + spread} cy={cy - 5} rx="3.6" ry="4.6" fill={C.face} />
      </g>
      <path d={`M${cx - 12} ${cy + 8} Q${cx} ${cy + 20} ${cx + 12} ${cy + 8}`} fill="none" stroke={C.face} strokeWidth="3.6" strokeLinecap="round" />
    </g>
  );
}

/** Smiling sun with twelve rounded rays. `setting` lowers it towards a warm horizon for the evening. */
export function AnimatedSunshine({ variant }: { variant: 'morning' | 'afternoon' | 'evening' }) {
  const setting = variant === 'evening';
  const cx = 104;
  const cy = setting ? 108 : 96;
  const halo = setting ? C.cheek : C.ray;
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible" aria-hidden focusable="false">
      <circle cx={cx} cy={cy} r="94" fill={halo} opacity="0.05" />
      <circle cx={cx} cy={cy} r="76" fill={halo} opacity="0.08" />
      <circle cx={cx} cy={cy} r="60" fill={C.ray} opacity="0.11" />
      <g className="wb-float">
        <g className="wb-rays" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          {Array.from({ length: 12 }, (_, i) => {
            const long = i % 2 === 0;
            return <rect key={i} x={cx - 4} y={cy - (long ? 68 : 62)} width="8" height={long ? 16 : 11} rx="4" fill={C.ray} transform={`rotate(${i * 30} ${cx} ${cy})`} />;
          })}
        </g>
        <circle cx={cx} cy={cy} r="42" fill={C.body} />
        <circle cx={cx - 9} cy={cy - 11} r="26" fill={C.ray} opacity="0.35" />
        <Face cx={cx} cy={cy} />
      </g>
      {setting && (
        <g aria-hidden>
          <rect x="34" y="166" width="140" height="5" rx="2.5" fill={C.cheek} opacity="0.55" />
          <rect x="58" y="178" width="92" height="4" rx="2" fill={C.cheek} opacity="0.35" />
          <rect x="80" y="188" width="48" height="3" rx="1.5" fill={C.cheek} opacity="0.2" />
        </g>
      )}
      <Cloud x={variant === 'morning' ? 18 : 26} y={variant === 'morning' ? 124 : 116} scale={1} drift="a" />
      <Cloud x={146} y={setting ? 62 : 36} scale={0.6} drift="b" />
      {variant === 'morning' && <Cloud x={140} y={142} scale={0.5} drift="c" />}
      <Sparkle x={30} y={42} delay="0s" />
      <Sparkle x={182} y={112} size={0.75} delay="1.2s" />
      {!setting && <Sparkle x={64} y={182} size={0.6} delay="2.4s" />}
    </svg>
  );
}

/** Friendly golden crescent with twinkling stars and soft clouds. */
export function AnimatedMoon() {
  const maskId = `wb-moon-${useId().replace(/:/g, '')}`;
  const cx = 100;
  const cy = 96;
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible" aria-hidden focusable="false">
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="200" height="200" fill="#fff" />
          <circle cx={cx + 24} cy={cy - 16} r="38" fill="#000" />
        </mask>
      </defs>
      <circle cx={cx} cy={cy} r="88" fill={C.ray} opacity="0.05" />
      <circle cx={cx} cy={cy} r="66" fill={C.ray} opacity="0.08" />
      <g className="wb-float">
        <g mask={`url(#${maskId})`}>
          <circle cx={cx} cy={cy} r="46" fill={C.body} />
          <circle cx={cx - 12} cy={cy - 6} r="24" fill={C.ray} opacity="0.35" />
        </g>
        <g>
          <circle cx={cx - 34} cy={cy + 14} r="5" fill={C.cheek} opacity="0.55" />
          <g className="wb-blink"><ellipse cx={cx - 24} cy={cy + 2} rx="3.4" ry="4.4" fill={C.face} /></g>
          <path d={`M${cx - 34} ${cy + 22} Q${cx - 22} ${cy + 32} ${cx - 10} ${cy + 24}`} fill="none" stroke={C.face} strokeWidth="3.4" strokeLinecap="round" />
        </g>
      </g>
      <Cloud x={34} y={132} scale={0.95} drift="a" />
      <Cloud x={142} y={118} scale={0.55} drift="b" />
      <Sparkle x={150} y={44} delay="0s" />
      <Sparkle x={178} y={84} size={0.65} delay="1.1s" />
      <Sparkle x={28} y={50} size={0.8} delay="2.2s" />
      <g className="wb-sparkle" style={{ animationDelay: '0.6s' }}><circle cx="122" cy="22" r="2" fill={C.ray} /></g>
      <g className="wb-sparkle" style={{ animationDelay: '1.8s' }}><circle cx="56" cy="184" r="1.8" fill={C.ray} /></g>
    </svg>
  );
}

/* ---------- Metadata panel ---------- */

export function WelcomeMetadata({ dateLabel, week, weeks, daysLeft }: { dateLabel: string; week: number | null; weeks: number | null; daysLeft: number | null }) {
  const hasWeek = week !== null && weeks !== null;
  const hasDays = daysLeft !== null;
  return (
    <div className="wb-panel mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 rounded-xl px-4 py-2.5 text-[13px] font-medium sm:text-sm">
      <p className="flex min-w-0 items-center gap-2" data-testid="text-today-date">
        <CalendarDays aria-hidden className="h-4 w-4 shrink-0 text-[var(--wb-eyebrow)]" strokeWidth={1.75} />
        <span className="truncate">{dateLabel}</span>
      </p>
      {(hasWeek || hasDays) && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          {hasWeek && <span>Week <strong className="font-bold text-white">{week}</strong> of {weeks}</span>}
          {hasWeek && hasDays && <span aria-hidden className="h-4 w-px bg-[var(--wb-divider)]" />}
          {hasDays && (
            <span className="text-[var(--wb-gold)]" data-testid="metric-time-left">
              {daysLeft >= 0 ? <><strong className="font-bold">{daysLeft}</strong> {daysLeft === 1 ? 'day' : 'days'} to go</> : 'Target date passed'}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/* ---------- Banner ---------- */

export function WelcomeBanner({ firstName, week, weeks, daysLeft }: { firstName: string | null; week: number | null; weeks: number | null; daysLeft: number | null }) {
  const now = useLocalClock();
  const part = dayPartFor(now.getHours());
  const copy = GREETINGS[part](firstName || 'there');
  const dateLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const [paused, setPaused] = useState(false);

  return (
    <section className={`welcome-banner wb-enter relative flex flex-col overflow-hidden rounded-[20px] p-4 sm:p-5 ${paused ? 'wb-paused' : ''}`} aria-labelledby="welcome-heading" data-testid="section-welcome" data-daypart={part}>
      <div className="flex flex-1 items-start gap-2 sm:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[1.2px] text-[var(--wb-eyebrow)]">A little better every day</p>
          <button type="button" onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? 'Play banner animation' : 'Pause banner animation'}
            className="wb-pause -my-1 grid h-7 w-7 shrink-0 sm:absolute sm:right-3 sm:top-3 sm:my-0 place-items-center rounded-full text-[var(--wb-eyebrow)] opacity-60 transition-opacity hover:bg-white/10 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wb-gold)]"
            data-testid="button-welcome-motion">
            {paused ? <Play aria-hidden className="h-3.5 w-3.5" /> : <Pause aria-hidden className="h-3.5 w-3.5" />}
          </button>
          </div>
          <h1 id="welcome-heading" className="wb-headline mt-2 font-display font-extrabold" data-testid="text-greeting">
            <span className="block break-words text-white [hyphens:auto]">{copy.lead}</span>
            <span className="block text-[var(--wb-gold)]">{copy.headline}</span>
          </h1>
          <p className="mt-2 text-sm text-[var(--wb-support)] sm:text-[15px]">{copy.message}</p>
        </div>
        <div className="wb-art relative mt-1 aspect-square w-[76px] shrink-0 sm:mr-4 sm:w-[124px] md:w-[144px] lg:-my-3 lg:mr-6 lg:w-[176px]">
          {part === 'night' ? <AnimatedMoon /> : <AnimatedSunshine variant={part} />}
        </div>
      </div>
      <WelcomeMetadata dateLabel={dateLabel} week={week} weeks={weeks} daysLeft={daysLeft} />
    </section>
  );
}
