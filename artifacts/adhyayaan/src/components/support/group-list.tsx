import { useId, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { Check, Circle, LockKeyhole, MessagesSquare, Plus, RefreshCw, Search, X } from 'lucide-react';
import type { SupportGroup } from '@workspace/api-client-react';

/**
 * The Course groups sidebar (every group the person can open, like a messenger's chat list) and the small helpers
 * the group screens share. Every figure is counted from the group's own messages and files (`group.insights`).
 */

const DAY = 86_400_000;
export const groupHref = (group: SupportGroup) => `/support-groups/${encodeURIComponent(group.id)}`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
export const AVATAR_TONES = ['bg-[hsl(var(--turmeric))] text-primary', 'bg-[hsl(var(--support-moss))] text-white', 'bg-accent text-accent-foreground'];
const GROUP_TONES = ['bg-[hsl(var(--support-moss))] text-white', 'bg-primary text-primary-foreground', 'bg-[hsl(var(--turmeric))] text-primary', 'bg-[hsl(var(--ledger))] text-white'];
export function groupTone(id: string) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return GROUP_TONES[h % GROUP_TONES.length]!; }

export function shortDate(iso: string | null | undefined, withTime = false) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  return withTime ? `${date} · ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : date;
}
/** Messenger-style time for the chat list: a time today, "Yesterday", a weekday this week, then a date. */
function listTime(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === new Date(Date.now() - DAY).toDateString()) return 'Yesterday';
  if (Date.now() - d.getTime() < 6 * DAY) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return shortDate(iso);
}
const lastActive = (group: SupportGroup) => new Date(group.lastMessageAt ?? group.createdAt).getTime();
const isActive = (group: SupportGroup) => group.insights.activity.some((n) => n > 0) || Date.now() - lastActive(group) < 14 * DAY;

/* --------------------------------------------------------------- sidebar */

type GroupTab = 'all' | 'unread' | 'active';

function useGroupFilters(all: SupportGroup[]) {
  const [tab, setTab] = useState<GroupTab>('all');
  const [search, setSearch] = useState('');
  const shown = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return all
      .filter((g) => tab === 'all' || (tab === 'active' ? isActive(g) : g.unreadCount > 0))
      .filter((g) => !term || [g.name, g.courseTitle, g.purpose, g.lastMessagePreview, g.guideName].join(' ').toLocaleLowerCase().includes(term))
      .sort((a, b) => lastActive(b) - lastActive(a));
  }, [all, tab, search]);
  return { tab, setTab, search, setSearch, shown };
}

function GroupListItem({ group, selected }: { group: SupportGroup; selected: boolean }) {
  const unread = group.unreadCount > 0;
  return (
    <Link href={groupHref(group)} aria-current={selected ? 'page' : undefined} data-testid={`link-support-group-${group.id}`}
      className={`flex min-w-0 items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'bg-[hsl(var(--support-wash))]' : 'hover:bg-secondary/70'}`}>
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-sm font-black ${groupTone(group.id)}`} aria-hidden>{initials(group.name)}</span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline justify-between gap-2">
          <span className="truncate text-[15px] font-bold text-primary">{group.name}</span>
          <span className={`shrink-0 text-[11px] tabular-nums ${unread ? 'font-bold text-[hsl(var(--support-moss))]' : 'text-muted-foreground'}`}>{listTime(group.lastMessageAt ?? group.createdAt)}</span>
        </span>
        <span className="mt-0.5 flex min-w-0 items-center justify-between gap-2">
          <span className={`truncate text-[13px] ${unread ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{group.lastMessagePreview || 'No messages yet'}</span>
          {unread && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[hsl(var(--support-moss))] px-1.5 text-[10px] font-bold text-white" aria-label={`${group.unreadCount} unread`} data-testid={`status-support-group-unread-${group.id}`}>{group.unreadCount}</span>}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground/90">{group.courseTitle}</span>
      </span>
    </Link>
  );
}

export function GroupSidebar({ groups, isLoading, isError, onRetry, selectedId, canCreate, className = '' }: {
  groups: SupportGroup[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedId: string;
  canCreate: boolean;
  className?: string;
}) {
  const f = useGroupFilters(groups);
  const counts: Record<GroupTab, number> = { all: groups.length, unread: groups.filter((g) => g.unreadCount > 0).length, active: groups.filter(isActive).length };
  return (
    <aside className={`min-h-0 min-w-0 flex-col bg-card lg:border-r lg:border-border ${className}`} aria-label="Your course groups">
      <header className="space-y-3 border-b border-border px-3.5 pb-3 pt-4">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-black text-primary">Course groups</h1>
            <p className="text-xs text-muted-foreground">{isLoading ? 'Loading…' : `${plural(groups.length, 'group')} you can open`}</p>
          </div>
          {canCreate && <Link href="/guide/support" aria-label="Create a group" title="New group" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[hsl(var(--support-wash))] text-[hsl(var(--support-moss))] transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-create-support-group"><Plus className="h-5 w-5" /></Link>}
        </div>
        <label className="flex min-h-10 items-center gap-2 rounded-full bg-secondary/70 px-3.5 focus-within:ring-2 focus-within:ring-[hsl(var(--support-moss))]/20">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /><span className="sr-only">Search course groups</span>
          <input value={f.search} onChange={(e) => f.setSearch(e.target.value)} placeholder="Search groups or messages" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" data-testid="input-search-support-groups" />
          {f.search && <button type="button" onClick={() => f.setSearch('')} aria-label="Clear group search" className="grid h-7 w-7 place-items-center rounded-full hover:bg-card" data-testid="button-clear-support-group-search"><X className="h-3.5 w-3.5" /></button>}
        </label>
        <div role="tablist" aria-label="Show groups" className="flex gap-1.5">
          {(['all', 'unread', 'active'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={f.tab === t} onClick={() => f.setTab(t)} data-testid={`tab-groups-${t}`}
              className={`min-h-8 rounded-full px-3 text-[13px] font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${f.tab === t ? 'bg-[hsl(var(--support-wash))] text-[hsl(var(--support-moss))]' : 'bg-secondary/60 text-muted-foreground hover:text-primary'}`}>
              {t}{t !== 'all' && counts[t] > 0 && <span className="ml-1 tabular-nums">{counts[t]}</span>}
            </button>
          ))}
        </div>
      </header>
      <nav className="support-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5" aria-label="Choose a group conversation">
        {isLoading ? <div className="space-y-1 p-1" aria-busy="true" aria-label="Loading groups">{[0, 1, 2, 3].map((i) => <div key={i} className="flex items-center gap-3 p-2"><span className="h-12 w-12 animate-pulse rounded-full bg-secondary" /><span className="h-9 flex-1 animate-pulse rounded-lg bg-secondary/70" /></div>)}</div>
          : isError ? <div className="p-4 text-sm text-muted-foreground"><p>Groups did not load.</p><button type="button" onClick={onRetry} className="mt-2 min-h-9 font-bold text-primary underline underline-offset-4" data-testid="button-retry-group-list">Try again</button></div>
            : !groups.length ? <div className="p-5 text-center text-sm leading-relaxed text-muted-foreground"><MessagesSquare className="mx-auto h-7 w-7 text-[hsl(var(--support-moss))]" /><p className="mt-2 font-bold text-primary">No groups yet</p><p className="mt-1">A guide will invite you to a course group when there is a shared reason to work together.</p>{canCreate && <Link href="/guide/support" className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground">Create a group</Link>}</div>
              : f.shown.length ? f.shown.map((group) => <GroupListItem key={group.id} group={group} selected={group.id === selectedId} />)
                : <p className="p-4 text-center text-sm text-muted-foreground">{f.search ? 'No groups match that search.' : f.tab === 'unread' ? 'You are all caught up.' : 'No groups with recent activity.'}</p>}
      </nav>
    </aside>
  );
}

/** Shown beside the sidebar on wide screens before a group is chosen. */
export function NoGroupSelected({ className = '' }: { className?: string }) {
  return (
    <div className={`chat-wallpaper min-h-0 place-items-center p-8 text-center ${className}`}>
      <div className="max-w-sm">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-card text-[hsl(var(--support-moss))] shadow-sm"><MessagesSquare className="h-7 w-7" /></span>
        <h2 className="mt-4 font-display text-xl font-black text-primary">Choose a group</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">Pick a course group on the left to read and reply. Open the group's info to see its activity, files and members.</p>
        <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground"><LockKeyhole className="h-3.5 w-3.5" aria-hidden />Only invited members and the guide can read a group.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- activity chart */

/** Smooth path through the points (Catmull-Rom converted to cubic Béziers). */
function smooth(points: [number, number][]) {
  return points.map(([x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const p0 = points[i - 2] ?? points[i - 1]!; const p1 = points[i - 1]!; const p2 = points[i]!; const p3 = points[i + 1] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    return `C${c1[0]!.toFixed(1)},${c1[1]!.toFixed(1)} ${c2[0]!.toFixed(1)},${c2[1]!.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
  }).join('');
}

export function ActivityChart({ activity }: { activity: number[] }) {
  const gradient = useId();
  const [hover, setHover] = useState<number | null>(null);
  const W = 420, H = 130, padX = 6, top = 14, bottom = 10;
  const max = Math.max(1, ...activity);
  const step = (W - padX * 2) / (activity.length - 1);
  const pts = activity.map((n, i) => [padX + i * step, top + (1 - n / max) * (H - top - bottom)] as [number, number]);
  const line = smooth(pts);
  const day = (i: number) => new Date(Date.now() - (activity.length - 1 - i) * DAY).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    setHover(Math.max(0, Math.min(activity.length - 1, Math.round((x - padX) / step))));
  };
  const h = hover === null ? null : pts[hover]!;
  return (
    <figure className="relative mt-3 min-w-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full touch-none" preserveAspectRatio="none" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`Messages per day for the last ${activity.length} days, from ${day(0)} to today`}>
        <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="hsl(var(--support-moss))" stopOpacity=".2" /><stop offset="1" stopColor="hsl(var(--support-moss))" stopOpacity="0" /></linearGradient></defs>
        <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke="hsl(var(--border))" vectorEffect="non-scaling-stroke" />
        <path d={`${line}L${pts.at(-1)![0]},${H - bottom}L${pts[0]![0]},${H - bottom}Z`} fill={`url(#${gradient})`} />
        <path d={line} fill="none" stroke="hsl(var(--support-moss))" strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {h && <line x1={h[0]} x2={h[0]} y1={top - 6} y2={H - bottom} stroke="hsl(var(--support-moss))" strokeOpacity=".35" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
      </svg>
      {h && hover !== null && (
        <span className="pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground shadow-md"
          style={{ left: `${(h[0] / W) * 100}%`, top: `${(h[1] / H) * 100}%`, marginTop: -6 }}>
          {day(hover)}: {plural(activity[hover]!, 'message')}
        </span>
      )}
      {h && <span className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-[hsl(var(--support-moss))]" style={{ left: `${(h[0] / W) * 100}%`, top: `${(h[1] / H) * 100}%` }} aria-hidden />}
      <figcaption className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{day(0)}</span><span>Today</span></figcaption>
      <table className="sr-only"><caption>Messages per day</caption><tbody>{activity.map((n, i) => <tr key={i}><th scope="row">{day(i)}</th><td>{n}</td></tr>)}</tbody></table>
    </figure>
  );
}

export function Change({ now, before }: { now: number; before: number }) {
  if (!now && !before) return null;
  if (!before) return <span className="text-sm font-bold text-[hsl(var(--support-moss))]">New activity</span>;
  if (!now) return <span className="text-sm font-semibold text-muted-foreground" title={`${before} messages in the 14 days before`}>Quiet lately</span>;
  const pct = Math.round(((now - before) / before) * 100);
  return (
    <span className={`text-2xl font-black tabular-nums ${pct >= 0 ? 'text-primary' : 'text-muted-foreground'}`} title={`${now} messages in the last 14 days, ${before} in the 14 days before`}>
      {pct > 0 ? '+' : ''}{pct}%<span className="sr-only"> compared with the previous 14 days</span>
    </span>
  );
}

export function Fact({ done, pending, children }: { done: boolean; pending?: boolean; children: React.ReactNode }) {
  const Icon = pending ? RefreshCw : done ? Check : Circle;
  return <li className="flex items-start gap-2.5"><Icon className={`mt-0.5 h-4 w-4 shrink-0 ${done || pending ? 'text-[hsl(var(--support-moss))]' : 'text-muted-foreground/60'}`} aria-hidden /><span className={done || pending ? 'text-foreground' : 'text-muted-foreground'}>{children}</span></li>;
}
