import type { ServiceName } from "./registry";

/**
 * Which service owns each table (docs/service-design.md, section 5). The owner is the only service
 * meant to write it; others should use the owner's API or events. Every table in lib/db must be
 * listed: tools/service-data-access.ts fails CI otherwise.
 */
export const TABLE_OWNERS: Readonly<Record<ServiceName | "platform", readonly string[]>> = {
  identity: [
    "learners", "learner_sessions", "oauth_accounts", "signup_codes", "password_reset_tokens",
    "learning_superadmin_role_audit", "learning_superadmin_guide_password_audit", "identity_enrollment_directory",
    "identity_erasure_requests", "identity_erasure_completions",
  ],
  profile: [
    "learning_profiles", "learning_profile_attempts",
    "profile_details", "profile_activity", "profile_signals", "profile_consents", "profile_access_audit",
    "profile_learner_directory", "profile_enrollment_directory",
  ],
  courses: ["content_documents", "content_assets", "learning_study_book_editions", "learning_study_book_locales"],
  reels: ["reels", "reel_likes", "reel_saves", "reel_comments", "reel_interactions", "reel_events"],
  learning: [
    "learning_enrollments", "learning_enrollment_portfolio_files", "learning_work_logs", "learning_work_log_notes",
    "learning_practice_attempts", "learning_game_results", "learning_assessment_attempts", "learning_study_progress", "learning_study_teaching",
    // The assignment pool: Learning assigns guides; Identity decides who is one.
    "learning_internship_guides", "learning_learner_directory",
    // Who opened a learner's assessment report from the admin and guide pages (the reports are Learning's).
    "learning_admin_report_access", "learning_guide_report_access",
  ],
  projects: [
    "learning_guide_project_assignments", "learning_guide_project_targets", "learning_guide_project_submissions",
    "learning_guide_project_submission_files", "projects_learner_directory", "projects_enrollment_directory",
  ],
  communication: [
    "learning_mentorship_messages", "learning_mentorship_message_reactions", "learning_mentorship_questions",
    "learning_mentorship_attachments", "learning_mentorship_thread_reads", "learning_mentorship_notification_preferences",
    "user_chat_keys", "learning_mentorship_thread_keys", "learning_mentorship_key_backups", "learning_mentorship_chat_devices",
    "learning_support_groups", "learning_support_group_members", "learning_support_group_messages",
    "learning_support_group_message_reactions", "learning_support_group_reads", "learning_support_group_questions",
    "learning_support_group_attachments", "user_notifications", "user_notification_preferences", "communication_push_devices",
    "communication_learner_directory", "communication_enrollment_directory", "communication_mentorship_rooms",
  ],
  ai: ["learning_ai_conversations", "learning_ai_messages", "conversations", "messages", "ai_usage"],
  jobhunt: [
    "jobhunt_career_profiles", "jobhunt_qualifications", "jobhunt_career_preferences", "jobhunt_examinations", "jobhunt_sources",
    "jobhunt_notices", "jobhunt_posts", "jobhunt_notice_readings", "jobhunt_notice_syllabi", "jobhunt_saved_jobs",
    "jobhunt_applications", "jobhunt_application_status_history",
  ],
  /**
   * Plumbing every service has its own copy of, in its own database: the outbox it publishes from, the
   * consumer bookkeeping (processed events, parked keys, erased subjects) and shared limits.
   */
  platform: [
    "event_outbox", "event_processed", "event_parked_keys", "erased_subjects", "service_rate_limits", "mail_quota_days",
    "ai_active_requests", "storage_deletions",
  ],
};

export function ownerOfTable(table: string): ServiceName | "platform" | null {
  for (const [owner, tables] of Object.entries(TABLE_OWNERS)) if (tables.includes(table)) return owner as ServiceName | "platform";
  return null;
}
