import { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { fmtHours } from './journal';

export type JournalTotals = { hours: number; entries: number; activeDays: number };

/**
 * "Every experience counts" header. Totals come from the learner's complete log list;
 * pass `totals={null}` when they are unavailable (signed out or failed to load).
 */
export function LearningJournalHero({ totals, loading }: { totals: JournalTotals | null; loading: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const [hidden, setHidden] = useState(false);

  // Stop the continuous artwork while it is scrolled away or the tab is in the background.
  useEffect(() => {
    const el = ref.current;
    const onVis = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    let io: IntersectionObserver | undefined;
    if (el && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
      io.observe(el);
    }
    return () => { document.removeEventListener('visibilitychange', onVis); io?.disconnect(); };
  }, []);

  return (
    <header ref={ref} className="lj-hero lj-hero-enter relative overflow-hidden rounded-[20px]" data-paused={paused || offscreen || hidden ? 'true' : undefined} data-testid="section-logbook-header">
      <div className="lj-hero-in">
        <div className="lj-hero-text min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFCE70]">Your practical learning journey</p>
          <h1 className="lj-title mt-2 font-extrabold">
            <span className="text-white">Every experience</span>{' '}
            <span className="whitespace-nowrap text-[#FFCE70]">counts.</span>
          </h1>
          <p className="mt-1.5 text-[15px] leading-relaxed text-[#D2D5EB]">Capture what you did. Reflect on what you learned.</p>
          <JournalMetrics totals={totals} loading={loading} />
        </div>
        <div className="lj-hero-art"><AnimatedNotebook /></div>
      </div>
      <button type="button" onClick={() => setPaused((p) => !p)} aria-pressed={paused}
        aria-label={paused ? 'Resume header animation' : 'Pause header animation'} title={paused ? 'Resume animation' : 'Pause animation'}
        className="lj-pause absolute bottom-2.5 right-2.5 grid h-8 w-8 place-items-center rounded-full text-[#C9CDE6] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCE70]"
        data-testid="button-logbook-motion">
        {paused ? <Play aria-hidden className="h-3.5 w-3.5" /> : <Pause aria-hidden className="h-3.5 w-3.5" />}
      </button>
    </header>
  );
}

function JournalMetrics({ totals, loading }: { totals: JournalTotals | null; loading: boolean }) {
  if (loading) {
    return (
      <div className="mt-4 flex" aria-busy="true" aria-label="Loading your totals">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`lj-metric-col ${i ? 'border-l border-white/15' : ''}`}>
            <span className="block h-8 w-12 animate-pulse rounded-md bg-white/10" />
            <span className="mt-1.5 block h-3 w-20 animate-pulse rounded bg-white/10" />
          </div>
        ))}
      </div>
    );
  }
  if (!totals) return null;
  const items = [
    { k: 'hours', value: `${fmtHours(totals.hours)}h`, label: 'Hours logged' },
    { k: 'entries', value: String(totals.entries), label: totals.entries === 1 ? 'Journal entry' : 'Journal entries' },
    { k: 'days', value: String(totals.activeDays), label: totals.activeDays === 1 ? 'Active day' : 'Active days' },
  ];
  return (
    <dl className="mt-4 flex" data-testid="logbook-metrics">
      {items.map((m, i) => (
        <div key={m.k} className={`lj-metric lj-metric-col flex flex-col-reverse justify-end ${i ? 'border-l border-white/15' : ''}`} style={{ animationDelay: `${i * 70}ms` }}>
          <dt className="mt-1.5 text-xs font-medium text-[#C9CDE6]">{m.label}</dt>
          <dd className="lj-num font-extrabold leading-none tabular-nums text-[#FFCE70]" data-testid={`text-logbook-${m.k}`}>{m.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const sparkle = (x: number, y: number, s: number) =>
  `M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`;

/** A decorative "handwriting" squiggle: small loops along a line. Not text. */
function scribble(x: number, y: number, width: number) {
  let d = `M${x} ${y}`;
  for (let i = 0, cx = x; cx < x + width; i++, cx += 7) d += ` q2.2 ${i % 3 === 1 ? -6 : -4.2} 4.2 -0.6 q1.4 2.6 2.8 0.6`;
  return d;
}

const CX = 146;
const CY = 108;

/**
 * Notebook, pencil and orbits. The notebook floats, the pencil "writes" along the three
 * scribble lines (all three share the same 7s timeline), and the orbits turn slowly.
 */
function AnimatedNotebook() {
  const uid = useId().replace(/:/g, '');
  const glow = `lj-glow-${uid}`;
  return (
    <svg viewBox="0 0 290 216" className="block h-auto w-full overflow-visible" aria-hidden focusable="false">
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#FFCE70" stopOpacity=".2" />
          <stop offset=".6" stopColor="#FFCE70" stopOpacity=".05" />
          <stop offset="1" stopColor="#FFCE70" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={CX} cy={CY} r="104" fill={`url(#${glow})`} />
      <circle cx={CX} cy={CY} r="70" fill="none" stroke="#8793CF" strokeOpacity=".36" strokeWidth="1" />
      <circle cx={CX} cy={CY} r="92" fill="none" stroke="#8793CF" strokeOpacity=".26" strokeWidth="1" strokeDasharray="2 5" />

      <g className="lj-anim lj-orbit-a">
        <g transform={`rotate(-14 ${CX} ${CY})`}>
          <ellipse cx={CX} cy={CY} rx="122" ry="36" fill="none" stroke="#8793CF" strokeOpacity=".55" strokeWidth="1.1" />
          <circle cx={CX - 115} cy={CY - 12} r="6" fill="#8FA2EE" stroke="#20245E" strokeWidth="2" />
          <circle cx={CX + 110} cy={CY + 15} r="4.2" fill="#F08E5D" stroke="#20245E" strokeWidth="2" />
        </g>
      </g>
      <g className="lj-anim lj-orbit-b">
        <g transform={`rotate(26 ${CX} ${CY})`}>
          <ellipse cx={CX} cy={CY} rx="100" ry="58" fill="none" stroke="#8793CF" strokeOpacity=".4" strokeWidth="1" strokeDasharray="3 6" />
          <circle cx={CX + 40} cy={CY + 53} r="3.8" fill="#B7C4FF" stroke="#20245E" strokeWidth="2" />
          <rect x={CX - 90} y={CY - 32} width="6.5" height="6.5" rx="1.2" fill="#B7C4FF" fillOpacity=".85" transform={`rotate(45 ${CX - 86.75} ${CY - 28.75})`} />
        </g>
      </g>

      <path className="lj-anim lj-spark" d={sparkle(238, 30, 6.5)} fill="#FFCE70" />
      <path className="lj-anim lj-spark" style={{ animationDelay: '-1.8s' }} d={sparkle(40, 176, 4.6)} fill="#FFCE70" />
      <path className="lj-anim lj-spark" style={{ animationDelay: '-3.4s' }} d={sparkle(56, 38, 3.8)} fill="#FFCE70" />

      <ellipse cx={CX} cy={CY + 76} rx="54" ry="4" fill="#0B0E33" opacity=".32" />

      {/* Notebook and pencil share the page's tilt; they animate independently inside it. */}
      <g transform={`rotate(-7 ${CX} ${CY})`}>
        <g className="lj-anim lj-float">
          <rect x="94" y="40" width="112" height="136" rx="8" fill="#6575BA" transform="translate(6 6)" />
          <rect x="94" y="40" width="112" height="136" rx="7" fill="#F2D9A6" transform="translate(3 3)" />
          <rect x="94" y="40" width="112" height="136" rx="7" fill="#FFEDCA" />
          <rect x="94" y="40" width="15" height="136" rx="7" fill="#6575BA" />
          <rect x="102" y="40" width="7" height="136" fill="#6575BA" />
          {[56, 78, 100, 122, 144, 166].map((y) => <circle key={y} cx="101.5" cy={y - 4} r="2.2" fill="#20245E" fillOpacity=".55" />)}
          {[94, 112, 130, 148].map((y) => <line key={y} x1="120" x2="196" y1={y + 4} y2={y + 4} stroke="#E3C98F" strokeWidth=".8" />)}
          <rect x="120" y="54" width="50" height="14" rx="3.5" fill="#FFCE70" />
          <rect x="126" y="59.5" width="26" height="3" rx="1.5" fill="#20245E" fillOpacity=".35" />
          <path d="M186 34h10v26l-5-4.5-5 4.5z" fill="#E36A42" />
          <path className="lj-write lj-write-1" pathLength={1} d={scribble(122, 94, 66)} fill="none" stroke="#20245E" strokeOpacity=".72" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <path className="lj-write lj-write-2" pathLength={1} d={scribble(122, 112, 56)} fill="none" stroke="#20245E" strokeOpacity=".72" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <path className="lj-write lj-write-3" pathLength={1} d={scribble(122, 130, 38)} fill="none" stroke="#34796A" strokeOpacity=".85" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        {/* Pencil: tip at the start of line 1, body up and to the right. */}
        <g transform="translate(122 94)">
          <g className="lj-anim lj-pencil">
            <g transform="rotate(-48)">
              <path d="M0 0L13 -4.6V4.6Z" fill="#F6CF96" />
              <path d="M0 0L4.4 -1.6V1.6Z" fill="#20245E" />
              <rect x="13" y="-4.6" width="54" height="9.2" fill="#E36A42" />
              <rect x="13" y="-4.6" width="54" height="3" fill="#F08E5D" />
              <rect x="67" y="-4.9" width="7" height="9.8" fill="#B7C4FF" />
              <rect x="74" y="-4.6" width="8" height="9.2" rx="2.4" fill="#F08E5D" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

/** Small static notebook for the empty state (no orbits, no motion). */
export function NotebookMark({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      <circle cx="32" cy="32" r="30" fill="#E9EBF7" />
      <g transform="rotate(-7 32 32)">
        <rect x="19" y="14" width="28" height="36" rx="3" fill="#6575BA" transform="translate(2 2)" />
        <rect x="19" y="14" width="28" height="36" rx="3" fill="#FFEDCA" />
        <rect x="19" y="14" width="5" height="36" rx="2" fill="#6575BA" />
        <rect x="28" y="19" width="13" height="4" rx="1.2" fill="#FFCE70" />
        <path d="M28 29h13M28 34h11M28 39h7" stroke="#20245E" strokeOpacity=".45" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M40 12h4v8l-2-1.6-2 1.6z" fill="#E36A42" />
      </g>
    </svg>
  );
}
