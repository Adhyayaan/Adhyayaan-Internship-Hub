import { useEffect, useId, useRef, useState } from 'react';
import { Info, Pause, Play } from 'lucide-react';

type Metric = { label: string; value: number; gold?: boolean };

/**
 * "Discovery Universe" header for the Explore page. Counts are passed in from the page's
 * existing queries; nothing here invents a value.
 */
export function ExploreHero({ internships, disciplines, enrolled, loading, unavailable }: {
  internships: number;
  disciplines: number;
  /** Learner's enrollment count; undefined when signed out or not loaded. */
  enrolled?: number;
  loading: boolean;
  /** The catalogue failed to load: show no counts rather than zeros. */
  unavailable: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [offscreen, setOffscreen] = useState(false);

  // Stop the continuous artwork motion while the banner is scrolled out of view.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const metrics: Metric[] = [
    { label: 'Internships', value: internships },
    { label: 'Disciplines', value: disciplines },
    ...(enrolled !== undefined ? [{ label: 'Enrolled', value: enrolled, gold: true }] : []),
  ];

  return (
    <header ref={ref} className="xh xh-enter relative overflow-hidden rounded-[20px]" data-paused={paused || offscreen ? 'true' : undefined} data-testid="section-explore-header">
      <div className="xh-in">
        <div className="xh-grid">
          <p className="xh-eyebrow text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFCE70]">Your next chapter starts here</p>
          <div className="xh-body min-w-0">
            <h1 className="xh-title font-extrabold">
              <span className="block text-white">Discover your</span>
              <span className="block text-[#FFCE70]">next possibility.</span>
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-[#D2D5EB]">Explore practical experiences. Build skills. Find your direction.</p>
            <ExploreMetrics metrics={metrics} loading={loading} hidden={unavailable || (!loading && internships === 0)} />
          </div>
          <div className="xh-art"><DiscoveryCompass /></div>
        </div>
        <ExploreDisclosure paused={paused} onToggle={() => setPaused((p) => !p)} />
      </div>
    </header>
  );
}

function ExploreMetrics({ metrics, loading, hidden }: { metrics: Metric[]; loading: boolean; hidden: boolean }) {
  if (hidden) return null;
  if (loading) {
    return (
      <div className="mt-3.5 flex" aria-busy="true" aria-label="Loading counts">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`xh-metric-col ${i ? 'border-l border-white/15' : ''}`}>
            <span className="block h-8 w-10 animate-pulse rounded-md bg-white/10" />
            <span className="mt-1.5 block h-3 w-16 animate-pulse rounded bg-white/10" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <dl className="mt-3.5 flex" data-testid="text-explore-counts">
      {metrics.map((m, i) => (
        <div key={m.label} className={`xh-metric xh-metric-col flex flex-col-reverse justify-end ${i ? 'border-l border-white/15' : ''}`} style={{ animationDelay: `${i * 70}ms` }}>
          <dt className="mt-1.5 text-xs font-medium text-[#C9CDE6]">{m.label}</dt>
          <dd className={`xh-num font-extrabold leading-none tabular-nums ${m.gold ? 'text-[#FFCE70]' : 'text-white'}`} data-testid={`text-count-${m.label.toLowerCase()}`}>{m.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ExploreDisclosure({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  return (
    <div className="mt-4 flex items-start gap-3 border-t border-white/[.12] pt-3">
      <p className="flex min-w-0 flex-1 items-start gap-2 text-xs leading-relaxed text-[#C9CDE6]" data-testid="text-explore-note">
        <Info aria-hidden className="mt-[3px] h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
        <span>Every internship is a planning blueprint drawn from source workbooks. Fees shown are indicative programme fees; enrolling here is a free learning preview.</span>
      </p>
      <button type="button" onClick={onToggle} aria-pressed={paused} aria-label={paused ? 'Resume header animation' : 'Pause header animation'} title={paused ? 'Resume animation' : 'Pause animation'}
        className="xh-pause -my-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#C9CDE6] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFCE70]"
        data-testid="button-explore-motion">
        {paused ? <Play aria-hidden className="h-3.5 w-3.5" /> : <Pause aria-hidden className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

/** Four-point sparkle centred on (x, y). */
const sparkle = (x: number, y: number, s: number) =>
  `M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`;

const CX = 130;
const CY = 118;
const TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

/** Golden compass with two counter-rotating orbits. Decorative: hidden from assistive tech. */
function DiscoveryCompass() {
  const glow = `xh-glow-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 260 236" className="block h-auto w-full overflow-visible" aria-hidden focusable="false">
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#FFCE70" stopOpacity=".24" />
          <stop offset=".55" stopColor="#FFCE70" stopOpacity=".07" />
          <stop offset="1" stopColor="#FFCE70" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle className="xh-glow" cx={CX} cy={CY} r="104" fill={`url(#${glow})`} />

      {/* Fixed instrument rings */}
      <circle cx={CX} cy={CY} r="64" fill="none" stroke="#8793CF" strokeOpacity=".42" strokeWidth="1" />
      <circle cx={CX} cy={CY} r="86" fill="none" stroke="#8793CF" strokeOpacity=".3" strokeWidth="1" strokeDasharray="2 5" />

      {/* Orbit A: wide, slow, clockwise */}
      <g className="xh-anim xh-orbit-a">
        <g transform={`rotate(-16 ${CX} ${CY})`}>
          <ellipse cx={CX} cy={CY} rx="112" ry="38" fill="none" stroke="#8793CF" strokeOpacity=".62" strokeWidth="1.1" />
          <circle cx={CX - 105} cy={CY - 13} r="6.5" fill="#8FA2EE" stroke="#20245E" strokeWidth="2" />
          <circle cx={CX + 97} cy={CY + 19} r="4.5" fill="#F08E5D" stroke="#20245E" strokeWidth="2" />
        </g>
      </g>
      {/* Orbit B: tighter, counter-clockwise */}
      <g className="xh-anim xh-orbit-b">
        <g transform={`rotate(32 ${CX} ${CY})`}>
          <ellipse cx={CX} cy={CY} rx="96" ry="54" fill="none" stroke="#8793CF" strokeOpacity=".46" strokeWidth="1" strokeDasharray="3 6" />
          <circle cx={CX - 33} cy={CY + 51} r="4" fill="#B7C4FF" stroke="#20245E" strokeWidth="2" />
          <rect x={CX + 79.5} y={CY - 30.5} width="7" height="7" rx="1.2" fill="#B7C4FF" fillOpacity=".85" transform={`rotate(45 ${CX + 83} ${CY - 27})`} />
          <circle cx={CX - 62} cy={CY - 41} r="3" fill="none" stroke="#F08E5D" strokeWidth="1.4" />
        </g>
      </g>

      {/* Sparkles */}
      <path className="xh-anim xh-spark" d={sparkle(216, 40, 7)} fill="#FFCE70" />
      <path className="xh-anim xh-spark" style={{ animationDelay: '-1.6s' }} d={sparkle(40, 190, 5)} fill="#FFCE70" />
      <path className="xh-anim xh-spark" style={{ animationDelay: '-3.1s' }} d={sparkle(232, 182, 4.5)} fill="#FFCE70" />
      <path className="xh-anim xh-spark" style={{ animationDelay: '-4.2s' }} d={sparkle(52, 44, 3.8)} fill="#FFCE70" />

      {/* Ground shadow keeps the floating compass anchored */}
      <ellipse cx={CX} cy={CY + 62} rx="28" ry="3.5" fill="#0B0E33" opacity=".35" />

      {/* Compass: hover lift wraps the continuous float */}
      <g className="xh-lift">
        <g className="xh-anim xh-float">
          <circle cx={CX} cy={CY - 52} r="6" fill="none" stroke="#FFCE70" strokeWidth="2.6" />
          <rect x={CX - 4} y={CY - 50} width="8" height="6" rx="1.5" fill="#FFCE70" />
          <circle cx={CX} cy={CY} r="46" fill="#FFCE70" />
          <circle cx={CX} cy={CY} r="38" fill="#FFFFFF" fillOpacity=".32" stroke="#20245E" strokeOpacity=".28" strokeWidth="1" />
          {TICKS.map((a) => {
            const major = a % 90 === 0;
            const r1 = 35.5;
            const r2 = major ? 28.5 : 32;
            const rad = (a * Math.PI) / 180;
            return (
              <line key={a} x1={CX + r1 * Math.sin(rad)} y1={CY - r1 * Math.cos(rad)} x2={CX + r2 * Math.sin(rad)} y2={CY - r2 * Math.cos(rad)}
                stroke="#20245E" strokeOpacity={major ? 0.7 : 0.38} strokeWidth={major ? 2 : 1} strokeLinecap="round" />
            );
          })}
          <path d={`M${CX - 3.5} ${CY - 41}h7l-3.5 5z`} fill="#E36A42" />
          <g transform={`rotate(38 ${CX} ${CY})`}>
            <path d={`M${CX} ${CY - 27}L${CX + 5.5} ${CY}H${CX - 5.5}Z`} fill="#20245E" />
            <path d={`M${CX} ${CY + 27}L${CX + 5.5} ${CY}H${CX - 5.5}Z`} fill="#E36A42" />
          </g>
          <circle cx={CX} cy={CY} r="4.6" fill="#20245E" />
          <circle cx={CX} cy={CY} r="1.8" fill="#FFCE70" />
        </g>
      </g>
    </svg>
  );
}
