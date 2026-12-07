import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'wouter';
import { ArrowLeft, ArrowRight, Check, MessageCircle, X } from 'lucide-react';
import type { AdhyaAgentReplyStepsItem } from '@workspace/api-client-react';
import { findTarget } from '@/lib/adhya-agent';

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 6;

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const pathOnly = (path: string) => path.split(/[?#]/)[0];

/**
 * Walks the student through Adhya's steps: opens each step's page, waits for the control, rings it and
 * shows the step beside it. The page stays usable underneath, so the student does each step themselves.
 */
export function AdhyaSpotlight({ steps, index, onIndex, onClose, onAsk }: {
  steps: AdhyaAgentReplyStepsItem[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  onAsk: () => void;
}) {
  const [location, navigate] = useLocation();
  const step = steps[index]!;
  const [rect, setRect] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);
  const target = useRef<HTMLElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const last = index === steps.length - 1;

  // Open the step's page when the student is somewhere else, unless the control is already on this screen
  // (tabs and menus appear on several pages).
  useEffect(() => {
    if (!step.path || pathOnly(step.path) === location) return;
    if (step.target && findTarget(step.target)) return;
    navigate(step.path);
  }, [step.path, step.target]); // eslint-disable-line react-hooks/exhaustive-deps

  // Find the control, waiting a few seconds for the page to load it.
  useEffect(() => {
    target.current = null;
    setRect(null);
    setMissing(false);
    if (!step.target) return;
    let stopped = false;
    const started = Date.now();
    const look = () => {
      if (stopped) return;
      const element = findTarget(step.target!);
      if (element) {
        target.current = element;
        element.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
        return;
      }
      if (Date.now() - started > 6000) { setMissing(true); return; }
      window.setTimeout(look, 150);
    };
    look();
    return () => { stopped = true; };
  }, [step.target, index, location]);

  // Follow the control as the page scrolls or resizes.
  useLayoutEffect(() => {
    let frame = 0;
    const track = () => {
      const element = target.current;
      if (element?.isConnected) {
        const r = element.getBoundingClientRect();
        setRect((old) => old && old.top === r.top && old.left === r.left && old.width === r.width && old.height === r.height ? old : { top: r.top, left: r.left, width: r.width, height: r.height });
      } else if (target.current) { target.current = null; setRect(null); }
      frame = requestAnimationFrame(track);
    };
    frame = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => { heading.current?.focus(); }, [index]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [onClose]);

  const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
  let cardStyle: React.CSSProperties | undefined;
  if (rect && !narrow) {
    const width = 320;
    const below = rect.top + rect.height + PAD + 12;
    const roomBelow = window.innerHeight - below > 190;
    cardStyle = {
      width,
      left: Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 12),
      ...(roomBelow ? { top: below } : { bottom: window.innerHeight - rect.top + PAD + 12 }),
    };
  }

  return createPortal(<div data-adhya-dock className="adhya-tour" aria-live="polite">
    {rect && <div className={`adhya-ring ${reducedMotion() ? '' : 'adhya-ring-pulse'}`} aria-hidden="true"
      style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }} />}
    <div ref={card} role="dialog" aria-modal="false" aria-labelledby="adhya-step-text" className={`adhya-step ${cardStyle ? '' : 'adhya-step-docked'}`} style={cardStyle} data-testid="panel-adhya-step">
      <div className="flex items-start justify-between gap-2">
        <p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">Step {index + 1} of {steps.length}</p>
        <button type="button" onClick={onClose} aria-label="End the guide" className="-m-1 rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-step-close"><X className="h-4 w-4" /></button>
      </div>
      <p id="adhya-step-text" ref={heading} tabIndex={-1} className="mt-1 text-sm font-semibold leading-6 text-primary focus:outline-none">{step.text}</p>
      {step.target && missing && <p className="mt-1 text-xs text-muted-foreground">I can’t see this on the screen right now. It may appear after the page finishes loading, or after the step before it.</p>}
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={onAsk} className="mr-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-step-ask"><MessageCircle className="h-3.5 w-3.5" />Ask Adhya</button>
        {index > 0 && <button type="button" onClick={() => onIndex(index - 1)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-3 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-step-back"><ArrowLeft className="h-4 w-4" />Back</button>}
        <button type="button" onClick={() => last ? onClose() : onIndex(index + 1)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-adhya-step-next">
          {last ? <><Check className="h-4 w-4" />Done</> : <>Next<ArrowRight className="h-4 w-4" /></>}
        </button>
      </div>
    </div>
  </div>, document.body);
}
