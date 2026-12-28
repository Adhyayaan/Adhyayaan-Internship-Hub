// Tab screens in app/(tabs). The bottom bar shows four items (nav.ts barFor), then "More", which opens the drawer
// (components/nav/NavDrawer.tsx) instead of a page. Every other tab screen is hidden.
export const TAB_FOR_HREF: Record<string, string> = {
  '/': 'index',
  '/explore': 'explore',
  '/my-learning': 'my-learning',
  '/mentorship': 'mentorship',
  '/jobhunt': 'jobhunt/index',
  '/reels': 'reels',
  '/guide': 'guide/index',
  '/guide/students': 'guide/students',
  '/guide/logbook': 'guide/logbook',
  '/guide/support': 'guide/support',
  '/superadmin': 'superadmin/index',
  '/superadmin/enrollments': 'superadmin/enrollments',
  '/superadmin/guides': 'superadmin/guides',
  '/superadmin/courses': 'superadmin/courses',
  '/admin': 'admin/index',
  '/profile': 'profile',
};

export const ALL_TABS = [...Object.values(TAB_FOR_HREF), 'more'];
