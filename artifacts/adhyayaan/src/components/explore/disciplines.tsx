import { useId, type CSSProperties } from 'react';
import { BarChart3, BookOpen, Calculator, Compass, FlaskConical, Globe2, HeartPulse, Landmark, MessagesSquare, Users, type LucideIcon } from 'lucide-react';

/**
 * Central visual configuration for internship disciplines. Keys are the catalogue's `category`
 * values; anything unknown falls back to a neutral navy treatment. `label` is a darker step of the
 * icon colour so small uppercase text stays above 4.5:1 on the pastel background.
 */
export type DisciplineKey = 'tech' | 'education' | 'business' | 'environment' | 'arts' | 'languages' | 'health' | 'science' | 'social' | 'other';

export type DisciplineTheme = {
  key: DisciplineKey;
  bg: string;
  icon: string;
  orbit: string;
  accent: string;
  label: string;
  short: string;
  NavIcon: LucideIcon;
};

const THEMES: Record<DisciplineKey, DisciplineTheme> = {
  tech: { key: 'tech', bg: '#F0F5F2', icon: '#35796A', orbit: '#B5D3C4', accent: '#FFCE70', label: '#2B6155', short: 'Technology', NavIcon: BarChart3 },
  education: { key: 'education', bg: '#EFEDF8', icon: '#454D98', orbit: '#C4C7E8', accent: '#FFCE70', label: '#3A4185', short: 'Education', NavIcon: BookOpen },
  business: { key: 'business', bg: '#FAF1DF', icon: '#B38736', orbit: '#E6CEA0', accent: '#20245E', label: '#7A5A1E', short: 'Business', NavIcon: Calculator },
  environment: { key: 'environment', bg: '#EAF2F5', icon: '#437E91', orbit: '#B9D7DF', accent: '#FFCE70', label: '#2F6475', short: 'Environment', NavIcon: Globe2 },
  arts: { key: 'arts', bg: '#F8EAE3', icon: '#B75D43', orbit: '#E5C2B0', accent: '#FFCE70', label: '#8E432E', short: 'Arts & Heritage', NavIcon: Landmark },
  languages: { key: 'languages', bg: '#E9F1EC', icon: '#34796A', orbit: '#BED8CA', accent: '#E8B45A', label: '#2B6155', short: 'Languages', NavIcon: MessagesSquare },
  health: { key: 'health', bg: '#F8E9EA', icon: '#B85E6B', orbit: '#E6BEC6', accent: '#FFCE70', label: '#8E3F4B', short: 'Health', NavIcon: HeartPulse },
  science: { key: 'science', bg: '#EAF0F9', icon: '#4B6BA5', orbit: '#BDCCE7', accent: '#E8B45A', label: '#3B5689', short: 'Science', NavIcon: FlaskConical },
  social: { key: 'social', bg: '#FAEFDA', icon: '#A57B35', orbit: '#E6CF9E', accent: '#20245E', label: '#73541E', short: 'Social Sciences', NavIcon: Users },
  other: { key: 'other', bg: '#EFEFF5', icon: '#20245E', orbit: '#C9CBE0', accent: '#FFCE70', label: '#20245E', short: 'Other', NavIcon: Compass },
};

const BY_CATEGORY: Record<string, DisciplineKey> = {
  'technology & data': 'tech',
  education: 'education',
  'business & finance': 'business',
  'environment & geography': 'environment',
  'arts & heritage': 'arts',
  'languages & communication': 'languages',
  'health & wellbeing': 'health',
  'science & laboratory': 'science',
  'social sciences': 'social',
};

export function themeFor(category: string): DisciplineTheme {
  return THEMES[BY_CATEGORY[category.trim().toLowerCase()] ?? 'other'];
}

/* ---------- Custom discipline glyphs (48×48, 2.25 stroke). Parts marked mm-d* animate on card hover. ---------- */

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.25, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Glyph({ k }: { k: DisciplineKey }) {
  switch (k) {
    case 'tech':
      return <>
        <path {...stroke} d="M9 39h30" />
        <rect className="mm-d-bar" x="12" y="28" width="5.5" height="11" rx="1.5" fill="currentColor" />
        <rect className="mm-d-bar mm-d-bar2" x="21.25" y="21" width="5.5" height="18" rx="1.5" fill="currentColor" />
        <rect className="mm-d-bar mm-d-bar3" x="30.5" y="14" width="5.5" height="25" rx="1.5" fill="currentColor" opacity=".55" />
        <path {...stroke} strokeWidth={1.75} d="M13 21l9-6 7 3 8-7" opacity=".7" />
      </>;
    case 'education':
      return <>
        <path {...stroke} d="M24 15c-4-3-10-4-15-3v24c5-1 11 0 15 3" />
        <path {...stroke} className="mm-d-page" d="M24 15c4-3 10-4 15-3v24c-5-1-11 0-15 3" />
        <path {...stroke} d="M24 15v24" />
        <path className="mm-d-ribbon" d="M31 12v9l2.5-2 2.5 2v-9.6" fill="currentColor" opacity=".55" />
      </>;
    case 'business':
      return <>
        <rect {...stroke} x="12" y="8" width="24" height="32" rx="4" />
        <rect x="16" y="12.5" width="16" height="7" rx="1.5" fill="currentColor" opacity=".25" />
        <rect className="mm-d-screen" x="18" y="15" width="9" height="2" rx="1" fill="currentColor" />
        {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={18 + c * 6} cy={25 + r * 5.5} r="1.6" fill="currentColor" />))}
      </>;
    case 'environment':
      return <>
        <circle {...stroke} cx="24" cy="24" r="15" />
        <path {...stroke} d="M9.5 24h29" opacity=".7" />
        <g className="mm-d-spin"><ellipse {...stroke} cx="24" cy="24" rx="6.5" ry="15" /></g>
        <path className="mm-d-pin" d="M35 8.5c-2.6 0-4.5 1.9-4.5 4.4 0 3 4.5 7.1 4.5 7.1s4.5-4.1 4.5-7.1c0-2.5-1.9-4.4-4.5-4.4z" fill="currentColor" opacity=".6" />
      </>;
    case 'arts':
      return <>
        <path {...stroke} d="M8 18l16-9 16 9z" />
        <path {...stroke} d="M10 39h28M12 35h24" />
        <path {...stroke} className="mm-d-col" d="M14 21v11M21.5 21v11M26.5 21v11M34 21v11" />
        <circle className="mm-d-sun" cx="24" cy="14.5" r="1.8" fill="currentColor" />
      </>;
    case 'languages':
      return <>
        <path {...stroke} d="M9 11h22a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H19l-6 5v-5H9a3 3 0 0 1-3-3V14a3 3 0 0 1 3-3z" />
        <path {...stroke} d="M12 18h14M12 23h9" opacity=".7" />
        <path className="mm-d-bubble" d="M30 32h8a3 3 0 0 0 3-3v-6a3 3 0 0 0-3-3h-1v6a5 5 0 0 1-5 5h-2z" fill="currentColor" opacity=".55" />
      </>;
    case 'health':
      return <>
        <path {...stroke} d="M24 39S9 30 9 19a7.5 7.5 0 0 1 15-2 7.5 7.5 0 0 1 15 2c0 11-15 20-15 20z" />
        <path {...stroke} className="mm-d-pulse" pathLength={1} d="M12 25h6l3-6 4 11 3-5h8" />
      </>;
    case 'science':
      return <>
        <path {...stroke} d="M19 8h10M21 8v11L11 36a3 3 0 0 0 2.6 4.5h20.8A3 3 0 0 0 37 36L27 19V8" />
        <path d="M15.5 31h17l2.6 4.6a1.6 1.6 0 0 1-1.4 2.4H14.3a1.6 1.6 0 0 1-1.4-2.4z" fill="currentColor" opacity=".25" />
        <circle className="mm-d-bub" cx="21" cy="33" r="1.8" fill="currentColor" />
        <circle className="mm-d-bub mm-d-bub2" cx="27" cy="29.5" r="1.4" fill="currentColor" />
      </>;
    case 'social':
      return <>
        <circle {...stroke} cx="24" cy="16" r="5" />
        <path {...stroke} d="M15 36c0-5 4-9 9-9s9 4 9 9" />
        <g className="mm-d-left"><circle {...stroke} cx="11.5" cy="21" r="3.6" opacity=".65" /><path {...stroke} d="M5 35c0-3.6 2.8-6.5 6.5-6.5" opacity=".65" /></g>
        <g className="mm-d-right"><circle {...stroke} cx="36.5" cy="21" r="3.6" opacity=".65" /><path {...stroke} d="M43 35c0-3.6-2.8-6.5-6.5-6.5" opacity=".65" /></g>
      </>;
    default:
      return <>
        <circle {...stroke} cx="24" cy="24" r="15" />
        <path className="mm-d-spin" d="M29.5 18.5l-3.6 7.4-7.4 3.6 3.6-7.4z" fill="currentColor" />
      </>;
  }
}

export function DisciplineGlyph({ k, className }: { k: DisciplineKey; className?: string }) {
  return <svg viewBox="0 0 48 48" className={className} aria-hidden focusable="false"><Glyph k={k} /></svg>;
}

/**
 * The pastel artwork: soft circles, two thin orbital ellipses with accent dots, and the glyph in a
 * rounded tile. Nothing moves until the parent `.mm-card` is hovered or focused.
 */
export function DisciplineArtwork({ theme, size = 'card' }: { theme: DisciplineTheme; size?: 'card' | 'mini' }) {
  const clip = `mm-clip-${useId().replace(/:/g, '')}`;
  const mini = size === 'mini';
  const vars = { '--mm-bg': theme.bg, '--mm-icon': theme.icon, '--mm-orbit': theme.orbit, '--mm-accent': theme.accent } as CSSProperties;
  return (
    <div className="mm-art absolute inset-0 overflow-hidden" style={vars} aria-hidden>
      <svg viewBox={mini ? '0 0 120 120' : '0 0 320 150'} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" focusable="false">
        <defs><clipPath id={clip}><rect width="100%" height="100%" /></clipPath></defs>
        <g clipPath={`url(#${clip})`}>
          {mini ? <>
            <circle cx="60" cy="60" r="46" fill="#fff" opacity=".45" />
            <g className="mm-orbit"><ellipse cx="60" cy="60" rx="52" ry="20" fill="none" stroke={theme.orbit} strokeWidth="1.25" transform="rotate(-20 60 60)" /></g>
          </> : <>
            <circle cx="160" cy="75" r="62" fill="#fff" opacity=".42" />
            <circle cx="160" cy="75" r="40" fill="#fff" opacity=".35" />
            <circle cx="282" cy="132" r="46" fill={theme.orbit} opacity=".25" />
            <g className="mm-orbit">
              <ellipse cx="160" cy="75" rx="124" ry="38" fill="none" stroke={theme.orbit} strokeWidth="1.25" transform="rotate(-14 160 75)" />
              <ellipse cx="160" cy="75" rx="84" ry="56" fill="none" stroke={theme.orbit} strokeWidth="1" strokeDasharray="2 5" transform="rotate(24 160 75)" />
            </g>
            <g className="mm-orbit-dots">
              <circle cx="40" cy="104" r="4" fill={theme.accent} />
              <circle cx="278" cy="46" r="3" fill={theme.icon} opacity=".55" />
              <circle cx="228" cy="128" r="2.5" fill={theme.accent} />
            </g>
            <circle cx="64" cy="30" r="2" fill={theme.icon} opacity=".35" />
            <circle cx="250" cy="22" r="1.6" fill={theme.icon} opacity=".3" />
          </>}
        </g>
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className={`mm-tile grid place-items-center border border-white/80 bg-white/75 ${mini ? 'h-11 w-11 rounded-xl' : 'h-16 w-16 rounded-2xl'}`} style={{ color: theme.icon }}>
          <DisciplineGlyph k={theme.key} className={mini ? 'h-7 w-7' : 'h-10 w-10'} />
        </span>
      </div>
    </div>
  );
}
