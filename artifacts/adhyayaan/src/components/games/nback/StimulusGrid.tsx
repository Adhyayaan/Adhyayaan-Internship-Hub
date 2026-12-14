export function StimulusGrid({ lit, dimmed, label }: { lit: number | null; dimmed: boolean; label: string }) {
  return (
    <div className={`nb-grid ${dimmed ? 'nb-grid-dim' : ''}`} role="img" aria-label={label} data-testid="nback-grid">
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={`nb-tile ${lit === i ? 'nb-lit' : ''} ${i === 4 ? 'nb-centre' : ''}`} data-testid={`nback-tile-${i}`} data-lit={lit === i || undefined} />
      ))}
    </div>
  );
}
