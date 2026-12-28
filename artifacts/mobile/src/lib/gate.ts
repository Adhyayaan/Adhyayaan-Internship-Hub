// Where a signed-in (or signed-out) person may be. Mirrors the redirects in the web Router
// (artifacts/adhyayaan/src/App.tsx); keep the two in step. Returns the path to go to, or null to stay.

export type GateUser = {
  isSuperadmin: boolean;
  isGuide: boolean;
  isAdmin: boolean;
  mustChangePassword?: boolean;
  lifeStage?: string;
  college: string;
  discipline: string;
  assessmentRequired: boolean;
  assessmentCompletedAt: string | null;
};

const AUTH = ['/login', '/register', '/forgot-password', '/reset-password'];
const ONBOARDING = ['/onboarding', '/learning-profile/test/1', '/learning-profile/test/2'];
const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export function homeFor(user: GateUser): string {
  if (user.isSuperadmin) return '/superadmin';
  if (user.isGuide) return '/guide';
  if (user.isAdmin) return '/admin';
  return '/';
}

export function gate(user: GateUser | null, path: string): string | null {
  const recovering = path === '/reset-password' || path === '/forgot-password';
  // The app has no signed-out browsing yet: everything but the auth screens needs an account.
  if (!user) return AUTH.includes(path) ? null : '/login';
  if (recovering) return null;
  if (user.mustChangePassword) return path === '/change-password' ? null : '/change-password';
  const needsProfile = !user.isGuide && !user.isAdmin && !user.isSuperadmin && !user.lifeStage && (!user.college.trim() || !user.discipline.trim());
  if (needsProfile) return path === '/complete-profile' ? null : '/complete-profile';
  if (AUTH.includes(path) || path === '/complete-profile') return homeFor(user);
  if (ONBOARDING.includes(path)) return user.isGuide || user.isSuperadmin || user.isAdmin ? homeFor(user) : null;
  if (path === '/change-password') return null;
  const shared = path === '/profile' || path === '/notifications' || path === '/more';
  // Superadmins read course books in the study reader, as the web's /superadmin/courses/:id does.
  if (user.isSuperadmin) return under(path, '/superadmin') || under(path, '/admin') || under(path, '/study') || shared ? null : '/superadmin';
  // Guides read study books in the reader's read-only preview (the web's /guide/curriculum/:courseId/read).
  if (user.isGuide) return under(path, '/guide') || under(path, '/mentorship') || under(path, '/support-groups') || under(path, '/study') || shared ? null : '/guide';
  if (user.isAdmin) return under(path, '/admin') || shared ? null : '/admin';
  if (user.assessmentRequired && !user.assessmentCompletedAt) return '/onboarding';
  return null;
}
