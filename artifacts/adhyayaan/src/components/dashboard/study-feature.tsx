import { Link } from 'wouter';
import { ArrowRight, BookOpen } from 'lucide-react';

/** Three soft golden waves along the banner's lower edge, rising toward the illustration. Static. */
function GoldenWaves() {
  return <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="gc-waves" aria-hidden="true" focusable="false">
    <path d="M0 176C180 168 340 182 520 160S820 96 1000 70V200H0z" fill="#F8DBA2" opacity="0.45" />
    <path d="M0 190C220 186 420 192 600 170S860 116 1000 104V200H0z" fill="#FFCD70" opacity="0.32" />
    <path d="M300 200C480 196 640 186 780 164S930 132 1000 128V200z" fill="#F7B44F" opacity="0.22" />
  </svg>;
}

/** Closed navy and terracotta books under an open ivory study book, a golden halo and a botanical branch. */
function ChapterArt() {
  return <svg viewBox="0 0 260 170" className="gc-art" fill="none" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="gc-halo" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#FFE8AF" />
        <stop offset="1" stopColor="#FFCB68" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="gc-gutter-l" x1="1" x2="0" y1="0" y2="0">
        <stop offset="0" stopColor="#F2DFBC" />
        <stop offset="0.35" stopColor="#FFFDF5" />
      </linearGradient>
      <linearGradient id="gc-gutter-r" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#F2DFBC" />
        <stop offset="0.35" stopColor="#FFFDF5" />
      </linearGradient>
    </defs>
    <circle cx="140" cy="78" r="74" fill="url(#gc-halo)" />
    <ellipse cx="140" cy="156" rx="88" ry="6" fill="#E3B970" opacity="0.35" />

    {/* closed books: navy below, terracotta above */}
    <rect x="64" y="126" width="152" height="22" rx="4" fill="#20245E" />
    <rect x="64" y="126" width="11" height="22" rx="3" fill="#2E3478" />
    <rect x="80" y="131" width="128" height="3" rx="1.5" fill="#FFFDF5" opacity="0.35" />
    <rect x="80" y="139" width="128" height="3" rx="1.5" fill="#FFFDF5" opacity="0.2" />
    <rect x="78" y="108" width="126" height="18" rx="4" fill="#CC6933" />
    <rect x="186" y="108" width="9" height="18" fill="#B35A28" />
    <rect x="86" y="113" width="92" height="2.5" rx="1.25" fill="#FFFDF5" opacity="0.4" />

    {/* open study book */}
    <g className="gc-book">
      <path d="M74 50v56c24-6 48-3 66 8 18-11 42-14 66-8V50c-24-6-48-3-66 8-18-11-42-14-66-8z" fill="#20245E" />
      <path d="M140 56c-17-10-40-13-60-8v54c20-5 43-2 60 8z" fill="url(#gc-gutter-l)" stroke="#F2DFBC" strokeWidth="0.8" />
      <path className="gc-page" d="M140 56c17-10 40-13 60-8v54c-20-5-43-2-60 8z" fill="url(#gc-gutter-r)" stroke="#F2DFBC" strokeWidth="0.8" />
      <g stroke="#CBBB9E" strokeWidth="1.3" strokeLinecap="round">
        <path d="M90 62c13-3 26-2 40 3M90 71c13-3 26-2 40 3M90 80c13-3 26-2 40 3M90 89c9-2 18-2 27 1" />
        <path d="M150 65c14-5 27-6 40-3M150 74c14-5 27-6 40-3M150 83c14-5 27-6 40-3" />
      </g>
      <path d="M140 57v53" stroke="#F2DFBC" strokeWidth="1.2" />
      <path d="M178 49v30l5-4.5 5 4.5V48" fill="#E89038" />
    </g>

    {/* botanical branch, swaying from its base */}
    <g className="gc-leaf">
      <path d="M230 150c-4-20-4-48 4-80" stroke="#557A50" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M231 132c-8-3-14-10-14-18 8 2 13 9 14 18z" fill="#74966B" />
      <path d="M230 116c7-4 14-4 18-1-4 6-11 7-18 1z" fill="#74966B" />
      <path d="M230 100c-7-4-11-11-10-19 7 3 11 10 10 19z" fill="#74966B" />
      <path d="M232 85c6-5 12-6 17-4-3 6-9 8-17 4z" fill="#74966B" />
      <path d="M234 72c-2-6 0-12 4-15 2 5 0 11-4 15z" fill="#74966B" />
    </g>

    <path className="gc-star" d="M62 40l1.6 4.2 4.2 1.6-4.2 1.6L62 51.6l-1.6-4.2-4.2-1.6 4.2-1.6z" fill="#E3A234" />
    <path className="gc-star [animation-delay:1.3s]" d="M212 30l1.2 3.1 3.1 1.2-3.1 1.2-1.2 3.1-1.2-3.1-3.1-1.2 3.1-1.2z" fill="#E3A234" />
    <path className="gc-star [animation-delay:2.4s]" d="M46 104l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#E3A234" />
  </svg>;
}

/** The dashboard's primary study action: same route as before (/study/:courseId), new emphasis. */
export function StudyBookFeature({ courseId, courseTitle, upNext }: { courseId: string; courseTitle: string; upNext?: string }) {
  return (
    <section className="gc-feature" aria-labelledby="study-feature-heading" data-testid="section-study-feature">
      <GoldenWaves />
      <div className="relative z-10 min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#99501D]">Your learning space</p>
        <h2 id="study-feature-heading" className="mt-1.5 font-display text-2xl font-bold leading-tight text-[#20245E] sm:text-[28px]">Your next chapter awaits.</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[#555775]">
          <span className="font-semibold text-[#20245E]">{courseTitle}</span>
          {upNext && <><span aria-hidden> · </span><span>Up next: {upNext}</span></>}
        </p>
        <Link href={`/study/${courseId}`} className="gc-btn mt-4" data-testid="button-progress-study">
          <BookOpen className="gc-btn-book h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
          Open study book
          <ArrowRight className="gc-arrow h-4 w-4" strokeWidth={2} aria-hidden />
        </Link>
      </div>
      <ChapterArt />
    </section>
  );
}
