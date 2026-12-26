// Pure helpers shared with the web app. They live in artifacts/adhyayaan/src/lib and must stay free of
// browser and web-UI imports, so both apps run the same rules (formatting, pacing, life stages, dates).
export * from '../../adhyayaan/src/lib/format';
export * from '../../adhyayaan/src/lib/life-stage';
export * from '../../adhyayaan/src/lib/date-format';
export * from '../../adhyayaan/src/components/dashboard/metrics';
export * from '../../adhyayaan/src/lib/learning-profile-progress';
export { fmtDate as fmtProfileDate, tr as profileText } from '../../adhyayaan/src/lib/learning-profile-i18n';
export * from '../../adhyayaan/src/components/explore/catalogue';
export { readerOptions, outlineOptions, lessonOptions } from '../../adhyayaan/src/lib/study-queries';
export { savedLanguage } from '../../adhyayaan/src/lib/study-cache';
export { fmtHours as journalHours, groupByMonth, journalSummary, localToday, maxWeekOffset, shiftDay, sortNewestFirst, weekDays } from '../../adhyayaan/src/components/logbook/journal';
export { initials, noteTime } from '../../adhyayaan/src/lib/logbook-notes';
export * from '../../adhyayaan/src/lib/projects';
export * from '../../adhyayaan/src/lib/project-rubric';
export * from '../../adhyayaan/src/lib/project-stage';
export { isLongMarkdown, toPreview } from '../../adhyayaan/src/lib/markdown-preview';
