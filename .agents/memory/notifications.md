---
name: Notification scope
description: User-approved notification categories and delivery channels for Adhyayaan.
---

The in-app inbox is the primary notification channel for students, Guides, and Superadmins. Browser notifications are optional and must respect both the saved preference and browser permission. Email delivery is deferred until the user asks for it.

Approved events include:
- Students: Guide assignment changes, messages and learning questions, project assignments and deadlines, submissions and reviews, logbook/reflection updates, pacing reminders, and announcements.
- Guides: learner assignment changes, messages and answers, project submissions and AI review outcomes, logbook/reflection updates, support flags, group activity, and announcements.
- Superadmins: enrolments needing Guide assignment, Guide account/availability attention, JobHunt refresh/review status, and important account or platform-security events.

Scheduled reminders use a weekly deduplication key for behind-pace notices and alert students within 48 hours of an unsubmitted assigned-project deadline. Do not notify students about a project deadline after they have submitted.

**Why:** The user approved these categories and channels before implementation and asked to keep email out of the initial release.

**How to apply:** Keep notification delivery in-app by default, avoid duplicating the mentorship notification preference, and ask before adding new channel types or broadening the event inventory.
