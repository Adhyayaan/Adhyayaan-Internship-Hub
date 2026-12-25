import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowUpRight, Brain, BookOpen, BookOpenText, Compass, FolderGit2, GraduationCap, LayoutGrid, NotebookPen, Sparkles, UserRound, LogIn, MoreHorizontal, ShieldCheck, UsersRound, KeyRound, MessagesSquare, Users, BriefcaseBusiness, ChartNoAxesCombined, Clapperboard, Gamepad2 } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { authHref, useAuth } from '@/lib/app';
import { useHere } from '@/lib/use-here';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { studyText } from '@/lib/study-i18n';
import { ShareStudy, StudyLayout, type ActiveStudy } from '@/lib/study-context';
import { AdhyaGuide } from '@/components/app/adhya-guide';
import { MentorshipNotifications } from '@/components/app/mentorship-notifications';
import { NotificationRealtimeSync } from '@/components/app/notification-realtime-sync';
import { TopBarTools } from '@/components/app/top-bar-tools';

const NAV = [
  { href: '/', label: 'Today', icon: LayoutGrid },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/my-learning', label: 'My learning', icon: BookOpenText },
  { href: '/mentorship', label: 'Mentorship', icon: MessagesSquare },
  { href: '/jobhunt', label: 'JobHunt', icon: BriefcaseBusiness },
  { href: '/support-groups', label: 'Course groups', icon: Users },
  { href: '/practice', label: 'Practice', icon: Brain },
  { href: '/reels', label: 'Reels', icon: Clapperboard },
  { href: '/games', label: 'Games', icon: Gamepad2 },
  { href: '/projects', label: 'Projects', icon: FolderGit2 },
  { href: '/logbook', label: 'Logbook', icon: NotebookPen },
  { href: '/ai', label: 'AI studio', icon: Sparkles },
];
type NavItem = (typeof NAV)[number];
// Desktop sidebar grouping; each list's own order still drives the mobile bar's first four tabs.
const groupNav = (nav: NavItem[], groups: { title: string; hrefs: string[] }[]) =>
  groups.map((g) => ({ title: g.title, items: g.hrefs.map((h) => nav.find((n) => n.href === h)!) }));
const NAV_GROUPS = groupNav(NAV, [
  { title: 'Learning', hrefs: ['/', '/explore', '/my-learning', '/practice', '/ai'] },
  { title: 'Workspace', hrefs: ['/projects', '/logbook'] },
  { title: 'Community & career', hrefs: ['/mentorship', '/support-groups', '/jobhunt'] },
  { title: 'More to explore', hrefs: ['/reels', '/games'] },
]);
const GUIDE_NAV = [
  { href: '/guide', label: 'Guide dashboard', icon: UsersRound },
  { href: '/guide/students', label: 'Students overview', icon: ChartNoAxesCombined },
  { href: '/guide/logbook', label: 'Learner logbooks', icon: NotebookPen },
  { href: '/guide/support', label: 'Course support', icon: ShieldCheck },
  { href: '/guide/projects', label: 'Projects', icon: FolderGit2 },
  { href: '/guide/curriculum', label: 'Study books', icon: BookOpen },
  { href: '/support-groups', label: 'Course groups', icon: Users },
  { href: '/mentorship', label: 'Mentorship', icon: MessagesSquare },
  { href: '/profile', label: 'Account', icon: UserRound },
];
const ADMIN_NAV = [
  { href: '/admin', label: 'Admin', icon: ShieldCheck },
  { href: '/profile', label: 'Account', icon: UserRound },
];
const SUPERADMIN_NAV = [
  { href: '/superadmin', label: 'Platform overview', icon: KeyRound },
  { href: '/superadmin/enrollments', label: 'Student enrolments', icon: GraduationCap },
  { href: '/superadmin/guides', label: 'Guide overview', icon: UsersRound },
  { href: '/superadmin/courses', label: 'Course library', icon: BookOpen },
  { href: '/superadmin/reels', label: 'Reels', icon: Clapperboard },
  { href: '/superadmin/jobhunt', label: 'JobHunt catalogue', icon: BriefcaseBusiness },
  { href: '/superadmin/jobhunt/sources', label: 'JobHunt sources', icon: ShieldCheck },
  { href: '/superadmin/ai-usage', label: 'AI usage', icon: Sparkles },
  { href: '/admin', label: 'Admin workspace', icon: ShieldCheck },
  { href: '/profile', label: 'Account', icon: UserRound },
];
const GUIDE_NAV_GROUPS = groupNav(GUIDE_NAV, [
  { title: 'Learners', hrefs: ['/guide', '/guide/students', '/guide/logbook', '/guide/projects'] },
  { title: 'Support', hrefs: ['/guide/support', '/support-groups', '/mentorship'] },
  { title: 'Content', hrefs: ['/guide/curriculum'] },
  { title: 'Settings', hrefs: ['/profile'] },
]);
const SUPERADMIN_NAV_GROUPS = groupNav(SUPERADMIN_NAV, [
  { title: 'Platform', hrefs: ['/superadmin', '/superadmin/enrollments', '/superadmin/guides', '/superadmin/ai-usage'] },
  { title: 'Content', hrefs: ['/superadmin/courses', '/superadmin/reels'] },
  { title: 'JobHunt', hrefs: ['/superadmin/jobhunt', '/superadmin/jobhunt/sources'] },
  { title: 'Settings', hrefs: ['/admin', '/profile'] },
]);
const GROUPS = new Map([[NAV, NAV_GROUPS], [GUIDE_NAV, GUIDE_NAV_GROUPS], [SUPERADMIN_NAV, SUPERADMIN_NAV_GROUPS]]);

/** Velocity menu icon: three left-aligned navy strokes, each shorter than the one above; they extend on hover. */
function VelocityMenuIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden focusable="false" className="vm-icon">
      <path d="M3 6h18" /><path d="M3 12h18" /><path d="M3 18h18" />
    </svg>
  );
}

/** Editorial contents icon: a book outline with its spine and three content lines; the lines extend on hover. */
function EditorialContentsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" className="ed-icon">
      <rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8.5 3v18" />
      <path className="ed-line" d="M11.5 8h5" /><path className="ed-line" d="M11.5 12h5" /><path className="ed-line" d="M11.5 16h5" />
    </svg>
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
  const [study, setStudy] = useState<ActiveStudy | null>(null);
  const course = loc.match(/^\/study\/([^/]+)/)?.[1];
  const [menuCollapsed, setMenuCollapsed] = useState(true);
  // Opening another book starts a new reading session. Changing lessons or
  // translations within this one keeps the student's menu choice.
  useEffect(() => setMenuCollapsed(true), [course]);
  const [contentsCollapsed, setContentsCollapsed] = useState(false);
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
  // Only a published student book shares its active outline. Keep the
  // layout choice across lessons but always restore navigation outside study.
  const book = course && study?.courseId === course ? study : null;
  const hideMenu = !!book && menuCollapsed;
  const hideContents = !!book?.lesson && contentsCollapsed;
  const width = hideMenu ? (hideContents ? 'max-w-6xl xl:max-w-[76rem]' : 'max-w-6xl xl:max-w-[88rem]') : 'max-w-6xl';
  const t = studyText(book?.outline.languageCode ?? 'en');
  const showMobileNav = mobileNavVisible && !mobileFormFocused;
  if (/^\/games\/[^/]+\/?$/.test(loc)) return <main className="game-viewport">{children}</main>;

  return (
    <div className="min-h-[100dvh] md:flex">
      {user && <NotificationRealtimeSync />}
      {user && (user.isGuide || (!user.isAdmin && !user.isSuperadmin)) && <MentorshipNotifications />}
      <aside id="workspace-menu" className={`sticky top-0 hidden h-[100dvh] w-64 shrink-0 flex-col bg-[#111831] px-4 py-5 text-white ${hideMenu ? '' : 'xl:flex'}`}>
        <div className="px-1">
          <Logo light />
          <p className="mt-1.5 pl-0.5 font-mono text-[10px] uppercase tracking-[0.2em] text-white/45">cognitive · adaptive learning</p>
        </div>
        <nav aria-label="Workspace destinations" className="mt-6 min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pr-1">
          {(GROUPS.get(navigation) ?? [{ title: '', items: navigation }]).map((group, gi) => (
            <div key={group.title || 'all'} role={group.title ? 'group' : undefined} aria-labelledby={group.title ? `nav-group-${gi}` : undefined}>
              {group.title && (
                <p id={`nav-group-${gi}`} className="mb-1.5 flex items-center gap-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
                  {group.title}<span aria-hidden className="h-px flex-1 bg-white/10" />
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    aria-current={active(n.href) ? 'page' : undefined}
                    data-testid={`link-nav-${n.label.toLowerCase().replace(/\s/g, '-')}`}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4E8CD] ${
                      active(n.href) ? 'bg-[#F4E8CD] font-semibold text-[#111831]' : 'text-white/70 hover:bg-white/[.06] hover:text-white'
                    }`}
                  >
                    <n.icon aria-hidden className="h-[18px] w-[18px] shrink-0" />
                    {n.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-4 border-t border-white/10 pt-4">
          {user ? (
            <Link href="/profile" className="flex items-center gap-3 rounded-xl bg-[#242D4D] p-3 transition-colors duration-200 hover:bg-[#2B3559] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4E8CD]" data-testid="link-profile">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--turmeric))] text-sm font-semibold text-[#111831]">{initials}</span>
              <span className="min-w-0 grow">
                <span className="block truncate text-sm font-medium text-white">{user.name}</span>
                <span className="block truncate text-xs text-white/55">{user.college}</span>
              </span>
              <ArrowUpRight aria-hidden className="h-4 w-4 shrink-0 text-[hsl(var(--turmeric))]" />
            </Link>
          ) : (
            <Link href={authHref('login', here)} className="flex items-center justify-center gap-2 rounded-xl bg-sidebar-primary px-3 py-2.5 text-sm font-semibold text-sidebar-primary-foreground hover:brightness-110" data-testid="link-signin">
              <LogIn className="h-4 w-4" /> Sign in
            </Link>
          )}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className={`sticky top-0 z-30 border-b border-border bg-background/95 px-3 py-2.5 backdrop-blur ${book ? 'xl:pr-10' : 'xl:px-10'}`}>
          <div className={book ? 'mx-auto max-w-6xl xl:max-w-none' : 'mx-auto max-w-6xl'}>
            <TopBarTools accountHref={user ? '/profile' : authHref('login', here)} initials={initials} signInLabel={!user} brand={<Logo />}>
              {book && <div lang={book.outline.languageCode} className="hidden items-center gap-2 text-primary lg:flex xl:min-w-[18rem]">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" className="vm-toggle hidden h-11 w-11 shrink-0 place-items-center rounded-xl text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:grid"
                      aria-label={hideMenu ? t.showMenu : t.hideMenu} aria-controls="workspace-menu" aria-expanded={!hideMenu} data-testid="toggle-study-menu"
                      onClick={() => setMenuCollapsed(value => !value)}>
                      <VelocityMenuIcon />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{hideMenu ? t.showMenu : t.hideMenu}</TooltipContent>
                </Tooltip>
                {book.lesson && <>
                  <span aria-hidden className="hidden h-6 w-px bg-border xl:block" />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button type="button" className="ed-toggle grid h-11 w-11 shrink-0 place-items-center rounded-xl text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={hideContents ? t.showContents : t.hideContents} aria-controls="study-contents" aria-expanded={!hideContents} data-testid="toggle-study-contents"
                        onClick={() => setContentsCollapsed(value => !value)}>
                        <EditorialContentsIcon />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">{hideContents ? t.showContents : t.hideContents}</TooltipContent>
                  </Tooltip>
                </>}
              </div>}
            </TopBarTools>
          </div>
        </header>

        <main className="min-w-0 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-5 xl:px-10 xl:pb-12 xl:pt-10">
          <div className={`mx-auto ${width}`}>
            <ShareStudy.Provider value={setStudy}>
              <StudyLayout.Provider value={{ hideMenu, hideContents }}>{children}</StudyLayout.Provider>
            </ShareStudy.Provider>
          </div>
        </main>
      </div>

      {user && !user.isGuide && !user.isAdmin && !loc.startsWith('/admin') && !loc.startsWith('/mentorship') && !loc.startsWith('/support-groups/') && !loc.startsWith('/profile/reports/') && loc !== '/ai' && !loc.startsWith('/ai/') && <AdhyaGuide study={study} />}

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
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${navigation.slice(4).some((n) => active(n.href)) ? 'bg-sidebar-foreground text-sidebar' : 'text-sidebar-foreground/75'}`}>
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
