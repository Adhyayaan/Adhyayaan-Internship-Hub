import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { BellRing, Briefcase, Bell, BookOpen, Check, CheckCheck, Clock3, Mail, Megaphone, RefreshCw, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  getGetNotificationPreferencesQueryKey,
  getListNotificationsQueryKey,
  useCreateNotificationAnnouncement,
  useGetNotificationPreferences,
  useListNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useUpdateNotificationPreferences,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useAuth, useTitle, errMsg } from '@/lib/app';
import { NOTIFICATION_GROUPS, notificationGroup, type NotificationGroup } from '@/lib/notification-groups';

const GROUP_ICON: Record<NotificationGroup, LucideIcon> = { learning: BookOpen, community: Users, career: Briefcase, account: ShieldCheck, updates: Megaphone };
const GROUP_TONE: Record<NotificationGroup, string> = { learning: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]', community: 'bg-primary/10 text-primary', career: 'bg-[hsl(var(--turmeric)/.25)] text-primary', account: 'bg-accent/10 text-accent', updates: 'bg-muted text-muted-foreground' };

const announcementSchema = z.object({
  title: z.string().trim().min(3, 'Use at least 3 characters.').max(120, 'Keep the title under 120 characters.'),
  body: z.string().trim().min(3, 'Add a little more detail.').max(1000, 'Keep the message under 1,000 characters.'),
  href: z.string().trim().max(200, 'Keep the in-app path under 200 characters.')
    .refine((value) => !value || (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !/[\u0000-\u001f]/.test(value)), 'Enter an in-app path that begins with one slash, such as /projects.')
    .optional().or(z.literal('')),
});
type AnnouncementValues = z.infer<typeof announcementSchema>;

function relativeTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diff = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function InboxSkeleton() {
  return (
    <div aria-label="Loading notifications" role="status" className="space-y-3">
      {[0, 1, 2].map((item) => (
        <div key={item} className="flex gap-4 rounded-2xl border border-border bg-card p-4">
          <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-muted" />
          <div className="min-w-0 flex-1 space-y-3 py-1">
            <div className="h-4 w-2/5 animate-pulse rounded bg-muted" />
            <div className="h-3 w-full animate-pulse rounded bg-muted" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading your recent notifications.</span>
    </div>
  );
}

export default function NotificationsPage() {
  useTitle('Notifications');
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const inbox = useListNotifications();
  const preferences = useGetNotificationPreferences();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const updatePreferences = useUpdateNotificationPreferences();
  const createAnnouncement = useCreateNotificationAnnouncement();
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [view, setView] = useState<'all' | 'unread' | NotificationGroup>('all');
  const [requestingBrowserPermission, setRequestingBrowserPermission] = useState(false);
  const form = useForm<AnnouncementValues>({
    resolver: zodResolver(announcementSchema),
    defaultValues: { title: '', body: '', href: '' },
  });

  const refreshInbox = () => queryClient.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
  const refreshPreferences = () => queryClient.invalidateQueries({ queryKey: getGetNotificationPreferencesQueryKey() });
  const runAction = (action: () => void) => {
    setActionError('');
    setActionMessage('');
    action();
  };

  const submitAnnouncement = form.handleSubmit((values) => {
    setActionError('');
    setActionMessage('');
    createAnnouncement.mutate(
      { data: { title: values.title.trim(), body: values.body.trim(), ...(values.href?.trim() ? { href: values.href.trim() } : {}) } },
      {
        onSuccess: (result) => {
          setActionMessage(`Announcement sent to all accounts. ${result.createdCount.toLocaleString('en-IN')} notifications created.`);
          form.reset();
          void refreshInbox();
        },
        onError: (error) => setActionError(errMsg(error)),
      },
    );
  });

  const items = inbox.data?.items ?? [];
  const matches = (i: { readAt: string | null; type: string; href: string }) => view === 'all' || (view === 'unread' ? !i.readAt : notificationGroup(i) === view);
  // All is one list, newest first, with each item's group as a badge; the other views keep one section per group.
  const flat = view === 'all';
  const sections = flat
    ? [{ key: 'updates' as NotificationGroup, label: 'All updates', hint: '', items: [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }]
    : NOTIFICATION_GROUPS
      .map((g) => ({ ...g, items: items.filter((i) => notificationGroup(i) === g.key && matches(i)) }))
      .filter((g) => g.items.length);

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <header className="relative overflow-hidden rounded-[1.6rem] bg-primary px-5 py-6 text-primary-foreground sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full border border-primary-foreground/10" />
        <div className="pointer-events-none absolute -right-1 -top-3 h-28 w-28 rounded-full border border-primary-foreground/10" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-primary-foreground/75">
              <Bell className="h-4 w-4" aria-hidden="true" /> Your workspace, in the loop
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Notifications</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-primary-foreground/80 sm:text-base">
              Important updates about your learning, projects and people supporting your progress.
            </p>
          </div>
          <div className="flex items-center gap-3 self-start rounded-2xl border border-primary-foreground/15 bg-primary-foreground/10 px-4 py-3 sm:self-auto">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-2xl font-bold leading-none tabular-nums" data-testid="text-unread-count">
                {inbox.data?.unreadCount ?? '—'}
              </span>
              <span className="mt-1 block text-xs text-primary-foreground/75">unread updates</span>
            </span>
          </div>
        </div>
      </header>

      <section aria-labelledby="recent-heading" className="min-w-0">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">Your activity</p>
            <h2 id="recent-heading" className="mt-1 font-display text-2xl font-bold">Recent updates</h2>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={!inbox.data?.unreadCount || markAllRead.isPending}
            onClick={() => runAction(() => markAllRead.mutate(undefined, {
              onSuccess: (result) => {
                setActionMessage(result.updatedCount ? `${result.updatedCount} updates marked as read.` : 'You are all caught up.');
                void refreshInbox();
              },
              onError: (error) => setActionError(errMsg(error)),
            }))}
            data-testid="button-mark-all-read"
            className="min-h-11 gap-2"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {markAllRead.isPending ? 'Updating…' : 'Mark all as read'}
          </Button>
        </div>

        {actionError && <p role="alert" className="mb-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive" data-testid="status-notification-error">{actionError}</p>}
        {actionMessage && <p role="status" className="mb-3 rounded-xl border border-[hsl(var(--ledger)/.25)] bg-[hsl(var(--ledger)/.08)] px-4 py-3 text-sm text-foreground" data-testid="status-notification-success">{actionMessage}</p>}

        {inbox.isLoading ? <InboxSkeleton /> : inbox.isError ? (
          <div className="rounded-2xl border border-border bg-card px-5 py-8 text-center">
            <p className="font-semibold">We could not load your updates.</p>
            <p className="mt-1 text-sm text-muted-foreground">Your notifications are still here. Try again in a moment.</p>
            <Button type="button" variant="outline" className="mt-4 min-h-11 gap-2" onClick={() => void inbox.refetch()} data-testid="button-retry-notifications">
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
            </Button>
          </div>
        ) : inbox.data?.items.length ? (
          <div className="space-y-7">
            <div role="radiogroup" aria-label="Show notifications" className="flex flex-wrap gap-2">
              {[
                { id: 'all' as const, label: 'All', count: items.length },
                { id: 'unread' as const, label: 'Unread', count: items.filter((i) => !i.readAt).length },
                ...NOTIFICATION_GROUPS.map((g) => ({ id: g.key, label: g.label, count: items.filter((i) => notificationGroup(i) === g.key).length })),
              ].filter((c) => c.count || c.id === 'all' || c.id === 'unread').map((chip) => (
                <button key={chip.id} type="button" role="radio" aria-checked={view === chip.id} onClick={() => setView(chip.id)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${view === chip.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40'}`}>
                  {chip.label}<span className={`tabular-nums text-xs ${view === chip.id ? 'opacity-80' : 'text-muted-foreground'}`}>{chip.count}</span>
                </button>
              ))}
            </div>
            {sections.length === 0 ? <p className="text-sm text-muted-foreground">Nothing in this view.</p> : null}
            {sections.map((section) => {
              const Icon = GROUP_ICON[section.key];
              const unreadHere = section.items.filter((i) => !i.readAt).length;
              return (
                <section key={section.key} aria-labelledby={`group-${section.key}`} className="space-y-3" data-testid={`group-${section.key}`}>
                  {!flat && <header className="flex items-center gap-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${GROUP_TONE[section.key]}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <h3 id={`group-${section.key}`} className="font-display text-lg font-bold leading-tight">{section.label}</h3>
                      <p className="text-xs text-muted-foreground">{section.hint}</p>
                    </div>
                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">{unreadHere ? `${unreadHere} unread · ` : ''}{section.items.length}</span>
                  </header>}
            <ol className="space-y-2.5" aria-label={`${section.label} notifications`}>
            {section.items.map((item) => {
              const unread = !item.readAt;
              const group = NOTIFICATION_GROUPS.find((g) => g.key === notificationGroup(item))!;
              const content = (
                <span className="flex min-w-0 flex-1 gap-3 sm:gap-4">
                  <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${unread ? 'bg-accent/10 text-accent' : 'bg-muted text-muted-foreground'}`}>
                    {unread ? <BellRing className="h-[18px] w-[18px]" aria-hidden="true" /> : <Check className="h-[18px] w-[18px]" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold leading-5 text-foreground">{item.title}</span>
                      {flat && <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ backgroundColor: `${group.color}1f`, color: group.color }} data-testid={`badge-group-${item.id}`}>{group.label}</span>}
                      {unread && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-bold text-accent">Unread</span>}
                    </span>
                    <span className="mt-1 block whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{item.body}</span>
                    <span className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString('en-IN')}>{relativeTime(item.createdAt)}</time>
                    </span>
                  </span>
                </span>
              );
              return (
                <li key={item.id} data-testid={`item-notification-${item.id}`} className={`group flex min-w-0 items-start gap-2 rounded-2xl border px-3 py-4 transition-colors sm:gap-4 sm:px-5 ${unread ? 'border-accent/30 bg-card shadow-sm' : 'border-border bg-card/70'}`}>
                  {item.href ? (
                    <Link
                      href={item.href}
                      onClick={() => {
                        if (unread) markRead.mutate({ id: item.id }, { onSuccess: () => void refreshInbox() });
                      }}
                      data-testid={`link-notification-${item.id}`}
                      aria-label={`${item.title}${unread ? ', unread' : ''}. Open update`}
                      className="flex min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {content}
                    </Link>
                  ) : <div className="min-w-0 flex-1">{content}</div>}
                  {unread && (
                    <button
                      type="button"
                      aria-label={`Mark ${item.title} as read`}
                      title="Mark as read"
                      disabled={markRead.isPending}
                      onClick={() => runAction(() => markRead.mutate({ id: item.id }, {
                        onSuccess: () => {
                          setActionMessage('Update marked as read.');
                          void refreshInbox();
                        },
                        onError: (error) => setActionError(errMsg(error)),
                      }))}
                      data-testid={`button-mark-read-${item.id}`}
                      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
            </ol>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card/60 px-5 py-10 text-center sm:py-14" data-testid="empty-notifications">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-primary">
              <Bell className="h-6 w-6" aria-hidden="true" />
            </span>
            <h3 className="mt-4 font-display text-xl font-bold">Nothing new for now</h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Updates about your study books, project work and guidance will appear here when they are ready.
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="preferences-heading" className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="preferences-heading" className="font-display text-lg font-bold">Browser notifications</h2>
              <p className="mt-1 max-w-xl text-sm leading-5 text-muted-foreground">Choose whether Adhyayaan may send notification alerts in this browser.</p>
            </div>
          </div>
          <div className="flex min-h-11 items-center justify-between gap-4 sm:justify-end">
            <span className="text-sm font-medium">{preferences.data?.browserNotificationsEnabled ? 'On' : 'Off'}</span>
            <Switch
              checked={preferences.data?.browserNotificationsEnabled ?? false}
              disabled={preferences.isLoading || preferences.isError || updatePreferences.isPending || requestingBrowserPermission}
              onCheckedChange={async (enabled) => {
                setActionError('');
                setActionMessage('');
                if (enabled) {
                  if (typeof window === 'undefined' || !('Notification' in window)) {
                    setActionError('Browser notifications are not supported in this browser. Your preference was not changed.');
                    return;
                  }
                  setRequestingBrowserPermission(true);
                  try {
                    const permission = await window.Notification.requestPermission();
                    if (permission !== 'granted') {
                      setActionError(permission === 'denied'
                        ? 'Browser notification permission is blocked. Allow notifications in your browser settings, then try again. Your preference was not changed.'
                        : 'Browser notification permission was not granted. Your preference was not changed.');
                      return;
                    }
                  } catch {
                    setActionError('We could not request browser notification permission. Your preference was not changed.');
                    return;
                  } finally {
                    setRequestingBrowserPermission(false);
                  }
                }
                updatePreferences.mutate({ data: { browserNotificationsEnabled: enabled } }, {
                  onSuccess: (updatedPreferences) => {
                    queryClient.setQueryData(getGetNotificationPreferencesQueryKey(), updatedPreferences);
                    setActionMessage(`Browser notifications turned ${enabled ? 'on' : 'off'}.`);
                    void refreshPreferences();
                  },
                  onError: (error) => setActionError(errMsg(error)),
                });
              }}
              aria-label="Enable browser notifications"
              data-testid="switch-browser-notifications"
            />
          </div>
        </div>
        {user && !user.isGuide && !user.isAdmin && !user.isSuperadmin && (
          <div className="mt-5 flex flex-col gap-4 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                <Mail className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 id="log-note-email-heading" className="font-display text-lg font-bold">Email me unread guide notes</h3>
                <p className="mt-1 max-w-xl text-sm leading-5 text-muted-foreground">
                  Once a day, around 6 pm, an email to {user.email} listing notes your guide left on your logbook that you have not read yet. Nothing is sent on days without unread notes.
                </p>
              </div>
            </div>
            <div className="flex min-h-11 items-center justify-between gap-4 sm:justify-end">
              <span className="text-sm font-medium">{preferences.data?.logNoteEmailEnabled ? 'On' : 'Off'}</span>
              <Switch
                checked={preferences.data?.logNoteEmailEnabled ?? false}
                disabled={preferences.isLoading || preferences.isError || updatePreferences.isPending}
                onCheckedChange={(enabled) => {
                  setActionError('');
                  setActionMessage('');
                  updatePreferences.mutate({ data: { logNoteEmailEnabled: enabled } }, {
                    onSuccess: (updatedPreferences) => {
                      queryClient.setQueryData(getGetNotificationPreferencesQueryKey(), updatedPreferences);
                      setActionMessage(`Guide-note emails turned ${enabled ? 'on' : 'off'}.`);
                    },
                    onError: (error) => setActionError(errMsg(error)),
                  });
                }}
                aria-labelledby="log-note-email-heading"
                data-testid="switch-log-note-email"
              />
            </div>
          </div>
        )}
        {preferences.isError && (
          <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/70 px-4 py-3 text-sm">
            <span>Notification preferences could not be loaded.</span>
            <Button type="button" variant="ghost" className="min-h-10" onClick={() => void preferences.refetch()} data-testid="button-retry-preferences">Try again</Button>
          </div>
        )}
      </section>

      {user?.isSuperadmin && (
        <section aria-labelledby="announcement-heading" className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <div className="mb-5 flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
              <Megaphone className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Platform message</p>
              <h2 id="announcement-heading" className="mt-1 font-display text-xl font-bold">Send an announcement</h2>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">This will create an inbox update for all accounts.</p>
            </div>
          </div>
          <Form {...form}>
            <form onSubmit={submitAnnouncement} className="space-y-4">
              <FormField control={form.control} name="title" render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl><Input {...field} maxLength={120} placeholder="A clear, useful headline" data-testid="input-announcement-title" /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="body" render={({ field }) => (
                <FormItem>
                  <FormLabel>Message</FormLabel>
                  <FormControl><Textarea {...field} rows={4} maxLength={1000} placeholder="Share what people need to know and what they should do next." className="resize-y" data-testid="input-announcement-body" /></FormControl>
                  <p className="text-xs text-muted-foreground">{form.watch('body')?.length ?? 0}/1,000 characters</p>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="href" render={({ field }) => (
                <FormItem>
                  <FormLabel>Optional in-app path</FormLabel>
                  <FormControl><Input {...field} maxLength={200} placeholder="/projects" data-testid="input-announcement-link" /></FormControl>
                  <p className="text-xs text-muted-foreground">Use an app path that starts with one slash, such as /projects. External links are not accepted.</p>
                  <FormMessage />
                </FormItem>
              )} />
              <Button type="submit" className="min-h-11 w-full gap-2 sm:w-auto" disabled={createAnnouncement.isPending} data-testid="button-send-announcement">
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                {createAnnouncement.isPending ? 'Sending announcement…' : 'Send to all accounts'}
              </Button>
            </form>
          </Form>
        </section>
      )}
    </div>
  );
}
