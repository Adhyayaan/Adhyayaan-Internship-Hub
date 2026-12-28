import {
  Bell, BookOpen, BookOpenText, Brain, BriefcaseBusiness, ChartNoAxesCombined, Clapperboard, Compass, FolderGit2, Gamepad2,
  GraduationCap, KeyRound, LayoutGrid, MessagesSquare, NotebookPen, ShieldCheck, Sparkles, UserRound, Users, UsersRound,
  type LucideIcon,
} from 'lucide-react-native';

// Mirrors NAV, GUIDE_NAV, ADMIN_NAV and SUPERADMIN_NAV (and their groups) in
// artifacts/adhyayaan/src/components/app/shell.tsx. Keep labels, order and icons in step.
export type NavItem = { href: string; label: string; icon: LucideIcon };
export type NavGroup = { title: string; items: NavItem[] };

const item = (href: string, label: string, icon: LucideIcon): NavItem => ({ href, label, icon });

const STUDENT: NavItem[] = [
  item('/', 'Today', LayoutGrid),
  item('/explore', 'Explore', Compass),
  item('/my-learning', 'My learning', BookOpenText),
  item('/mentorship', 'Mentorship', MessagesSquare),
  item('/jobhunt', 'JobHunt', BriefcaseBusiness),
  item('/support-groups', 'Course groups', Users),
  item('/practice', 'Practice', Brain),
  item('/reels', 'Reels', Clapperboard),
  item('/games', 'Games', Gamepad2),
  item('/projects', 'Projects', FolderGit2),
  item('/logbook', 'Logbook', NotebookPen),
  item('/ai', 'AI studio', Sparkles),
];
const GUIDE: NavItem[] = [
  item('/guide', 'Guide dashboard', UsersRound),
  item('/guide/students', 'Students overview', ChartNoAxesCombined),
  item('/guide/logbook', 'Learner logbooks', NotebookPen),
  item('/guide/support', 'Course support', ShieldCheck),
  item('/guide/projects', 'Projects', FolderGit2),
  item('/guide/curriculum', 'Study books', BookOpen),
  item('/support-groups', 'Course groups', Users),
  item('/mentorship', 'Mentorship', MessagesSquare),
  item('/profile', 'Account', UserRound),
];
const ADMIN: NavItem[] = [item('/admin', 'Admin', ShieldCheck), item('/profile', 'Account', UserRound)];
const SUPERADMIN: NavItem[] = [
  item('/superadmin', 'Platform overview', KeyRound),
  item('/superadmin/enrollments', 'Student enrolments', GraduationCap),
  item('/superadmin/guides', 'Guide overview', UsersRound),
  item('/superadmin/courses', 'Course library', BookOpen),
  item('/superadmin/reels', 'Reels', Clapperboard),
  item('/superadmin/jobhunt', 'JobHunt catalogue', BriefcaseBusiness),
  item('/superadmin/jobhunt/sources', 'JobHunt sources', ShieldCheck),
  item('/superadmin/ai-usage', 'AI usage', Sparkles),
  item('/admin', 'Admin workspace', ShieldCheck),
  item('/profile', 'Account', UserRound),
];

/** Notifications: in the drawer, not a page of the bottom bar. */
export const ALERTS_ITEM: NavItem = item('/notifications', 'Notifications', Bell);

/** The item whose page a path is on: the longest href the path is or sits under ("/" matches only itself). */
export function activeItem(items: NavItem[], path: string): NavItem | null {
  let best: NavItem | null = null;
  for (const item of items) {
    const on = item.href === '/' ? path === '/' : path === item.href || path.startsWith(`${item.href}/`);
    if (on && (!best || item.href.length > best.href.length)) best = item;
  }
  return best;
}

const group = (nav: NavItem[], groups: [string, string[]][]): NavGroup[] =>
  groups.map(([title, hrefs]) => ({ title, items: hrefs.map((h) => nav.find((n) => n.href === h)!) }));

const STUDENT_GROUPS = group(STUDENT, [
  ['Learning', ['/', '/explore', '/my-learning', '/practice', '/ai']],
  ['Workspace', ['/projects', '/logbook']],
  ['Community & career', ['/mentorship', '/support-groups', '/jobhunt']],
  ['More to explore', ['/reels', '/games']],
]);
const GUIDE_GROUPS = group(GUIDE, [
  ['Learners', ['/guide', '/guide/students', '/guide/logbook', '/guide/projects']],
  ['Support', ['/guide/support', '/support-groups', '/mentorship']],
  ['Content', ['/guide/curriculum']],
  ['Settings', ['/profile']],
]);
const SUPERADMIN_GROUPS = group(SUPERADMIN, [
  ['Platform', ['/superadmin', '/superadmin/enrollments', '/superadmin/guides', '/superadmin/ai-usage']],
  ['Content', ['/superadmin/courses', '/superadmin/reels']],
  ['JobHunt', ['/superadmin/jobhunt', '/superadmin/jobhunt/sources']],
  ['Settings', ['/admin', '/profile']],
]);

type Roles = { isSuperadmin?: boolean; isGuide?: boolean; isAdmin?: boolean };

// Students' bottom bar is fixed; the rest of their navigation is in the More drawer.
const STUDENT_BAR = ['/', '/my-learning', '/jobhunt', '/reels'];

/** The four bottom-bar items: fixed for students, otherwise the first four of the role's navigation. */
export function barFor(user: Roles): NavItem[] {
  const { items } = navFor(user);
  const isStudent = !user.isSuperadmin && !user.isGuide && !user.isAdmin;
  return isStudent ? STUDENT_BAR.map((href) => items.find((n) => n.href === href)!) : items.slice(0, 4);
}

/** The role's navigation, chosen in the same order as the web shell. */
export function navFor(user: Roles): { items: NavItem[]; groups: NavGroup[] } {
  if (user.isSuperadmin) return { items: SUPERADMIN, groups: SUPERADMIN_GROUPS };
  if (user.isGuide) return { items: GUIDE, groups: GUIDE_GROUPS };
  if (user.isAdmin) return { items: ADMIN, groups: [{ title: '', items: ADMIN }] };
  return { items: STUDENT, groups: STUDENT_GROUPS };
}
