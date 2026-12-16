---
name: Notification scope
description: User-approved notification categories and delivery channels for Adhyayaan.
---

The in-app inbox is the primary notification channel for students, Guides, and Superadmins. Browser notifications are optional and must respect both the saved preference and browser permission. Email is limited to account emails and the JobHunt weekly digest (Mondays from 08:00 IST, production only, only for learners who turn on the separate "Weekly email" switch in their JobHunt profile (deadline reminders alone never subscribe anyone), sent only when a saved or tracked notice opens or closes in the next 7 days). The user also approved a daily guide-notes email (from 18:00 IST, production only, students who turn on the separate "Email me unread guide notes" switch in notification settings, listing guide-note notifications still unread; the logbook marks read only the notifications for notes its timeline shows). Ask before adding other email types.

Approved events include:
- Students: Guide assignment changes, messages and learning questions, project assignments and deadlines, submissions and reviews, logbook/reflection updates, pacing reminders, and announcements.
- Guides: learner assignment changes, messages and answers, project submissions and AI review outcomes, logbook/reflection updates, support flags, group activity, and announcements.
- Superadmins: enrolments needing Guide assignment, Guide account/availability attention, JobHunt refresh/review status, and important account or platform-security events.

Scheduled reminders use a weekly deduplication key for behind-pace notices and alert students within 48 hours of an unsubmitted assigned-project deadline. Do not notify students about a project deadline after they have submitted.

**Why:** The user approved these categories and channels before implementation and asked to keep email out of the initial release.

**How to apply:** Keep notification delivery in-app by default, avoid duplicating the mentorship notification preference, and ask before adding new channel types or broadening the event inventory.
