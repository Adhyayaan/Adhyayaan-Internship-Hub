/* Decorative artwork for the mentorship details drawer. Hidden from assistive tech; motion lives in index.css (.ml-*). */

/** Three crossing orbits inside an outer ring, with golden nodes and two small stars. */
export function OrbitArt({ className = '' }: { className?: string }) {
  return <svg viewBox="0 0 200 200" className={className} fill="none" aria-hidden="true" focusable="false">
    <g className="ml-orbit" stroke="#FFCE70" strokeWidth="0.9">
      <circle cx="100" cy="100" r="92" />
      <ellipse cx="100" cy="100" rx="88" ry="32" />
      <ellipse cx="100" cy="100" rx="88" ry="32" transform="rotate(60 100 100)" />
      <ellipse cx="100" cy="100" rx="88" ry="32" transform="rotate(120 100 100)" />
      <g fill="#FFCE70" stroke="none">
        <circle className="ml-node" cx="188" cy="100" r="2.6" />
        <circle className="ml-node [animation-delay:1.2s]" cx="56" cy="23.8" r="2.2" />
        <circle className="ml-node [animation-delay:2.4s]" cx="56" cy="176.2" r="2.4" />
        <circle cx="100" cy="8" r="1.6" />
      </g>
    </g>
    <path d="M150 34l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6z" fill="#FFCE70" />
    <path d="M36 128l1.1 3 3 1.1-3 1.1-1.1 3-1.1-3-3-1.1 3-1.1z" fill="#FFCE70" />
  </svg>;
}

/** Ivory calendar with binding rings, date markers and a navy clock; floats gently above a soft shadow. */
export function CalendarArt({ className = '' }: { className?: string }) {
  const dates = [0, 1, 2, 3].flatMap((col) => [0, 1, 2].map((row) => ({ x: 56 + col * 13, y: 45 + row * 10, key: `${col}-${row}` })));
  return <svg viewBox="0 0 160 112" className={className} fill="none" aria-hidden="true" focusable="false">
    <ellipse className="ml-ground" cx="80" cy="101" rx="40" ry="4" fill="#E6DDCA" />
    <circle cx="30" cy="34" r="3" fill="#E1E5F6" />
    <circle cx="134" cy="26" r="2.4" fill="#E5EEE8" />
    <circle cx="24" cy="78" r="2" fill="#F7E4D8" />
    <path className="ml-star" d="M126 50l1.3 3.4 3.4 1.3-3.4 1.3-1.3 3.4-1.3-3.4-3.4-1.3 3.4-1.3z" fill="#FFCE70" />
    <path className="ml-star [animation-delay:1.1s]" d="M38 52l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#FFCE70" />
    <path className="ml-star [animation-delay:2.2s]" d="M114 14l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="#FFCE70" />
    <g className="ml-float">
      <rect x="48" y="22" width="64" height="62" rx="9" fill="#FFFDF9" stroke="#C4B899" strokeWidth="1.5" />
      <path d="M48 37h64" stroke="#E0D7C3" strokeWidth="1.5" />
      <rect x="62" y="16" width="4.5" height="12" rx="2.25" fill="#FFFDF9" stroke="#C4B899" strokeWidth="1.5" />
      <rect x="93.5" y="16" width="4.5" height="12" rx="2.25" fill="#FFFDF9" stroke="#C4B899" strokeWidth="1.5" />
      {dates.map(({ x, y, key }) => <rect key={key} x={x} y={y} width="8" height="5" rx="1.6" fill={key === '2-1' ? '#FFCE70' : '#E0D7C3'} />)}
      <circle cx="109" cy="78" r="15" fill="#20245E" stroke="#F5F1E8" strokeWidth="3" />
      <circle cx="109" cy="78" r="1.6" fill="#FFCE70" />
      <line className="ml-hand-slow" x1="109" y1="78" x2="109" y2="71" stroke="#FFCE70" strokeWidth="1.8" strokeLinecap="round" />
      <line className="ml-hand" x1="109" y1="78" x2="109" y2="67.5" stroke="#FFCE70" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  </svg>;
}
