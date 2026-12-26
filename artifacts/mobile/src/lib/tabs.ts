// Tab screens in app/(tabs). Each role shows the first four items of its web navigation in the
// bottom bar (as the web's mobile bar does), then "More"; every other tab screen is hidden.
export const TAB_FOR_HREF: Record<string, string> = {
  '/': 'index',
  '/explore': 'explore',
  '/my-learning': 'my-learning',
  '/mentorship': 'mentorship',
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
