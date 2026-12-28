// Pure helpers shared with the web app. They live in artifacts/adhyayaan/src/lib and must stay free of
// browser and web-UI imports, so both apps run the same rules (formatting, pacing, life stages, dates).
export * from '../../adhyayaan/src/lib/format';
export * from '../../adhyayaan/src/lib/life-stage';
export * from '../../adhyayaan/src/lib/date-format';
export * from '../../adhyayaan/src/components/dashboard/metrics';
export * from '../../adhyayaan/src/lib/learning-profile-progress';
export { fmtDate as fmtProfileDate, tr as profileText, LANG_NAMES, LANG_TAGS, CONTEXT_ORDER, contextQuestions, type ContextKey, type Lang, type UiKey } from '../../adhyayaan/src/lib/learning-profile-i18n';
export { reportSummary } from '../../adhyayaan/src/components/assessment/report-summary';
export * from '../../adhyayaan/src/components/explore/catalogue';
export { readerOptions, outlineOptions, lessonOptions } from '../../adhyayaan/src/lib/study-queries';
export { savedLanguage } from '../../adhyayaan/src/lib/study-cache';
export { fmtHours as journalHours, groupByMonth, journalSummary, localToday, maxWeekOffset, shiftDay, sortNewestFirst, weekDays } from '../../adhyayaan/src/components/logbook/journal';
export { initials, noteTime } from '../../adhyayaan/src/lib/logbook-notes';
export * from '../../adhyayaan/src/lib/projects';
export * from '../../adhyayaan/src/lib/project-rubric';
export * from '../../adhyayaan/src/lib/project-stage';
export { isLongMarkdown, toPreview } from '../../adhyayaan/src/lib/markdown-preview';
export { DIFF, MAX_QUESTION_COUNT, MIN_QUESTION_COUNT, SKILLS, conceptState, conceptStats, levelStats, solutionBlocks, type LevelStats } from '../../adhyayaan/src/components/practice/stats';
export { mergeProgress, readerKey } from '../../adhyayaan/src/lib/study-cache';
export { orderedLessons, type FlatLesson } from '../../adhyayaan/src/lib/study-order';
export { studyText, localizeDesign, type StudyText } from '../../adhyayaan/src/lib/study-i18n';
export { lessonLabels, wordsFor, type DesignWords } from '../../adhyayaan/src/components/study/designs/words';
export * from '../../adhyayaan/src/components/app/coach-prompt';
export { AI_LANGS, type AiLang } from '../../adhyayaan/src/lib/ai-languages';
export { REEL_LANGUAGES, REEL_SPEEDS, formatCount, formatReelDuration, hashtagText, reelLanguageLabel, reelShareUrl, speedLabel, timeAgo, type ReelLanguageFilter, type ReelSpeed } from '../../adhyayaan/src/lib/reels';
export { newWatchState, reelLinkHref, watchEnded, watchStep, type LinkedResource, type ReelEvent } from '../../adhyayaan/src/lib/reel-learning';
export {
  PACE_ORDER, WEEKS, ago, average, courseHealth, firstName as guideFirstName, greeting, initials as guideInitials, lastWeekDays, pct, plural,
  streaks, summarise, weeklyHours, fromKey as guideFromKey, daysBetween as guideDaysBetween, startOfToday as guideToday,
  type CourseHealth, type Flag, type FlagKind, type Pace, type ProjectRow, type Summary,
} from '../../adhyayaan/src/components/guide/summary';
export { BLOCK_OPTIONS, freshBlock, isSafeMediaUrl, languageName, sameLearningStructure } from '../../adhyayaan/src/components/guide/curriculum';
export { LOG_NOTE_MAX, noteCharsLeft } from '../../adhyayaan/src/lib/logbook-notes';
export * from '../../adhyayaan/src/lib/notification-groups';
