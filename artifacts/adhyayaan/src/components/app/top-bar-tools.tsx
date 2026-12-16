import { type ReactNode, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { Bell, BellRing, Check, CheckCheck, ChevronRight, Clock3, RefreshCw, Settings2 } from 'lucide-react';
import {
  getListNotificationsQueryKey,
  useListNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
} from '@workspace/api-client-react';
import type { NotificationList } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
  const items = inbox.data?.items ?? [];
  const unreadItems = items.filter((item) => !item.readAt).slice(0, 3);
  const readItems = items.filter((item) => !!item.readAt).slice(0, 3);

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

  const renderItems = (list: typeof items) => list.map((item) => {
    const unread = !item.readAt;
    const content = (
      <span className="flex min-w-0 flex-1 items-start gap-3 text-left">
        <span className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full ${unread ? 'bg-accent/10 text-accent' : 'bg-secondary text-primary'}`} aria-hidden="true">
          {unread ? <BellRing className="h-[17px] w-[17px]" /> : <Bell className="h-[17px] w-[17px]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={`min-w-0 break-words text-[13px] leading-5 ${unread ? 'font-bold text-primary' : 'font-semibold text-foreground'}`}>{item.title}</span>
            <time dateTime={item.createdAt} className="shrink-0 pt-0.5 text-[11px] leading-4 text-muted-foreground">{relativeTime(item.createdAt)}</time>
          </span>
          <span className="mt-1 block whitespace-pre-wrap break-words text-xs leading-[1.2rem] text-muted-foreground">{item.body}</span>
          {unread && <span className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-accent"><span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />New</span>}
        </span>
      </span>
    );

    return (
      <li key={item.id} data-testid={`item-topbar-notification-${item.id}`} className={`group relative flex min-w-0 items-start gap-1 px-3 py-3 transition-colors sm:px-4 ${unread ? 'bg-secondary/35 hover:bg-secondary/60' : 'hover:bg-secondary/45'}`}>
        {!item.readAt && <span className="absolute bottom-3 left-0 top-3 w-[3px] rounded-r bg-accent" aria-hidden="true" />}
        {item.href ? (
          <Link
            href={item.href}
            onClick={() => { if (unread) markOne(item.id); setOpen(false); }}
            aria-label={`${item.title}${unread ? ', unread' : ''}. Open update`}
            data-testid={`link-topbar-notification-${item.id}`}
            className="flex min-w-0 flex-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {content}
          </Link>
        ) : <div className="min-w-0 flex-1">{content}</div>}
        {unread && <button
          type="button"
          aria-label={`Mark ${item.title} as read`}
          title="Mark as read"
          data-testid={`button-mark-topbar-notification-${item.id}`}
          disabled={markRead.isPending}
          onClick={() => markOne(item.id)}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted-foreground opacity-100 transition-colors hover:bg-card hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
        </button>}
      </li>
    );
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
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
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        collisionPadding={8}
        aria-label="Notifications"
        data-testid="panel-topbar-notifications"
        className="flex max-h-[min(76dvh,36rem)] w-[min(25rem,calc(100vw-1rem))] flex-col gap-0 overflow-hidden rounded-2xl border-border bg-card p-0 text-foreground shadow-[0_18px_52px_-24px_hsl(var(--primary)/.36)]"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground" aria-hidden="true"><Bell className="h-4 w-4" /></span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold leading-5">Notifications</h2>
              <p className="mt-0.5 text-xs text-muted-foreground" aria-live="polite">{count} unread updates</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Mark all notifications as read"
              title="Mark all as read"
              data-testid="button-mark-all-topbar-notifications-read"
              disabled={!count || markAllRead.isPending || inbox.isLoading || inbox.isError}
              onClick={() => {
                setActionError('');
                markAllRead.mutate(undefined, {
                  onSuccess: () => patchRead(),
                  onError: (error) => setActionError(errMsg(error)),
                });
              }}
              className="h-10 min-w-10 gap-1.5 px-2 text-primary"
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              <span className="hidden min-[370px]:inline">{markAllRead.isPending ? 'Updating…' : 'Mark all read'}</span>
              <span className="sr-only min-[370px]:hidden">{markAllRead.isPending ? 'Updating notifications' : 'Mark all as read'}</span>
            </Button>
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              aria-label="Notification preferences"
              title="Notification preferences"
              data-testid="link-notification-preferences"
              className="grid h-10 w-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Settings2 className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {actionError && <p role="alert" className="mx-3 mt-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive sm:mx-4">{actionError}</p>}
          {inbox.isLoading ? (
            <div aria-label="Loading notifications" role="status" className="space-y-2 py-3">
              {[0, 1, 2].map((item) => <div key={item} className="flex gap-3 px-4 py-2"><div className="h-10 w-10 animate-pulse rounded-full bg-muted" /><div className="flex-1 space-y-2 py-1"><div className="h-3.5 w-2/3 animate-pulse rounded bg-muted" /><div className="h-3 w-full animate-pulse rounded bg-muted" /></div></div>)}
              <span className="sr-only">Loading your recent notifications.</span>
            </div>
          ) : inbox.isError ? (
            <div className="px-4 py-8 text-center">
              <p className="font-semibold">We could not load your updates.</p>
              <p className="mt-1 text-sm text-muted-foreground">Try again in a moment.</p>
              <Button type="button" variant="outline" className="mt-4 min-h-11 gap-2" data-testid="button-retry-topbar-notifications" onClick={() => void inbox.refetch()}><RefreshCw className="h-4 w-4" /> Try again</Button>
            </div>
          ) : items.length ? (
            <>
              {unreadItems.length > 0 && <section aria-label="New notifications">
                <h3 className="px-4 pb-1 pt-3 text-xs font-bold text-muted-foreground">New</h3>
                <ol aria-label="Unread notifications">{renderItems(unreadItems)}</ol>
              </section>}
              {readItems.length > 0 && <section aria-label="Earlier notifications">
                {unreadItems.length > 0 && <h3 className="border-t border-border px-4 pb-1 pt-3 text-xs font-bold text-muted-foreground">Earlier</h3>}
                <ol aria-label="Earlier notifications">{renderItems(readItems)}</ol>
              </section>}
              {!unreadItems.length && !readItems.length && <p className="px-4 py-8 text-center text-sm text-muted-foreground">No recent updates.</p>}
            </>
          ) : (
            <div className="px-5 py-9 text-center">
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-secondary text-primary"><Bell className="h-5 w-5" aria-hidden="true" /></span>
              <h3 className="mt-3 font-bold">Nothing new for now</h3>
              <p className="mx-auto mt-1 max-w-xs text-sm leading-5 text-muted-foreground">Updates about study books, projects and guidance will appear here.</p>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-border bg-background/70 p-2.5">
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            data-testid="link-view-all-notifications"
            className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-secondary/65 px-3 text-sm font-bold text-primary transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View all notifications <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function TopBarTools({ accountHref, initials, signInLabel = false, brand, children }: { accountHref: string; initials?: string; signInLabel?: boolean; brand?: ReactNode; children?: ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <span className="min-w-0 xl:hidden">{brand}</span>
      {children}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {user && <NotificationInbox />}
        <Link href={accountHref} aria-label={signInLabel ? 'Sign in' : 'Open account'} data-testid="link-topbar-account" className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {signInLabel ? 'Sign in' : initials}
        </Link>
      </div>
    </div>
  );
}
