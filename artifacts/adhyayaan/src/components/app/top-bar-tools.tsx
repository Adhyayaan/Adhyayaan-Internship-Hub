import { type ReactNode, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ArrowUpRight, Bell, BellRing, BookOpen, Check, CheckCheck, Clock3, RefreshCw, Search, X } from 'lucide-react';
import {
  getListCoursesQueryKey,
  getListNotificationsQueryKey,
  useListCourses,
  useListNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
} from '@workspace/api-client-react';
import type { NotificationList } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useAuth, errMsg } from '@/lib/app';

function relativeTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const minutes = Math.floor(Math.max(0, Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(date);
}

function CourseSearch() {
  const courses = useListCourses({
    query: {
      queryKey: getListCoursesQueryKey(),
      staleTime: 60_000,
    },
  });
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const query = term.trim().toLocaleLowerCase();
    if (!query) return [];
    return (courses.data ?? []).filter((course) =>
      [course.title, course.category, course.description, ...course.disciplines]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query),
    ).slice(0, 6);
  }, [courses.data, term]);

  return (
    <div className="relative min-w-0 flex-1">
      <label className="sr-only" htmlFor="topbar-course-search">Search courses</label>
      <div className={`group flex h-[52px] min-w-0 items-center gap-2 rounded-2xl border bg-card px-2 transition-[border-color,box-shadow] focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-ring/30 ${open ? 'border-primary/50 shadow-[0_3px_0_hsl(var(--primary)/.08)]' : 'border-primary/25 shadow-[0_2px_0_hsl(var(--primary)/.06)] hover:border-primary/40'}`}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground" aria-hidden="true">
          <Search className="h-[17px] w-[17px]" />
        </span>
        <input
          id="topbar-course-search"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && !!term.trim()}
          aria-controls="topbar-course-results"
          aria-label="Search courses by title, category, description or discipline"
          value={term}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setTerm(event.target.value); setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
            if (event.key === 'ArrowDown' && matches.length) {
              event.preventDefault();
              document.getElementById('topbar-course-result-0')?.focus();
            }
          }}
          placeholder="Search courses, skills or disciplines"
          className="h-full min-w-0 flex-1 bg-transparent px-1 text-[15px] font-medium text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground"
          autoComplete="off"
          data-testid="input-topbar-course-search"
        />
        <span className="hidden shrink-0 items-center rounded-lg border border-border bg-background px-2 py-1 text-[10px] font-bold tracking-[0.12em] text-muted-foreground sm:inline-flex">COURSES</span>
        {term && <button type="button" aria-label="Clear course search" data-testid="button-clear-course-search" onClick={() => { setTerm(''); setOpen(true); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="h-4 w-4" /></button>}
      </div>
      {open && !!term.trim() && (
        <>
          <button type="button" aria-label="Close course search results" data-testid="button-close-course-search-results" className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />
          <div id="topbar-course-results" role="listbox" aria-label="Course search results" className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-30 max-h-[min(60dvh,24rem)] overflow-y-auto rounded-2xl border border-border bg-card p-2 shadow-[0_18px_44px_-22px_hsl(var(--primary)/.5)]">
            <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-secondary/65 px-3">
              <span className="text-xs font-bold tracking-[0.04em] text-primary">Course matches</span>
              {!courses.isLoading && !courses.isError && <span className="text-xs tabular-nums text-muted-foreground">{matches.length ? `${matches.length} found` : 'Catalogue search'}</span>}
            </div>
            {courses.isLoading ? (
              <div role="status" className="space-y-2.5 p-3">
                <span className="sr-only">Loading course catalogue</span>
                {[0, 1, 2].map((item) => <div key={item} className="flex min-h-14 items-center gap-3 rounded-xl border border-border/70 p-2.5"><span className="h-9 w-9 animate-pulse rounded-xl bg-muted" /><span className="flex-1 space-y-2"><span className="block h-3.5 w-2/3 animate-pulse rounded bg-muted" /><span className="block h-3 w-2/5 animate-pulse rounded bg-muted" /></span></div>)}
              </div>
            ) : courses.isError ? (
              <div className="p-3 text-sm" role="alert">
                <p className="font-medium text-foreground">Courses could not be loaded.</p>
                <button type="button" data-testid="button-retry-course-search" onClick={() => void courses.refetch()} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 font-semibold text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><RefreshCw className="h-4 w-4" /> Try again</button>
              </div>
            ) : matches.length ? (
              <ul className="space-y-1">
                {matches.map((course, index) => (
                  <li key={course.id}>
                    <Link
                      id={`topbar-course-result-${index}`}
                      role="option"
                      aria-selected="false"
                      data-testid={`link-course-search-result-${course.id}`}
                      href={`/courses/${course.id}`}
                      onClick={() => { setOpen(false); setTerm(''); }}
                       className="group flex min-h-[60px] items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-primary/10 bg-background text-primary"><BookOpen className="h-4 w-4" aria-hidden="true" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-bold leading-5 text-foreground">{course.title}</span>
                        <span className="mt-1 block break-words text-xs leading-4 text-muted-foreground">{course.category}{course.disciplines.length > 0 ? ` · ${course.disciplines.slice(0, 2).join(', ')}` : ''}</span>
                      </span>
                      <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground opacity-60 transition-[transform,color] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary group-hover:opacity-100" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-3 py-7 text-center">
                <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-background text-muted-foreground"><Search className="h-4 w-4" aria-hidden="true" /></span>
                <p className="mt-2 text-sm font-semibold text-foreground">{courses.data?.length ? 'No courses match that search.' : 'No courses are available yet.'}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{courses.data?.length ? 'Try a course title, skill or discipline.' : 'Check back when the catalogue is ready.'}</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function NotificationInbox() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const inbox = useListNotifications({
    query: {
      enabled: !!user,
      queryKey: getListNotificationsQueryKey(),
      staleTime: 30_000,
      refetchOnMount: 'always',
    },
  });
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const [actionError, setActionError] = useState('');
  const [open, setOpen] = useState(false);
  const count = inbox.data?.unreadCount ?? 0;
  const recentItems = inbox.data?.items.slice(0, 5) ?? [];

  const patchRead = (id?: string) => {
    const now = new Date().toISOString();
    queryClient.setQueryData<NotificationList>(getListNotificationsQueryKey(), (old) => {
      if (!old) return old;
      const changed = old.items.filter((item) => (!id || item.id === id) && !item.readAt).length;
      return {
        items: old.items.map((item) => (!id || item.id === id) && !item.readAt ? { ...item, readAt: now } : item),
        unreadCount: Math.max(0, old.unreadCount - changed),
      };
    });
    void queryClient.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
  };

  const markOne = (id: string) => {
    setActionError('');
    markRead.mutate({ id }, {
      onSuccess: () => patchRead(id),
      onError: (error) => setActionError(errMsg(error)),
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
          aria-haspopup="dialog"
          data-testid="button-open-notifications"
          className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-card text-primary transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Bell className="h-[19px] w-[19px]" aria-hidden="true" />
          {count > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-background bg-accent px-1 text-[10px] font-bold leading-none text-accent-foreground">{count > 99 ? '99+' : count}</span>}
          <span className="sr-only">{count > 0 ? `${count} unread notifications` : 'No unread notifications'}</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[min(88dvh,44rem)] w-[calc(100vw-1rem)] max-w-xl gap-0 overflow-hidden rounded-2xl border-border bg-background p-0 sm:w-[calc(100vw-3rem)]">
        <DialogHeader className="border-b border-border px-4 pb-4 pt-5 pr-14 text-left sm:px-6 sm:pt-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <DialogTitle className="font-display text-xl font-bold text-foreground">Notifications</DialogTitle>
              <DialogDescription className="mt-1 leading-5">Updates about your learning, projects and people supporting your progress.</DialogDescription>
            </div>
            <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-primary" aria-live="polite">{count} unread</span>
          </div>
        </DialogHeader>
        <div className="max-h-[calc(88dvh-10rem)] overflow-y-auto px-3 py-3 sm:px-5">
          {actionError && <p role="alert" className="mb-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">{actionError}</p>}
          {inbox.isLoading ? (
            <div aria-label="Loading notifications" role="status" className="space-y-2.5 py-1">
              {[0, 1, 2].map((item) => <div key={item} className="flex gap-3 rounded-xl border border-border bg-card p-3"><div className="h-9 w-9 animate-pulse rounded-full bg-muted" /><div className="flex-1 space-y-2 py-1"><div className="h-3.5 w-2/3 animate-pulse rounded bg-muted" /><div className="h-3 w-full animate-pulse rounded bg-muted" /></div></div>)}
              <span className="sr-only">Loading your recent notifications.</span>
            </div>
          ) : inbox.isError ? (
            <div className="rounded-2xl border border-border bg-card px-4 py-8 text-center">
              <p className="font-semibold">We could not load your updates.</p>
              <p className="mt-1 text-sm text-muted-foreground">Try again in a moment.</p>
              <Button type="button" variant="outline" className="mt-4 min-h-11 gap-2" data-testid="button-retry-topbar-notifications" onClick={() => void inbox.refetch()}><RefreshCw className="h-4 w-4" /> Try again</Button>
            </div>
          ) : recentItems.length ? (
            <ol aria-label="Recent notifications" className="space-y-2">
              {recentItems.map((item) => {
                const unread = !item.readAt;
                const text = (
                  <span className="flex min-w-0 flex-1 gap-3 text-left">
                    <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${unread ? 'bg-accent/10 text-accent' : 'bg-muted text-muted-foreground'}`}>
                      {unread ? <BellRing className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="break-words font-semibold leading-5 text-foreground">{item.title}</span>
                        {unread && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-bold text-accent">Unread</span>}
                      </span>
                      <span className="mt-1 block whitespace-pre-wrap break-words text-sm leading-5 text-muted-foreground">{item.body}</span>
                      <span className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" /><time dateTime={item.createdAt}>{relativeTime(item.createdAt)}</time></span>
                    </span>
                  </span>
                );
                return (
                  <li key={item.id} data-testid={`item-topbar-notification-${item.id}`} className={`flex min-w-0 items-start gap-1 rounded-xl border p-3 ${unread ? 'border-accent/30 bg-card' : 'border-border bg-card/70'}`}>
                    {item.href ? <Link href={item.href} onClick={() => { if (unread) markOne(item.id); setOpen(false); }} aria-label={`${item.title}${unread ? ', unread' : ''}. Open update`} data-testid={`link-topbar-notification-${item.id}`} className="flex min-w-0 flex-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">{text}</Link> : <div className="min-w-0 flex-1">{text}</div>}
                    {unread && <button type="button" aria-label={`Mark ${item.title} as read`} title="Mark as read" data-testid={`button-mark-topbar-notification-${item.id}`} disabled={markRead.isPending} onClick={() => markOne(item.id)} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"><Check className="h-4 w-4" aria-hidden="true" /></button>}
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="rounded-2xl border border-dashed border-border bg-card/60 px-4 py-8 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-secondary text-primary"><Bell className="h-5 w-5" aria-hidden="true" /></span>
              <h3 className="mt-3 font-display text-lg font-bold">Nothing new for now</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-5 text-muted-foreground">Updates about your study books, project work and guidance will appear here.</p>
            </div>
          )}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-border bg-card/70 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <Link href="/notifications" onClick={() => setOpen(false)} data-testid="link-view-all-notifications" className="flex min-h-11 items-center justify-center rounded-xl px-3 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">View all notifications</Link>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 gap-2"
            data-testid="button-mark-all-topbar-notifications-read"
            disabled={!count || markAllRead.isPending || inbox.isLoading || inbox.isError}
            onClick={() => {
              setActionError('');
              markAllRead.mutate(undefined, {
                onSuccess: () => patchRead(),
                onError: (error) => setActionError(errMsg(error)),
              });
            }}
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {markAllRead.isPending ? 'Updating…' : 'Mark all as read'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TopBarTools({ accountHref, initials, signInLabel = false, brand }: { accountHref: string; initials?: string; signInLabel?: boolean; brand?: ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="order-1 flex w-full items-center justify-between gap-2 xl:order-2 xl:w-auto">
        <span className="min-w-0 xl:hidden">{brand}</span>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {user && <NotificationInbox />}
          <Link href={accountHref} aria-label={signInLabel ? 'Sign in' : 'Open account'} data-testid="link-topbar-account" className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {signInLabel ? 'Sign in' : initials}
          </Link>
        </div>
      </div>
      <div className="order-2 w-full xl:order-1 xl:w-auto xl:flex-1">
        <CourseSearch />
      </div>
    </div>
  );
}
