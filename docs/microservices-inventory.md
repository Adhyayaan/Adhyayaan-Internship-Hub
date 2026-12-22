# Proposed ownership of routes and tables

Companion to the [migration plan](microservices-roadmap.md). Snapshot of the local tree at `b685aa4` on 12 December 2026. These are logical owners. Several modules can stay in one process. Refresh this inventory when an extraction starts. **Partly superseded (21 December 2026):** see [service design](service-design.md). Profile, Courses and Reels are new owners. Learning-profile routes move to Profile, and study book content moves to Courses. Reels (18 handlers, 6 tables) and `learning_work_log_notes` are missing from the counts below.

HTTP paths are relative to `/api`. Links open the current handler or table definition. “Custom” marks a route outside the [OpenAPI document](../lib/api-spec/openapi.yaml) that needs explicit contract coverage. The [WebSocket upgrade](../artifacts/api-server/src/lib/chat-realtime.ts) at `/ws` belongs to Communication and is counted separately. Core handles edge policy, administrative orchestration and identity. Each domain still owns its business rules.

| Module | HTTP routes | Custom | Tables |
| --- | ---: | ---: | ---: |
| [Core](#core) | 32 | 2 | 10 |
| [Learning](#learning) | 32 | 0 | 9 |
| [Content](#content) | 15 | 1 | 4 |
| [Projects](#projects) | 10 | 1 | 4 |
| [Communication](#communication) | 34 | 2 | 17 |
| [AI](#ai) | 11 | 2 | 4 |
| [Notifications](#notifications) | 6 | 0 | 2 |
| [JobHunt](#jobhunt) | 30 | 0 | 12 |
| **Total** | **170** | **8** | **62** |

## Core

Core coordinates cross-domain reports and role changes. Learning owns enrollment assignment state. Administrative commands should use the respective domain interfaces.

| HTTP handler | OpenAPI operation |
| --- | --- |
| [`POST /admin/enrollments/{id}/assign-guide`](../artifacts/api-server/src/routes/admin.ts#L261) | `assignAdminGuide` |
| [`GET /admin/guides`](../artifacts/api-server/src/routes/admin.ts#L160) | `listAdminGuides` |
| [`POST /admin/guides`](../artifacts/api-server/src/routes/admin.ts#L198) | `provisionAdminGuide` |
| [`PATCH /admin/guides/{id}`](../artifacts/api-server/src/routes/admin.ts#L230) | `updateAdminGuide` |
| [`GET /admin/learners`](../artifacts/api-server/src/routes/admin.ts#L63) | `listAdminLearners` |
| [`GET /admin/learners/{id}`](../artifacts/api-server/src/routes/admin.ts#L90) | `getAdminLearner` |
| [`GET /admin/learners/{id}/reports/{reportId}`](../artifacts/api-server/src/routes/admin.ts#L149) | `getAdminLearningReport` |
| [`GET /auth/google`](../artifacts/api-server/src/routes/auth.ts#L247) | `getGoogleAccount` |
| [`DELETE /auth/google`](../artifacts/api-server/src/routes/auth.ts#L252) | `disconnectGoogleAccount` |
| [`GET /auth/google/callback`](../artifacts/api-server/src/routes/auth.ts#L354) | Custom |
| [`GET /auth/google/start`](../artifacts/api-server/src/routes/auth.ts#L346) | Custom |
| [`POST /auth/initial-password`](../artifacts/api-server/src/routes/auth.ts#L123) | `completeInitialPasswordChange` |
| [`POST /auth/login`](../artifacts/api-server/src/routes/auth.ts#L113) | `login` |
| [`POST /auth/logout`](../artifacts/api-server/src/routes/auth.ts#L395) | `logout` |
| [`GET /auth/me`](../artifacts/api-server/src/routes/auth.ts#L42) | `getSession` |
| [`POST /auth/password/forgot`](../artifacts/api-server/src/routes/auth.ts#L179) | `requestPasswordReset` |
| [`POST /auth/password/reset`](../artifacts/api-server/src/routes/auth.ts#L203) | `resetPassword` |
| [`POST /auth/password/reset/check`](../artifacts/api-server/src/routes/auth.ts#L197) | `checkPasswordResetToken` |
| [`POST /auth/profile`](../artifacts/api-server/src/routes/auth.ts#L262) | `completeProfile` |
| [`GET /auth/providers`](../artifacts/api-server/src/routes/auth.ts#L243) | `getAuthProviders` |
| [`POST /auth/register`](../artifacts/api-server/src/routes/auth.ts#L85) | `register` |
| [`POST /auth/register/code`](../artifacts/api-server/src/routes/auth.ts#L45) | `requestRegistrationCode` |
| [`GET /guide/dashboard`](../artifacts/api-server/src/routes/guide.ts#L19) | `getGuideDashboard` |
| [`GET /guide/learners/{learnerId}/reports/{reportId}`](../artifacts/api-server/src/routes/guide.ts#L150) | `getGuideLearningReport` |
| [`GET /healthz`](../artifacts/api-server/src/routes/health.ts#L6) | `healthCheck` |
| [`GET /superadmin/accounts`](../artifacts/api-server/src/routes/superadmin.ts#L595) | `listSuperadminAccounts` |
| [`PATCH /superadmin/accounts/{id}/role`](../artifacts/api-server/src/routes/superadmin.ts#L634) | `updateSuperadminAccountRole` |
| [`GET /superadmin/analytics`](../artifacts/api-server/src/routes/superadmin.ts#L207) | `getSuperadminAnalytics` |
| [`GET /superadmin/enrollments`](../artifacts/api-server/src/routes/superadmin.ts#L59) | `listSuperadminEnrollments` |
| [`GET /superadmin/guides`](../artifacts/api-server/src/routes/superadmin.ts#L313) | `listSuperadminGuides` |
| [`POST /superadmin/guides`](../artifacts/api-server/src/routes/superadmin.ts#L460) | `createSuperadminGuide` |
| [`POST /superadmin/guides/{id}/temporary-password`](../artifacts/api-server/src/routes/superadmin.ts#L550) | `resetSuperadminGuidePassword` |

| PostgreSQL table | Drizzle export |
| --- | --- |
| [`learner_sessions`](../lib/db/src/schema/learning.ts#L19) | `learnerSessions` |
| [`learners`](../lib/db/src/schema/learning.ts#L4) | `learners` |
| [`learning_admin_report_access`](../lib/db/src/schema/admin-audit.ts#L6) | `adminReportAccess` |
| [`learning_guide_report_access`](../lib/db/src/schema/admin-audit.ts#L14) | `guideReportAccess` |
| [`learning_internship_guides`](../lib/db/src/schema/guides.ts#L5) | `internshipGuides` |
| [`learning_superadmin_guide_password_audit`](../lib/db/src/schema/admin-audit.ts#L31) | `superadminGuidePasswordAudit` |
| [`learning_superadmin_role_audit`](../lib/db/src/schema/admin-audit.ts#L22) | `superadminRoleAudit` |
| [`oauth_accounts`](../lib/db/src/schema/learning.ts#L30) | `oauthAccounts` |
| [`password_reset_tokens`](../lib/db/src/schema/learning.ts#L116) | `passwordResetTokens` |
| [`signup_codes`](../lib/db/src/schema/learning.ts#L104) | `signupCodes` |

## Learning

| HTTP handler | OpenAPI operation |
| --- | --- |
| [`GET /assessment`](../artifacts/api-server/src/routes/assessment.ts#L20) | `getAssessment` |
| [`POST /assessment/attempts`](../artifacts/api-server/src/routes/assessment.ts#L32) | `startAssessment` |
| [`PATCH /assessment/attempts/{id}`](../artifacts/api-server/src/routes/assessment.ts#L55) | `saveAssessmentAnswer` |
| [`POST /assessment/attempts/{id}/submit`](../artifacts/api-server/src/routes/assessment.ts#L89) | `submitAssessment` |
| [`GET /assessment/reports/{id}`](../artifacts/api-server/src/routes/assessment.ts#L113) | `getLearningReport` |
| [`GET /dashboard`](../artifacts/api-server/src/routes/learning.ts#L41) | `getDashboard` |
| [`GET /enrollments`](../artifacts/api-server/src/routes/learning.ts#L56) | `listEnrollments` |
| [`POST /enrollments`](../artifacts/api-server/src/routes/learning.ts#L59) | `enroll` |
| [`PATCH /enrollments/{id}`](../artifacts/api-server/src/routes/learning.ts#L134) | `updateEnrollment` |
| [`POST /enrollments/{id}/uploads`](../artifacts/api-server/src/routes/learning.ts#L113) | `requestPortfolioUpload` |
| [`GET /learning-profile`](../artifacts/api-server/src/routes/learning-profile.ts#L43) | `getLearningProfile` |
| [`PATCH /learning-profile/attempts/{id}`](../artifacts/api-server/src/routes/learning-profile.ts#L115) | `saveLearningProfileResponses` |
| [`POST /learning-profile/attempts/{id}/submit`](../artifacts/api-server/src/routes/learning-profile.ts#L138) | `submitLearningProfileAttempt` |
| [`POST /learning-profile/consent`](../artifacts/api-server/src/routes/learning-profile.ts#L57) | `saveLearningProfileConsent` |
| [`PUT /learning-profile/context`](../artifacts/api-server/src/routes/learning-profile.ts#L73) | `saveLearningProfileContext` |
| [`POST /learning-profile/feedback`](../artifacts/api-server/src/routes/learning-profile.ts#L186) | `saveLearningProfileFeedback` |
| [`GET /learning-profile/learners/{id}`](../artifacts/api-server/src/routes/learning-profile.ts#L26) | `getLearnerProfileSummary` |
| [`GET /learning-profile/recommendations`](../artifacts/api-server/src/routes/learning-profile.ts#L47) | `getProfileCourseMatches` |
| [`GET /learning-profile/report`](../artifacts/api-server/src/routes/learning-profile.ts#L197) | `getLearningProfileReport` |
| [`POST /learning-profile/sittings/{sitting}/start`](../artifacts/api-server/src/routes/learning-profile.ts#L90) | `startLearningProfileSitting` |
| [`POST /learning-profile/skip`](../artifacts/api-server/src/routes/learning-profile.ts#L52) | `skipLearningProfile` |
| [`GET /logs`](../artifacts/api-server/src/routes/learning.ts#L257) | `listLogs` |
| [`POST /logs`](../artifacts/api-server/src/routes/learning.ts#L260) | `createLog` |
| [`DELETE /logs/{id}`](../artifacts/api-server/src/routes/learning.ts#L297) | `deleteLog` |
| [`GET /practice`](../artifacts/api-server/src/routes/ai.ts#L210) | `listPractice` |
| [`POST /practice`](../artifacts/api-server/src/routes/ai.ts#L216) | `startPractice` |
| [`POST /practice/{id}/submit`](../artifacts/api-server/src/routes/ai.ts#L244) | `submitPractice` |
| [`GET /projects/portfolio-files/{fileId}`](../artifacts/api-server/src/routes/learning.ts#L225) | `downloadPortfolioFile` |
| [`GET /study/{courseId}`](../artifacts/api-server/src/routes/study.ts#L18) | `getStudyBook` |
| [`GET /study/{courseId}/bn`](../artifacts/api-server/src/routes/study.ts#L32) | `getStudyBookBengali` |
| [`PATCH /study/{courseId}/progress`](../artifacts/api-server/src/routes/study.ts#L46) | `saveStudyProgress` |
| [`POST /study/{courseId}/teach`](../artifacts/api-server/src/routes/study.ts#L66) | `teachStudy` |

| PostgreSQL table | Drizzle export |
| --- | --- |
| [`learning_assessment_attempts`](../lib/db/src/schema/assessment.ts#L6) | `assessmentAttempts` |
| [`learning_enrollment_portfolio_files`](../lib/db/src/schema/portfolio-files.ts#L5) | `enrollmentPortfolioFiles` |
| [`learning_enrollments`](../lib/db/src/schema/learning.ts#L46) | `enrollments` |
| [`learning_practice_attempts`](../lib/db/src/schema/practice.ts#L15) | `practiceAttempts` |
| [`learning_profile_attempts`](../lib/db/src/schema/learning-profile.ts#L9) | `learningProfileAttempts` |
| [`learning_profiles`](../lib/db/src/schema/learning-profile.ts#L28) | `learningProfiles` |
| [`learning_study_progress`](../lib/db/src/schema/study.ts#L5) | `studyProgress` |
| [`learning_study_teaching`](../lib/db/src/schema/study.ts#L16) | `studyTeaching` |
| [`learning_work_logs`](../lib/db/src/schema/learning.ts#L63) | `workLogs` |

## Content

| HTTP handler | OpenAPI operation |
| --- | --- |
| [`GET /courses`](../artifacts/api-server/src/routes/learning.ts#L34) | `listCourses` |
| [`GET /courses/{id}`](../artifacts/api-server/src/routes/learning.ts#L35) | `getCourse` |
| [`GET /guide/study-books`](../artifacts/api-server/src/routes/study-books.ts#L258) | `listGuideStudyBooks` |
| [`GET /guide/study-books/{courseId}`](../artifacts/api-server/src/routes/study-books.ts#L294) | `getGuideStudyBook` |
| [`POST /guide/study-books/{courseId}/draft`](../artifacts/api-server/src/routes/study-books.ts#L314) | `createGuideStudyBookDraft` |
| [`PATCH /guide/study-books/{courseId}/draft`](../artifacts/api-server/src/routes/study-books.ts#L358) | `updateGuideStudyBookDraft` |
| [`GET /guide/study-books/{courseId}/locales/{language}`](../artifacts/api-server/src/routes/study-books.ts#L304) | `getGuideStudyBookLocale` |
| [`POST /guide/study-books/{courseId}/publish`](../artifacts/api-server/src/routes/study-books.ts#L410) | `publishGuideStudyBookDraft` |
| [`GET /study-books/{courseId}`](../artifacts/api-server/src/routes/study-books.ts#L238) | `getCourseStudyBook` |
| [`GET /study-books/{courseId}/locales/{language}`](../artifacts/api-server/src/routes/study-books.ts#L248) | `getCourseStudyBookLocale` |
| [`GET /study-books/{courseId}/preview`](../artifacts/api-server/src/routes/study-books.ts#L227) | `getCourseStudyBookPreview` |
| [`GET /study-images/{name}`](../artifacts/api-server/src/routes/study-images.ts#L9) | Custom |
| [`GET /study-media/01/{file}`](../artifacts/api-server/src/routes/study-media.ts#L42) | `getStudyMedia` |
| [`GET /study-media/books/{courseId}/{slotId}/{kind}`](../artifacts/api-server/src/routes/study-media.ts#L83) | `getStudyBookVideo` |
| [`GET /study-media/mentor-avatar.png`](../artifacts/api-server/src/routes/study-media.ts#L37) | `getStudyMentorAvatar` |

| PostgreSQL table | Drizzle export |
| --- | --- |
| [`content_assets`](../lib/db/src/schema/content.ts#L17) | `contentAssets` |
| [`content_documents`](../lib/db/src/schema/content.ts#L8) | `contentDocuments` |
| [`learning_study_book_editions`](../lib/db/src/schema/study-books.ts#L148) | `studyBookEditions` |
| [`learning_study_book_locales`](../lib/db/src/schema/study-books.ts#L172) | `studyBookLocales` |

## Projects

| HTTP handler | OpenAPI operation |
| --- | --- |
| [`GET /guide/projects`](../artifacts/api-server/src/routes/project-work.ts#L399) | `listGuideProjects` |
| [`POST /guide/projects`](../artifacts/api-server/src/routes/project-work.ts#L405) | `createGuideProjectAssignment` |
| [`POST /guide/projects/generate`](../artifacts/api-server/src/routes/project-work.ts#L297) | `generateGuideProjectBrief` |
| [`POST /guide/projects/submissions/{submissionId}/evaluate`](../artifacts/api-server/src/routes/project-work.ts#L578) | `retryGuideProjectEvaluation` |
| [`PATCH /guide/projects/{assignmentId}`](../artifacts/api-server/src/routes/project-work.ts#L459) | `updateGuideProjectAssignment` |
| [`GET /projects/assignments`](../artifacts/api-server/src/routes/project-work.ts#L611) | `listStudentProjectAssignments` |
| [`POST /projects/assignments/{targetId}/submissions`](../artifacts/api-server/src/routes/project-work.ts#L691) | `submitStudentProject` |
| [`PUT /projects/assignments/{targetId}/upload-content`](../artifacts/api-server/src/routes/project-work.ts#L640) | Custom |
| [`POST /projects/assignments/{targetId}/uploads`](../artifacts/api-server/src/routes/project-work.ts#L661) | `requestStudentProjectUpload` |
| [`GET /projects/attachments/{attachmentId}`](../artifacts/api-server/src/routes/project-work.ts#L786) | `downloadProjectAttachment` |

| PostgreSQL table | Drizzle export |
| --- | --- |
| [`learning_guide_project_assignments`](../lib/db/src/schema/projects.ts#L23) | `guideProjectAssignments` |
| [`learning_guide_project_submission_files`](../lib/db/src/schema/projects.ts#L65) | `guideProjectSubmissionFiles` |
| [`learning_guide_project_submissions`](../lib/db/src/schema/projects.ts#L49) | `guideProjectSubmissions` |
| [`learning_guide_project_targets`](../lib/db/src/schema/projects.ts#L37) | `guideProjectTargets` |

## Communication

Keep the legacy mentorship notification preference readable until the Notifications module has reconciled it with current preferences.

| HTTP handler | OpenAPI operation |
| --- | --- |
| [`POST /guide/support-groups`](../artifacts/api-server/src/routes/support-groups.ts#L429) | `createGuideSupportGroup` |
| [`PATCH /guide/support-groups/{groupId}/members`](../artifacts/api-server/src/routes/support-groups.ts#L498) | `updateGuideSupportGroupMembers` |
| [`GET /guide/support-review`](../artifacts/api-server/src/routes/support-groups.ts#L315) | `getGuideSupportReview` |
| [`GET /mentorship/attachments/{attachmentId}`](../artifacts/api-server/src/routes/mentorship.ts#L1264) | `downloadMentorshipAttachment` |
| [`GET /mentorship/chat-key`](../artifacts/api-server/src/routes/mentorship.ts#L1015) | `getMyChatKey` |
| [`PUT /mentorship/chat-key`](../artifacts/api-server/src/routes/mentorship.ts#L1025) | `saveMyChatKey` |
| [`GET /mentorship/chat-secret`](../artifacts/api-server/src/routes/mentorship.ts#L1000) | `getMyChatSecret` |
| [`PUT /mentorship/devices/{deviceId}`](../artifacts/api-server/src/routes/mentorship.ts#L107) | `registerMentorshipDevice` |
| [`GET /mentorship/notification-preference`](../artifacts/api-server/src/routes/mentorship.ts#L342) | `getMentorshipNotificationPreference` |
| [`PUT /mentorship/notification-preference`](../artifacts/api-server/src/routes/mentorship.ts#L352) | `updateMentorshipNotificationPreference` |
| [`GET /mentorship/threads`](../artifacts/api-server/src/routes/mentorship.ts#L265) | `listMentorshipThreads` |
| [`PUT /mentorship/threads/{conversationId}/upload-content`](../artifacts/api-server/src/routes/mentorship.ts#L590) | Custom |
| [`GET /mentorship/threads/{enrollmentId}/keys`](../artifacts/api-server/src/routes/mentorship.ts#L1139) | `getMentorshipThreadKeys` |
| [`PUT /mentorship/threads/{enrollmentId}/keys`](../artifacts/api-server/src/routes/mentorship.ts#L1179) | `backUpMentorshipThreadKey` |
| [`POST /mentorship/threads/{enrollmentId}/meet-events`](../artifacts/api-server/src/routes/mentorship.ts#L632) | `createMentorshipMeetEvent` |
| [`GET /mentorship/threads/{enrollmentId}/messages`](../artifacts/api-server/src/routes/mentorship.ts#L455) | `listMentorshipMessages` |
| [`POST /mentorship/threads/{enrollmentId}/messages`](../artifacts/api-server/src/routes/mentorship.ts#L688) | `sendMentorshipMessage` |
| [`PATCH /mentorship/threads/{enrollmentId}/messages/{messageId}`](../artifacts/api-server/src/routes/mentorship.ts#L832) | `editMentorshipMessage` |
| [`DELETE /mentorship/threads/{enrollmentId}/messages/{messageId}`](../artifacts/api-server/src/routes/mentorship.ts#L890) | `deleteMentorshipMessage` |
| [`POST /mentorship/threads/{enrollmentId}/messages/{messageId}/encrypt`](../artifacts/api-server/src/routes/mentorship.ts#L1214) | `reencryptMentorshipMessage` |
| [`PUT /mentorship/threads/{enrollmentId}/messages/{messageId}/reactions`](../artifacts/api-server/src/routes/mentorship.ts#L928) | `toggleMentorshipMessageReaction` |
| [`POST /mentorship/threads/{enrollmentId}/questions/{questionId}/responses`](../artifacts/api-server/src/routes/mentorship.ts#L517) | `answerMentorshipQuestion` |
| [`POST /mentorship/threads/{enrollmentId}/read`](../artifacts/api-server/src/routes/mentorship.ts#L478) | `markMentorshipThreadRead` |
| [`POST /mentorship/threads/{enrollmentId}/uploads`](../artifacts/api-server/src/routes/mentorship.ts#L595) | `requestMentorshipUpload` |
| [`GET /support-groups`](../artifacts/api-server/src/routes/support-groups.ts#L610) | `listSupportGroups` |
| [`GET /support-groups/attachments/{attachmentId}`](../artifacts/api-server/src/routes/support-groups.ts#L1088) | `downloadSupportGroupAttachment` |
| [`PUT /support-groups/{conversationId}/upload-content`](../artifacts/api-server/src/routes/support-groups.ts#L651) | Custom |
| [`GET /support-groups/{groupId}/messages`](../artifacts/api-server/src/routes/support-groups.ts#L628) | `listSupportGroupMessages` |
| [`POST /support-groups/{groupId}/messages`](../artifacts/api-server/src/routes/support-groups.ts#L691) | `sendSupportGroupMessage` |
| [`PATCH /support-groups/{groupId}/messages/{messageId}`](../artifacts/api-server/src/routes/support-groups.ts#L864) | `editSupportGroupMessage` |
| [`DELETE /support-groups/{groupId}/messages/{messageId}`](../artifacts/api-server/src/routes/support-groups.ts#L910) | `deleteSupportGroupMessage` |
| [`PUT /support-groups/{groupId}/messages/{messageId}/reactions`](../artifacts/api-server/src/routes/support-groups.ts#L950) | `toggleSupportGroupMessageReaction` |
| [`POST /support-groups/{groupId}/questions/{questionId}/responses`](../artifacts/api-server/src/routes/support-groups.ts#L1007) | `answerSupportGroupQuestion` |
| [`POST /support-groups/{groupId}/uploads`](../artifacts/api-server/src/routes/support-groups.ts#L656) | `requestSupportGroupUpload` |

| PostgreSQL table | Drizzle export |
| --- | --- |
| [`learning_mentorship_attachments`](../lib/db/src/schema/mentorship.ts#L42) | `mentorshipAttachments` |
| [`learning_mentorship_chat_devices`](../lib/db/src/schema/mentorship.ts#L118) | `mentorshipChatDevices` |
| [`learning_mentorship_key_backups`](../lib/db/src/schema/mentorship.ts#L106) | `mentorshipKeyBackups` |
| [`learning_mentorship_message_reactions`](../lib/db/src/schema/mentorship.ts#L26) | `mentorshipMessageReactions` |
| [`learning_mentorship_messages`](../lib/db/src/schema/mentorship.ts#L5) | `mentorshipMessages` |
| [`learning_mentorship_notification_preferences`](../lib/db/src/schema/mentorship.ts#L67) | `mentorshipNotificationPreferences` |
| [`learning_mentorship_questions`](../lib/db/src/schema/mentorship.ts#L36) | `mentorshipQuestions` |
| [`learning_mentorship_thread_keys`](../lib/db/src/schema/mentorship.ts#L91) | `mentorshipThreadKeys` |
| [`learning_mentorship_thread_reads`](../lib/db/src/schema/mentorship.ts#L58) | `mentorshipThreadReads` |
| [`learning_support_group_attachments`](../lib/db/src/schema/support-groups.ts#L81) | `supportGroupAttachments` |
| [`learning_support_group_members`](../lib/db/src/schema/support-groups.ts#L27) | `supportGroupMembers` |
| [`learning_support_group_message_reactions`](../lib/db/src/schema/support-groups.ts#L56) | `supportGroupMessageReactions` |
| [`learning_support_group_messages`](../lib/db/src/schema/support-groups.ts#L38) | `supportGroupMessages` |
| [`learning_support_group_questions`](../lib/db/src/schema/support-groups.ts#L75) | `supportGroupQuestions` |
| [`learning_support_group_reads`](../lib/db/src/schema/support-groups.ts#L66) | `supportGroupReads` |
| [`learning_support_groups`](../lib/db/src/schema/support-groups.ts#L15) | `supportGroups` |
| [`user_chat_keys`](../lib/db/src/schema/mentorship.ts#L77) | `userChatKeys` |

## AI

Check usage and retention of the generic `conversations` and `messages` tables before moving them. Keep them distinct from the learning AI history. Practice routes in `ai.ts` belong to Learning.

| HTTP handler | OpenAPI operation |
| --- | --- |
| [`POST /adhya/agent`](../artifacts/api-server/src/routes/adhya.ts#L16) | `askAdhyaAgent` |
| [`GET /ai/conversations`](../artifacts/api-server/src/routes/ai.ts#L29) | `listAiConversations` |
| [`DELETE /ai/conversations/{id}`](../artifacts/api-server/src/routes/ai.ts#L62) | `deleteAiConversation` |
| [`GET /ai/conversations/{id}/messages`](../artifacts/api-server/src/routes/ai.ts#L48) | `listAiConversationMessages` |
| [`POST /ai/live/sessions`](../artifacts/api-server/src/routes/live.ts#L180) | `startLiveSession` |
| [`POST /ai/live/sessions/{id}/report`](../artifacts/api-server/src/routes/live.ts#L286) | `reportLiveSession` |
| [`GET /ai/live/usage`](../artifacts/api-server/src/routes/live.ts#L176) | `getLiveUsage` |
| [`GET /ai/messages`](../artifacts/api-server/src/routes/ai.ts#L19) | `listAiMessages` |
| [`POST /ai/messages`](../artifacts/api-server/src/routes/ai.ts#L161) | `askAi` |
| [`POST /ai/messages/stream`](../artifacts/api-server/src/routes/ai.ts#L182) | Custom |
| [`POST /ai/speech`](../artifacts/api-server/src/routes/speech.ts#L66) | Custom |

| PostgreSQL table | Drizzle export |
| --- | --- |
| [`conversations`](../lib/db/src/schema/conversations.ts#L5) | `conversations` |
| [`learning_ai_conversations`](../lib/db/src/schema/learning.ts#L73) | `aiConversations` |
| [`learning_ai_messages`](../lib/db/src/schema/learning.ts#L83) | `aiMessages` |
| [`messages`](../lib/db/src/schema/messages.ts#L7) | `messages` |

## Notifications

| HTTP handler | OpenAPI operation |
| --- | --- |
| [`GET /notifications`](../artifacts/api-server/src/routes/notifications.ts#L36) | `listNotifications` |
| [`POST /notifications/announcements`](../artifacts/api-server/src/routes/notifications.ts#L150) | `createNotificationAnnouncement` |
| [`GET /notifications/preferences`](../artifacts/api-server/src/routes/notifications.ts#L114) | `getNotificationPreferences` |
| [`PUT /notifications/preferences`](../artifacts/api-server/src/routes/notifications.ts#L120) | `updateNotificationPreferences` |
| [`POST /notifications/read-all`](../artifacts/api-server/src/routes/notifications.ts#L106) | `markAllNotificationsRead` |
| [`PATCH /notifications/{id}/read`](../artifacts/api-server/src/routes/notifications.ts#L61) | `markNotificationRead` |

| PostgreSQL table | Drizzle export |
| --- | --- |
| [`user_notification_preferences`](../lib/db/src/schema/notifications.ts#L22) | `userNotificationPreferences` |
| [`user_notifications`](../lib/db/src/schema/notifications.ts#L5) | `userNotifications` |

## JobHunt

| HTTP handler | OpenAPI operation |
| --- | --- |
| [`GET /jobhunt/applications`](../artifacts/api-server/src/routes/jobhunt-applications.ts#L51) | `listJobhuntApplications` |
| [`POST /jobhunt/applications`](../artifacts/api-server/src/routes/jobhunt-applications.ts#L75) | `createJobhuntApplication` |
| [`PATCH /jobhunt/applications/{id}`](../artifacts/api-server/src/routes/jobhunt-applications.ts#L114) | `updateJobhuntApplication` |
| [`DELETE /jobhunt/applications/{id}`](../artifacts/api-server/src/routes/jobhunt-applications.ts#L157) | `deleteJobhuntApplication` |
| [`GET /jobhunt/exams`](../artifacts/api-server/src/routes/jobhunt-exams.ts#L15) | `listJobhuntExams` |
| [`GET /jobhunt/exams/{id}`](../artifacts/api-server/src/routes/jobhunt-exams.ts#L38) | `getJobhuntExam` |
| [`GET /jobhunt/insights`](../artifacts/api-server/src/routes/jobhunt-study.ts#L24) | `getJobhuntInsights` |
| [`GET /jobhunt/jobs`](../artifacts/api-server/src/routes/jobhunt-jobs.ts#L31) | `listJobhuntJobs` |
| [`GET /jobhunt/jobs/{id}`](../artifacts/api-server/src/routes/jobhunt-jobs.ts#L80) | `getJobhuntJob` |
| [`GET /jobhunt/jobs/{id}/syllabus`](../artifacts/api-server/src/routes/jobhunt-study.ts#L71) | `getJobhuntJobSyllabus` |
| [`GET /jobhunt/profile`](../artifacts/api-server/src/routes/jobhunt-profile.ts#L154) | `getJobhuntProfile` |
| [`PATCH /jobhunt/profile`](../artifacts/api-server/src/routes/jobhunt-profile.ts#L158) | `updateJobhuntProfile` |
| [`PUT /jobhunt/profile/preferences`](../artifacts/api-server/src/routes/jobhunt-profile.ts#L190) | `updateJobhuntPreferences` |
| [`POST /jobhunt/profile/qualifications`](../artifacts/api-server/src/routes/jobhunt-profile.ts#L210) | `createJobhuntQualification` |
| [`PATCH /jobhunt/profile/qualifications/{id}`](../artifacts/api-server/src/routes/jobhunt-profile.ts#L251) | `updateJobhuntQualification` |
| [`DELETE /jobhunt/profile/qualifications/{id}`](../artifacts/api-server/src/routes/jobhunt-profile.ts#L294) | `deleteJobhuntQualification` |
| [`GET /jobhunt/saved-jobs`](../artifacts/api-server/src/routes/jobhunt-jobs.ts#L93) | `listJobhuntSavedJobs` |
| [`POST /jobhunt/saved-jobs/{jobId}`](../artifacts/api-server/src/routes/jobhunt-jobs.ts#L120) | `saveJobhuntJob` |
| [`DELETE /jobhunt/saved-jobs/{jobId}`](../artifacts/api-server/src/routes/jobhunt-jobs.ts#L140) | `removeJobhuntSavedJob` |
| [`GET /jobhunt/syllabus`](../artifacts/api-server/src/routes/jobhunt-study.ts#L52) | `getJobhuntSavedSyllabus` |
| [`GET /superadmin/jobhunt/notices`](../artifacts/api-server/src/routes/superadmin-jobhunt.ts#L179) | `listSuperadminJobhuntNotices` |
| [`POST /superadmin/jobhunt/notices`](../artifacts/api-server/src/routes/superadmin-jobhunt.ts#L220) | `createSuperadminJobhuntNotice` |
| [`POST /superadmin/jobhunt/notices/bulk-publish`](../artifacts/api-server/src/routes/superadmin-jobhunt.ts#L323) | `bulkPublishSuperadminJobhuntNotices` |
| [`PATCH /superadmin/jobhunt/notices/{id}`](../artifacts/api-server/src/routes/superadmin-jobhunt.ts#L258) | `updateSuperadminJobhuntNotice` |
| [`POST /superadmin/jobhunt/notices/{id}/read`](../artifacts/api-server/src/routes/superadmin-jobhunt.ts#L409) | `readSuperadminJobhuntNotice` |
| [`PATCH /superadmin/jobhunt/notices/{id}/verification`](../artifacts/api-server/src/routes/superadmin-jobhunt.ts#L425) | `verifySuperadminJobhuntNotice` |
| [`GET /superadmin/jobhunt/sources`](../artifacts/api-server/src/routes/superadmin-jobhunt-sources.ts#L24) | `listSuperadminJobhuntSources` |
| [`POST /superadmin/jobhunt/sources`](../artifacts/api-server/src/routes/superadmin-jobhunt-sources.ts#L43) | `createSuperadminJobhuntSource` |
| [`PATCH /superadmin/jobhunt/sources/{id}`](../artifacts/api-server/src/routes/superadmin-jobhunt-sources.ts#L77) | `updateSuperadminJobhuntSource` |
| [`POST /superadmin/jobhunt/sources/{id}/refresh`](../artifacts/api-server/src/routes/superadmin-jobhunt-sources.ts#L90) | `refreshSuperadminJobhuntSource` |

| PostgreSQL table | Drizzle export |
| --- | --- |
| [`jobhunt_application_status_history`](../lib/db/src/schema/jobhunt.ts#L300) | `careerApplicationStatusHistory` |
| [`jobhunt_applications`](../lib/db/src/schema/jobhunt.ts#L285) | `careerApplications` |
| [`jobhunt_career_preferences`](../lib/db/src/schema/jobhunt.ts#L68) | `careerPreferences` |
| [`jobhunt_career_profiles`](../lib/db/src/schema/jobhunt.ts#L17) | `careerProfiles` |
| [`jobhunt_examinations`](../lib/db/src/schema/jobhunt.ts#L81) | `jobhuntExams` |
| [`jobhunt_notice_readings`](../lib/db/src/schema/jobhunt.ts#L229) | `jobhuntNoticeReadings` |
| [`jobhunt_notice_syllabi`](../lib/db/src/schema/jobhunt.ts#L257) | `jobhuntNoticeSyllabi` |
| [`jobhunt_notices`](../lib/db/src/schema/jobhunt.ts#L128) | `jobhuntNotices` |
| [`jobhunt_posts`](../lib/db/src/schema/jobhunt.ts#L194) | `jobhuntPosts` |
| [`jobhunt_qualifications`](../lib/db/src/schema/jobhunt.ts#L42) | `careerQualifications` |
| [`jobhunt_saved_jobs`](../lib/db/src/schema/jobhunt.ts#L276) | `savedCareerJobs` |
| [`jobhunt_sources`](../lib/db/src/schema/jobhunt.ts#L102) | `jobhuntSources` |
