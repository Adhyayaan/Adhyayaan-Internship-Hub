// Groups an inbox item into the area of the app it is about, for the notifications page on web and in the app.
// Notification types are free text from several services, so the link decides first and the type is the fallback.

export type NotificationGroup = 'learning' | 'community' | 'career' | 'account' | 'updates';

export const NOTIFICATION_GROUPS: { key: NotificationGroup; label: string; hint: string }[] = [
  { key: 'learning', label: 'Learning', hint: 'Study books, logbook, projects and practice' },
  { key: 'community', label: 'People & groups', hint: 'Mentorship, support groups and your guide' },
  { key: 'career', label: 'JobHunt', hint: 'Notices, applications and exams' },
  { key: 'account', label: 'Account', hint: 'Sign-in, profile and calendar' },
  { key: 'updates', label: 'Other updates', hint: 'Announcements and everything else' },
];

export function notificationGroup(item: { type: string; href: string }): NotificationGroup {
  const path = (item.href || '').split(/[?#]/)[0];
  const type = (item.type || '').toLowerCase();
  if (path.startsWith('/jobhunt') || /job|exam|application/.test(type)) return 'career';
  if (path.startsWith('/mentorship') || path.startsWith('/support-groups') || path.startsWith('/guide/support')
    || /mentor|group|message|question|guide_assigned|learner_assigned/.test(type)) return 'community';
  if (path.startsWith('/profile') || path.startsWith('/change-password') || path.startsWith('/login')
    || /password|security|role|google|calendar|account|welcome|signin|sign-in|sign_in/.test(type)) return 'account';
  if (/^\/(study|my-learning|logbook|practice|projects|learning-profile|ai|courses|guide\/(projects|logbook|curriculum))(\/|$)/.test(path)
    || /project|log|learn|lesson|assess|reflection|pathway|enrol|practi|review|reel|course/.test(type)) return 'learning';
  return 'updates';
}
