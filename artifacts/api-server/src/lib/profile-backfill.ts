import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";

/**
 * Builds Profile's tables from the activity the platform already holds, for learners who were
 * active before events existed. Safe to run again: every row has a stable event id, and where a
 * live event has a key the backfill uses the same id, so nothing is counted twice. Metadata only:
 * no message, prompt, comment, reflection or note text is copied.
 */
const SOURCES: { name: string; insert: SQL }[] = [
  { name: "enrollments", insert: sql`
    select 'enrollment.created:' || id, user_id, 'enrollment.created', 'learning', created_at,
      jsonb_build_object('courseId', course_id, 'hours', hours)
    from learning_enrollments` },
  { name: "work logs", insert: sql`
    select 'worklog.created:' || l.id, l.user_id, 'worklog.created', 'learning', (l.date::text || ' 12:00:00+05:30')::timestamptz,
      jsonb_build_object('courseId', e.course_id, 'hours', l.hours, 'date', l.date)
    from learning_work_logs l join learning_enrollments e on e.id = l.enrollment_id` },
  { name: "practice", insert: sql`
    select 'practice.submitted:' || p.id, p.user_id, 'practice.submitted', 'learning', p.submitted_at,
      jsonb_build_object('courseId', p.course_id, 'score', p.score, 'total', jsonb_array_length(p.questions), 'difficulty', p.difficulty,
        'concepts', coalesce((
          select jsonb_agg(jsonb_build_object('concept', q->>'concept', 'correct', coalesce((a->>'selectedIndex')::int = (q->>'correctIndex')::int, false)))
          from jsonb_array_elements(p.questions) q
          left join jsonb_array_elements(coalesce(p.answers, '[]'::jsonb)) a on a->>'questionId' = q->>'id'), '[]'::jsonb))
    from learning_practice_attempts p where p.score is not null and p.submitted_at is not null` },
  { name: "assessments", insert: sql`
    select 'assessment.submitted:' || id, user_id, 'assessment.submitted', 'learning', completed_at, jsonb_build_object('version', version)
    from learning_assessment_attempts where completed_at is not null` },
  { name: "study progress", insert: sql`
    select 'backfill:study:' || user_id || ':' || course_id || ':' || lesson_id, user_id, 'study.progress_saved', 'learning', updated_at,
      jsonb_build_object('courseId', course_id, 'lessonId', lesson_id, 'read', read, 'bookmarked', bookmarked)
    from learning_study_progress` },
  { name: "reels watched", insert: sql`
    select 'backfill:reel-watched:' || id, user_id, 'reel.watched', 'reels', viewed_at, jsonb_build_object('reelId', reel_id, 'watchSeconds', watch_duration_sec)
    from reel_interactions where viewed_at is not null` },
  { name: "reels finished", insert: sql`
    select 'reel.finished:' || user_id || ':' || reel_id, user_id, 'reel.finished', 'reels', completed_at, jsonb_build_object('reelId', reel_id, 'watchSeconds', watch_duration_sec)
    from reel_interactions where completed_at is not null` },
  { name: "reel likes", insert: sql`
    select 'reel.liked:' || user_id || ':' || reel_id, user_id, 'reel.liked', 'reels', created_at, jsonb_build_object('reelId', reel_id)
    from reel_likes` },
  { name: "reel saves", insert: sql`
    select 'reel.saved:' || user_id || ':' || reel_id, user_id, 'reel.saved', 'reels', created_at, jsonb_build_object('reelId', reel_id)
    from reel_saves` },
  { name: "project submissions", insert: sql`
    select 'project.submitted:' || s.id, t.user_id, 'project.submitted', 'projects', s.submitted_at,
      jsonb_build_object('assignmentId', t.assignment_id, 'targetId', t.id)
    from learning_guide_project_submissions s join learning_guide_project_targets t on t.id = s.target_id` },
  { name: "mentorship messages", insert: sql`
    select 'message.sent:' || id, sender_id, 'message.sent', 'communication', created_at,
      jsonb_build_object('channel', 'mentorship', 'kind', kind, 'enrollmentId', enrollment_id)
    from learning_mentorship_messages where sender_id is not null` },
  { name: "support group messages", insert: sql`
    select 'message.sent:' || id, sender_id, 'message.sent', 'communication', created_at,
      jsonb_build_object('channel', 'support_group', 'kind', kind, 'groupId', group_id)
    from learning_support_group_messages where sender_id is not null` },
  { name: "AI questions", insert: sql`
    select 'ai.question_asked:' || m.id, m.user_id, 'ai.question_asked', 'ai', m.created_at,
      jsonb_build_object('tool', m.tool, 'courseId', m.course_id, 'source', coalesce(c.source, 'studio'))
    from learning_ai_messages m left join learning_ai_conversations c on c.id = m.conversation_id where m.role = 'assistant'` },
  { name: "job applications", insert: sql`
    select 'backfill:jobhunt-application:' || id, user_id, 'jobhunt.application_changed', 'jobhunt', updated_at,
      jsonb_build_object('jobId', job_id, 'status', status)
    from jobhunt_applications` },
];

export async function backfillProfile(log: (line: string) => void = () => {}) {
  const details = await db.execute(sql`
    insert into profile_details (learner_id, name, college, discipline, life_stage, role)
    select id, name, college, discipline, life_stage, role from learners
    on conflict (learner_id) do nothing`);
  log(`details: ${details.rowCount ?? 0} added`);
  for (const source of SOURCES) {
    const result = await db.execute(sql`
      insert into profile_activity (event_id, learner_id, type, source, occurred_at, payload)
      ${source.insert}
      on conflict (event_id) do nothing`);
    log(`${source.name}: ${result.rowCount ?? 0} added`);
  }
  const dirty = await db.execute(sql`
    insert into profile_signals (learner_id, dirty_since)
    select distinct learner_id, now() from profile_activity
    on conflict (learner_id) do update set dirty_since = coalesce(profile_signals.dirty_since, now())`);
  log(`signals marked for recomputation: ${dirty.rowCount ?? 0}`);
}
