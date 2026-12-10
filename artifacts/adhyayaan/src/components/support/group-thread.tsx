import { useState } from 'react';
import {
  ArrowLeft, CalendarClock, Check, FileText, Image as ImageIcon, LockKeyhole, Mic, ShieldCheck, Sparkles, Table2, UsersRound, X,
} from 'lucide-react';
import type { Enrollment, SupportGroup, SupportGroupMember, SupportGroupMessage } from '@workspace/api-client-react';
import { ActivityChart, AVATAR_TONES, Change, Fact, initials, plural, shortDate } from '@/components/support/group-list';

/**
 * The pieces of a group's chat and its info page. Everything shown is counted from the group's own messages, members and
 * files, or from the signed-in learner's own enrolment. Nothing here is illustrative.
 */

const card = 'rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_hsl(232_55%_28%/.04),0_14px_34px_-26px_hsl(232_55%_28%/.35)]';

function progressOf(enrollment: Enrollment) {
  const modules = enrollment.course.modules;
  const done = new Set(enrollment.completedModules);
  const completed = modules.filter((m) => done.has(m.id)).length;
  const current = modules.findIndex((m) => !done.has(m.id));
  return { modules, done, completed, current, percent: modules.length ? Math.round((completed / modules.length) * 100) : 0 };
}

/* ------------------------------------------------------------------ hero */

function Leaves() {
  // Decorative only: soft arches and leaf sprigs in the support greens.
  return (
    <svg viewBox="0 0 360 180" className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[40%] sm:block" preserveAspectRatio="xMaxYMax slice" aria-hidden focusable="false">
      <path d="M150 180V104a46 46 0 0 1 92 0v76Z" fill="hsl(var(--support-moss))" opacity=".10" />
      <path d="M222 180V70a60 60 0 0 1 120 0v110Z" fill="hsl(var(--support-moss))" opacity=".16" />
      <path d="M300 180V52a56 56 0 0 1 112 0v128Z" fill="hsl(var(--support-moss))" opacity=".22" />
      {[[196, 150, -24], [214, 128, -8], [290, 132, 20], [330, 96, -30], [346, 74, -6]].map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`} opacity=".5">
          <path d="M0 0C10-18 26-24 40-22 34-8 20 2 0 0Z" fill="hsl(var(--support-moss))" />
          <path d="M0 0C-12-14-12-30-4-40 6-28 8-12 0 0Z" fill="hsl(164 30% 42%)" />
        </g>
      ))}
    </svg>
  );
}

export function ThreadHero({ group, members, messageCount, enrollment }: {
  group: SupportGroup; members: number; messageCount: number; enrollment: Enrollment | undefined;
}) {
  const progress = enrollment && enrollment.course.modules.length ? progressOf(enrollment) : null;
  const next = group.insights.nextMeetingAt;
  return (
    <header className="relative overflow-hidden rounded-2xl border border-[hsl(var(--support-moss))]/15 bg-[linear-gradient(115deg,hsl(var(--support-wash))_0%,hsl(164_30%_88%)_55%,hsl(164_26%_84%)_100%)]">
      <Leaves />
      <div className="relative grid gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0 max-w-2xl">
          <p className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-card/80 px-3 py-1 text-[11px] font-bold uppercase tracking-[.12em] text-[hsl(var(--support-moss))]">
            <span className="truncate">{group.courseTitle}</span>
          </p>
          <h3 className="mt-2.5 break-words font-display text-2xl font-black leading-tight text-primary sm:text-[2rem]">{group.name}</h3>
          {group.purpose && <p className="mt-1.5 text-sm leading-relaxed text-foreground/75">{group.purpose}</p>}
          {progress && (
            <div className="mt-4 max-w-md">
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="font-semibold text-foreground/80">Your course progress · {progress.current === -1 ? 'All modules complete' : `Module ${progress.current + 1} of ${progress.modules.length}`}</span>
                <span className="font-bold tabular-nums text-primary">{progress.percent}%</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-card/80" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-label="Your course progress">
                <div className="h-full rounded-full bg-[hsl(var(--support-moss))] transition-[width] duration-500" style={{ width: `${Math.max(progress.percent, 2)}%` }} />
              </div>
            </div>
          )}
          <p className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-foreground/70">
            <span>Guide: <span className="font-semibold text-foreground">{group.guideName}</span></span>
            <span aria-hidden>·</span><span>{plural(members, 'member')}</span>
            <span aria-hidden>·</span><span>{plural(messageCount, 'message')}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-end">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[hsl(var(--support-moss))]/20 bg-card/85 px-3 py-1.5 text-xs font-semibold text-[hsl(var(--support-moss))]"><LockKeyhole className="h-3.5 w-3.5" aria-hidden />Private group</span>
          <span className="inline-flex items-center gap-2 rounded-xl bg-card/90 px-3 py-2 text-xs shadow-sm">
            <CalendarClock className="h-4 w-4 shrink-0 text-[hsl(var(--support-moss))]" aria-hidden />
            {next ? <span>Next meeting <span className="block font-bold text-primary">{shortDate(next, true)}</span></span> : <span className="text-muted-foreground">No meeting scheduled</span>}
          </span>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------- learning path */

export function LearningPathCard({ enrollment, className = "" }: { enrollment: Enrollment; className?: string }) {
  const { modules, done, current, completed } = progressOf(enrollment);
  if (!modules.length) return null;
  return (
    <section className={`${card} flex flex-col p-4 ${className}`} aria-label="Your learning path in this course">
      <h2 className="font-display font-bold text-primary">Learning path</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{completed} of {plural(modules.length, 'module')} complete</p>
      <ol className="support-scroll mt-3 max-h-80 space-y-0 overflow-y-auto pr-1">
        {modules.map((m, i) => {
          const isDone = done.has(m.id);
          const isNow = i === current;
          return (
            <li key={m.id} className="relative flex gap-3 pb-3 last:pb-0" aria-current={isNow ? 'step' : undefined}>
              {i < modules.length - 1 && <span className={`absolute left-[9px] top-5 h-[calc(100%-12px)] w-0.5 rounded-full ${isDone ? 'bg-[hsl(var(--support-moss))]' : 'bg-border'}`} aria-hidden />}
              <span className={`relative grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${isDone ? 'border-[hsl(var(--support-moss))] bg-[hsl(var(--support-moss))] text-white' : isNow ? 'border-[hsl(var(--support-moss))] bg-card' : 'border-muted-foreground/35 bg-card'}`} aria-hidden>
                {isDone ? <Check className="h-3 w-3" strokeWidth={3} /> : isNow && <span className="h-2 w-2 rounded-full bg-[hsl(var(--support-moss))]" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] text-muted-foreground">Module {i + 1}{isDone ? ' · Done' : isNow ? ' · In progress' : ''}</span>
                <span className={`block text-[13px] leading-snug ${isNow ? 'font-bold text-primary' : isDone ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{m.title}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ---------------------------------------------------------- thread bits */

/** "Active discussion" when the group has had messages in the last 14 days. */
export function ThreadStatus({ group }: { group: SupportGroup }) {
  const recent = group.insights.activity.reduce((s, n) => s + n, 0);
  return recent
    ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[hsl(var(--support-wash))] px-2.5 py-1 text-[11px] font-bold text-[hsl(var(--support-moss))]"><span className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--support-moss))]" aria-hidden />Active discussion</span>
    : <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">Quiet lately</span>;
}

const shelves = (files: SupportGroup['insights']['files']) => ([['documents', 'document'], ['datasets', 'dataset'], ['images', 'image'], ['audio', 'voice note']] as const)
  .filter(([k]) => files[k] > 0).map(([k, word]) => plural(files[k], word));

/** A short, dismissible note about what this shared space holds. */
export function SharedSpaceNote({ group }: { group: SupportGroup }) {
  const [open, setOpen] = useState(true);
  const held = shelves(group.insights.files);
  if (!open || !held.length) return null;
  return (
    <div className="flex items-center gap-3 border-b border-[hsl(var(--support-moss))]/15 bg-[hsl(var(--support-wash))]/60 px-3.5 py-2 text-xs text-foreground/80 sm:px-4">
      <Sparkles className="h-4 w-4 shrink-0 text-[hsl(var(--support-moss))]" aria-hidden />
      <p className="min-w-0 flex-1"><span className="font-bold text-[hsl(var(--support-moss))]">Shared space:</span> {held.join(' · ')} shared so far. Search to find any of them.</p>
      <button type="button" onClick={() => setOpen(false)} aria-label="Hide shared space note" className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-hide-shared-space-note"><X className="h-3.5 w-3.5" /></button>
    </div>
  );
}

/* --------------------------------------------------------------- members */

export function MembersCard({ group, members }: { group: SupportGroup; members: SupportGroupMember[] }) {
  const guideIsMember = members.some((m) => m.userId === group.guideId);
  return (
    <section className={`${card} p-4`} aria-label="Group members">
      <h2 className="flex items-center justify-between gap-2 font-display font-bold text-primary">
        <span className="flex items-center gap-2"><UsersRound className="h-4 w-4 text-[hsl(var(--support-moss))]" aria-hidden />Members</span>
        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted-foreground" aria-label={`${members.length + (guideIsMember ? 0 : 1)} people`}>{members.length + (guideIsMember ? 0 : 1)}</span>
      </h2>
      <ul className="support-scroll mt-3 max-h-72 space-y-2.5 overflow-y-auto pr-1">
        {!guideIsMember && (
          <li className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground" aria-hidden>{initials(group.guideName)}</span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{group.guideName}</span>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">Guide</span>
          </li>
        )}
        {members.map((member, i) => {
          const guide = member.userId === group.guideId;
          return (
            <li key={member.userId} className="flex min-w-0 items-center gap-2.5">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11px] font-bold ${guide ? 'bg-primary text-primary-foreground' : AVATAR_TONES[i % AVATAR_TONES.length]}`} aria-hidden>{initials(member.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{member.name}</span>
                <span className="block text-[11px] text-muted-foreground">Joined {shortDate(member.joinedAt)}</span>
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${guide ? 'bg-primary/10 text-primary' : 'bg-[hsl(var(--support-wash))] text-[hsl(var(--support-moss))]'}`}>{guide ? 'Guide' : 'Member'}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PrivacyCard() {
  return (
    <section className={`${card} flex shrink-0 gap-2.5 p-3.5`} aria-label="Group information and security">
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--support-moss))]" aria-hidden />
      <p className="text-xs leading-relaxed text-muted-foreground"><span className="font-bold text-primary">Private group.</span> Only invited members and the creating guide can read it, and only the guide can change who is in it. Files open after an access check; one-to-one mentorship messages stay separate.</p>
    </section>
  );
}

/* -------------------------------------------------------- group info page */

function fileIcon(contentType: string) {
  if (contentType.startsWith('image/')) return ImageIcon;
  if (contentType.startsWith('audio/')) return Mic;
  if (/csv|spreadsheet|excel/.test(contentType)) return Table2;
  return FileText;
}

function Stat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl bg-secondary/55 px-3 py-2.5"><dt className="text-[11px] text-muted-foreground">{label}</dt><dd className="text-xl font-black tabular-nums text-primary">{value}</dd></div>;
}

function ActivityCard({ group, className = '' }: { group: SupportGroup; className?: string }) {
  const { insights } = group;
  const recent = insights.activity.reduce((s, n) => s + n, 0);
  const files = insights.files.documents + insights.files.datasets + insights.files.images + insights.files.audio;
  return (
    <section className={`${card} p-4 sm:p-5 ${className}`} aria-label="Group activity">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-lg font-bold text-primary">Group activity</h3>
          <p className="text-sm text-muted-foreground">{recent ? `${plural(recent, 'message')} in the last 14 days` : 'No messages in the last 14 days'}</p>
        </div>
        <Change now={recent} before={insights.previousActivityTotal} />
      </div>
      <ActivityChart activity={insights.activity} />
      <dl className="mt-4 grid grid-cols-3 gap-2">
        <Stat label="Questions" value={insights.questionCount} />
        <Stat label="Meetings" value={insights.meetingCount} />
        <Stat label="Files" value={files} />
      </dl>
      <ul className="mt-4 space-y-2 text-sm">
        <Fact done>Started {shortDate(group.createdAt)} with {group.guideName}</Fact>
        <Fact done={insights.questionCount > 0}>{insights.questionCount ? `${plural(insights.questionCount, 'question')} asked` : 'No questions asked yet'}</Fact>
        <Fact done={insights.meetingCount > 0} pending={!!insights.nextMeetingAt}>{insights.nextMeetingAt ? `Next meeting on ${shortDate(insights.nextMeetingAt, true)}` : insights.meetingCount ? `${plural(insights.meetingCount, 'meeting')} held` : 'No meetings yet'}</Fact>
      </ul>
    </section>
  );
}

function FilesCard({ group, messages }: { group: SupportGroup; messages: SupportGroupMessage[] }) {
  const held = shelves(group.insights.files);
  const files = messages.filter((m) => !m.deletedAt)
    .flatMap((m) => m.attachments.filter((a) => !a.encrypted && !a.contentType.startsWith('audio/')).map((a) => ({ ...a, at: m.createdAt, by: m.senderName })))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  return (
    <section className={`${card} p-4`} aria-label="Shared files">
      <h3 className="font-display font-bold text-primary">Shared files</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{held.length ? held.join(' · ') : 'No files shared yet'}</p>
      {files.length > 0 && <ul className="mt-3 space-y-2.5">
        {files.map((f) => {
          const Icon = fileIcon(f.contentType);
          return (
            <li key={f.id} className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[hsl(var(--support-wash))] text-[hsl(var(--support-moss))]"><Icon className="h-4 w-4" aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold">{f.fileName}</span><span className="block truncate text-[11px] text-muted-foreground">{f.by} · {shortDate(f.at)}</span></span>
            </li>
          );
        })}
      </ul>}
    </section>
  );
}

/**
 * The group's info and analytics, opened from the chat's info button. It covers the chat area like a page of its
 * own; the chat stays mounted underneath so a draft or scroll position is not lost.
 */
export function GroupInfoPanel({ group, members, messages, enrollment, onClose, manage, className = '' }: {
  group: SupportGroup;
  members: SupportGroupMember[];
  messages: SupportGroupMessage[];
  enrollment: Enrollment | undefined;
  onClose: () => void;
  /** The guide's member-management form, when this person may change the member list. */
  manage?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex min-h-0 min-w-0 flex-col bg-secondary/35 ${className}`} aria-label={`${group.name}: group info and analytics`} data-testid="panel-group-info">
      <header className="flex min-h-16 shrink-0 items-center gap-2 border-b border-border bg-card px-2 sm:px-3">
        <button type="button" onClick={onClose} aria-label="Back to the chat" title="Back to the chat" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-close-group-info"><ArrowLeft className="h-5 w-5" /></button>
        <div className="min-w-0"><h2 className="font-display font-bold text-primary">Group info</h2><p className="truncate text-[11px] text-muted-foreground">Activity, files and members of {group.name}</p></div>
      </header>
      <div className="support-scroll min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
        <div className="mx-auto max-w-4xl space-y-3 sm:space-y-4">
          <ThreadHero group={group} members={members.length} messageCount={messages.length} enrollment={enrollment} />
          {/* Two independent columns, so a short card never leaves a gap beside a tall one. */}
          <div className="grid items-start gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-3 sm:space-y-4">
              <ActivityCard group={group} />
              {enrollment && <LearningPathCard enrollment={enrollment} />}
            </div>
            <div className="min-w-0 space-y-3 sm:space-y-4">
              <MembersCard group={group} members={members} />
              {manage}
              <FilesCard group={group} messages={messages} />
            </div>
          </div>
          <PrivacyCard />
        </div>
      </div>
    </section>
  );
}
