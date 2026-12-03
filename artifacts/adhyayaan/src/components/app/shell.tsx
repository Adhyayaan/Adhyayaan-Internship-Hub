import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Brain, BookOpen, BookOpenText, Compass, FolderGit2, GraduationCap, LayoutGrid, NotebookPen, Sparkles, UserRound, LogIn, MoreHorizontal, ShieldCheck, UsersRound, KeyRound, MessagesSquare, Users, BriefcaseBusiness, Bell } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { getListNotificationsQueryKey, useListNotifications } from '@workspace/api-client-react';
import { authHref, useAuth } from '@/lib/app';
import { useHere } from '@/lib/use-here';
import { AdhyaGuide } from '@/components/app/adhya-guide';
import { MentorshipNotifications } from '@/components/app/mentorship-notifications';
import { NotificationRealtimeSync } from '@/components/app/notification-realtime-sync';

const NAV = [
  { href: '/', label: 'Today', icon: LayoutGrid },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/my-learning', label: 'My learning', icon: BookOpenText },
  { href: '/mentorship', label: 'Mentorship', icon: MessagesSquare },
  { href: '/jobhunt', label: 'JobHunt', icon: BriefcaseBusiness },
  { href: '/support-groups', label: 'Course groups', icon: Users },
  { href: '/practice', label: 'Practice', icon: Brain },
  { href: '/projects', label: 'Projects', icon: FolderGit2 },
  { href: '/logbook', label: 'Logbook', icon: NotebookPen },
  { href: '/ai', label: 'AI studio', icon: Sparkles },
  { href: '/notifications', label: 'Notifications', icon: Bell },
];
const GUIDE_NAV = [
  { href: '/guide', label: 'Guide dashboard', icon: UsersRound },
  { href: '/guide/logbook', label: 'Learner logbooks', icon: NotebookPen },
  { href: '/guide/support', label: 'Course support', icon: ShieldCheck },
  { href: '/guide/projects', label: 'Projects', icon: FolderGit2 },
  { href: '/guide/curriculum', label: 'Study books', icon: BookOpen },
  { href: '/support-groups', label: 'Course groups', icon: Users },
  { href: '/mentorship', label: 'Mentorship', icon: MessagesSquare },
  { href: '/profile', label: 'Account', icon: UserRound },
  { href: '/notifications', label: 'Notifications', icon: Bell },
];
const ADMIN_NAV = [
  { href: '/admin', label: 'Admin', icon: ShieldCheck },
  { href: '/profile', label: 'Account', icon: UserRound },
  { href: '/notifications', label: 'Notifications', icon: Bell },
];
const SUPERADMIN_NAV = [
  { href: '/superadmin', label: 'Platform overview', icon: KeyRound },
  { href: '/superadmin/enrollments', label: 'Student enrolments', icon: GraduationCap },
  { href: '/superadmin/guides', label: 'Guide overview', icon: UsersRound },
  { href: '/superadmin/courses', label: 'Course library', icon: BookOpen },
  { href: '/superadmin/jobhunt', label: 'JobHunt catalogue', icon: BriefcaseBusiness },
  { href: '/superadmin/jobhunt/sources', label: 'JobHunt sources', icon: ShieldCheck },
  { href: '/admin', label: 'Admin workspace', icon: ShieldCheck },
  { href: '/profile', label: 'Account', icon: UserRound },
  { href: '/notifications', label: 'Notifications', icon: Bell },
];

function NotificationCount() {
  const { user } = useAuth();
  const { data } = useListNotifications({
    query: {
      enabled: !!user,
      queryKey: getListNotificationsQueryKey(),
      staleTime: 30_000,
    },
  });
  if (!data?.unreadCount) return null;
  return (
    <span aria-label={`${data.unreadCount} unread notifications`} className="ml-auto rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold leading-4 text-accent-foreground">
      {data.unreadCount > 99 ? '99+' : data.unreadCount}
    </span>
  );
}

function Logo({ light }: { light?: boolean }) {
  return (
    <Link
      href="/"
      className={`flex w-fit items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${light ? 'bg-[hsl(40_45%_95%)] px-2.5 py-2' : ''}`}
      data-testid="link-logo"
    >
      <img
        src={`${import.meta.env.BASE_URL}adhyayaan-logo.png`}
        alt="Adhyayaan home"
        className={light ? 'h-9 w-[174px] object-contain object-left' : 'h-8 w-[154px] object-contain object-left'}
      />
    </Link>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileNavVisible, setMobileNavVisible] = useState(true);
  const [mobileFormFocused, setMobileFormFocused] = useState(false);
  const lastScrollY = useRef(0);
  const { user } = useAuth();
  const navigation = user?.isSuperadmin ? SUPERADMIN_NAV : user?.isGuide ? GUIDE_NAV : user?.isAdmin ? ADMIN_NAV : NAV;
  const active = (h: string) => {
    if (h === '/') return loc === '/';
    if (h === '/guide') return loc === '/guide';
    if (h === '/superadmin') return loc === '/superadmin';
    if (h === '/superadmin/jobhunt') return loc === h;
    return loc === h || loc.startsWith(`${h}/`) || (h === '/explore' && loc.startsWith('/courses'));
  };
  const here = useHere();
  const initials = user?.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  useEffect(() => {
    const onScroll = () => {
      const current = window.scrollY;
      if (current <= 24) setMobileNavVisible(true);
      else if (Math.abs(current - lastScrollY.current) > 4) setMobileNavVisible(current < lastScrollY.current);
      lastScrollY.current = current;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    setMobileNavVisible(true);
    lastScrollY.current = window.scrollY;
  }, [loc]);
  useEffect(() => {
    const syncFocus = () => {
      const target = document.activeElement;
      setMobileFormFocused(target instanceof HTMLElement && !!target.closest('input, textarea, select, [role="combobox"], [contenteditable="true"]'));
    };
    const onFocusOut = () => window.requestAnimationFrame(syncFocus);
    document.addEventListener('focusin', syncFocus);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', syncFocus);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);
  const showMobileNav = mobileNavVisible && !mobileFormFocused;
  return (
    <div className="min-h-[100dvh] md:flex">
      {user && <NotificationRealtimeSync />}
      {user && (user.isGuide || (!user.isAdmin && !user.isSuperadmin)) && <MentorshipNotifications />}
      <aside className="sticky top-0 hidden h-[100dvh] w-64 shrink-0 flex-col bg-sidebar p-5 text-sidebar-foreground xl:flex">
        <Logo light />
        <p className="mt-2 pl-0.5 font-mono text-[10px] uppercase tracking-[0.2em] text-sidebar-foreground/50">cognitive · adaptive learning</p>
        <nav aria-label="Workspace destinations" className="mt-10 min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1">
          {navigation.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              data-testid={`link-nav-${n.label.toLowerCase().replace(/\s/g, '-')}`}
              className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-colors ${
                active(n.href) ? 'bg-sidebar-foreground text-sidebar' : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground'
              }`}
            >
              <n.icon className={`h-4 w-4 transition-transform group-hover:-rotate-6 ${active(n.href) ? 'text-accent' : ''}`} />
              {n.label}
              {n.href === '/notifications' && <NotificationCount />}
            </Link>
          ))}
        </nav>
        <div className="mt-auto">
          <svg viewBox="0 0 200 40" className="mb-5 w-full text-sidebar-primary/60" aria-hidden>
            {Array.from({ length: 11 }).map((_, i) => (
              <g key={i} transform={`translate(${i * 19 + 5} 20)`}>
                <circle r="6" fill="none" stroke="currentColor" />
                <circle r="1.8" fill="currentColor" />
              </g>
            ))}
          </svg>
          {user ? (
            <Link href="/profile" className="flex items-center gap-3 rounded-xl bg-sidebar-accent p-3 hover:bg-sidebar-accent/70" data-testid="link-profile">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sidebar-primary text-sm font-semibold">{initials}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{user.name}</span>
                <span className="block truncate text-xs text-sidebar-foreground/60">{user.college}</span>
              </span>
            </Link>
          ) : (
            <Link href={authHref('login', here)} className="flex items-center justify-center gap-2 rounded-xl bg-sidebar-primary px-3 py-2.5 text-sm font-semibold text-sidebar-primary-foreground hover:brightness-110" data-testid="link-signin">
              <LogIn className="h-4 w-4" /> Sign in
            </Link>
          )}
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b bg-background/85 px-3 py-2.5 backdrop-blur xl:hidden">
        <Logo />
        <Link href={user ? '/profile' : authHref('login', here)} className="flex h-9 items-center gap-1.5 rounded-full bg-primary px-3 text-sm text-primary-foreground" data-testid="link-mobile-account">
          {user ? initials : <><UserRound className="h-4 w-4" /> Sign in</>}
        </Link>
      </header>

      <main className="min-w-0 flex-1 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-5 xl:px-10 xl:pb-12 xl:pt-10">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {user && !user.isGuide && !user.isAdmin && !loc.startsWith('/admin') && !loc.startsWith('/mentorship') && !loc.startsWith('/profile/reports/') && <AdhyaGuide />}

      <nav aria-label="Main navigation" aria-hidden={!showMobileNav} style={{ gridTemplateColumns: `repeat(${navigation.length > 4 ? 5 : Math.max(1, navigation.length)}, minmax(0, 1fr))` }} className={`mobile-bottom-nav fixed inset-x-2 bottom-0 z-40 grid gap-0.5 rounded-t-2xl bg-sidebar px-1.5 pt-1.5 pb-[calc(.4rem+env(safe-area-inset-bottom))] shadow-2xl xl:hidden ${showMobileNav ? '' : 'mobile-bottom-nav-hidden'}`}>
        {navigation.slice(0, 4).map((n) => (
          <Link key={n.href} href={n.href} data-testid={`link-mnav-${n.href.slice(1) || 'home'}`}
            tabIndex={showMobileNav ? 0 : -1}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium leading-tight transition-colors ${active(n.href) ? 'bg-sidebar-foreground text-sidebar' : 'text-sidebar-foreground/75'}`}>
            <n.icon className={`h-[18px] w-[18px] shrink-0 ${active(n.href) ? 'text-accent' : ''}`} />
            <span>{n.label === 'My learning' ? 'Learning' : n.label}</span>
          </Link>
        ))}
        {navigation.length > 4 && <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger asChild>
            <button type="button" aria-label="More destinations" aria-expanded={moreOpen} tabIndex={showMobileNav ? 0 : -1} data-testid="button-mobile-more"
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium leading-tight text-sidebar-foreground/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${navigation.slice(4).some((n) => active(n.href)) ? 'bg-sidebar-foreground text-sidebar' : ''}`}>
              <MoreHorizontal className="h-[18px] w-[18px]" /> More
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="rounded-t-3xl px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <SheetHeader className="text-left"><SheetTitle className="font-display text-2xl">Your workspace</SheetTitle></SheetHeader>
            <nav aria-label="More destinations" className="mt-4 grid grid-cols-2 gap-2">
              {navigation.slice(4).map((n) => (
                <Link key={n.href} href={n.href} onClick={() => setMoreOpen(false)}
                  className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 text-sm font-medium ${active(n.href) ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground'}`}>
                  <n.icon className="h-5 w-5 shrink-0 text-accent" />{n.label}
                  {n.href === '/notifications' && <NotificationCount />}
                </Link>
              ))}
              <Link href="/profile" onClick={() => setMoreOpen(false)} className="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground">
                <UserRound className="h-5 w-5 shrink-0 text-accent" />Profile
              </Link>
            </nav>
          </SheetContent>
        </Sheet>}
      </nav>
    </div>
  );
}
