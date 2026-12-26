import type { Enrollment, StudentProjectAssignment } from '@workspace/api-client-react';
import { statusLabel } from './format';

// Pure: shared with the mobile app (artifacts/mobile/src/shared.ts). The server re-checks every upload;
// these rules only give the learner the error before any bytes are sent.

export const maxFileBytes = 25 * 1024 * 1024;
export const maxTotalBytes = 40 * 1024 * 1024;
export const maxPortfolioFiles = 10;
export const maxPortfolioBytes = 100 * 1024 * 1024;
export const supportedExtensions = new Set([
  '.zip', '.pdf', '.txt', '.md', '.csv', '.json', '.html', '.htm', '.xml', '.yaml', '.yml',
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.c', '.h', '.cpp', '.hpp', '.cs', '.go', '.rs',
  '.php', '.rb', '.sh', '.sql', '.ipynb', '.png', '.jpg', '.jpeg', '.webp', '.docx', '.pptx', '.xlsx',
]);
export const acceptedExtensions = [...supportedExtensions].join(',');
const fileMimeFallback: Record<string, string> = {
  '.zip': 'application/zip', '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.json': 'application/json',
  '.ipynb': 'application/x-ipynb+json',
};
export const fileExtension = (name: string) => name.slice(name.lastIndexOf('.')).toLowerCase();
export const fileSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes < 1024 * 1024 ? 2 : 1)} MB`;
/** The upload content type: the picker's own type, else one known from the extension. */
export const uploadContentType = (name: string, type?: string | null) =>
  (type || fileMimeFallback[fileExtension(name)] || 'application/octet-stream').toLowerCase();

type PickedFile = { name: string; size: number };

/** Files for a guide-assigned brief: up to five, or one ZIP. Returns the error to show, or null. */
export function checkBriefFiles(files: PickedFile[]): string | null {
  if (files.length > 5) return 'Choose up to five files, or one ZIP archive.';
  if (files.reduce((sum, f) => sum + f.size, 0) > maxTotalBytes) return 'The total upload size must be 40 MB or less.';
  if (files.some((f) => f.size < 1 || f.size > maxFileBytes)) return 'Each file must be smaller than 25 MB.';
  if (files.some((f) => !supportedExtensions.has(fileExtension(f.name)))) return 'That file type is not supported. See the file picker for accepted types.';
  if (files.some((f) => fileExtension(f.name) === '.zip') && files.length > 1) return 'Upload a ZIP archive by itself, or choose several individual files.';
  return null;
}

/** New files for a pathway portfolio, given the files already saved on it. Returns the error to show, or null. */
export function checkPortfolioFiles(saved: { size: number }[], files: PickedFile[]): string | null {
  if (saved.length + files.length > maxPortfolioFiles) return `This pathway has reached its ${maxPortfolioFiles}-file limit. You can still update the reflection or project link.`;
  if (files.length > 5) return 'Choose up to five files, or one ZIP archive at a time.';
  if (files.some((f) => f.size < 1 || f.size > maxFileBytes)) return 'Each file must be smaller than 25 MB.';
  const adding = files.reduce((sum, f) => sum + f.size, 0);
  if (saved.reduce((sum, f) => sum + f.size, 0) + adding > maxPortfolioBytes) return 'All files for this pathway must stay within 100 MB.';
  if (adding > maxTotalBytes) return 'New uploads must stay within 40 MB per save.';
  if (files.some((f) => !supportedExtensions.has(fileExtension(f.name)))) return 'That file type is not supported.';
  if (files.some((f) => fileExtension(f.name) === '.zip') && files.length > 1) return 'Upload a ZIP archive by itself, or choose several individual files.';
  return null;
}

/* ---------- Submissions ---------- */

type ProjectFile = Enrollment['portfolioFiles'][number];
export type AiEvaluation = NonNullable<NonNullable<StudentProjectAssignment['latestSubmission']>['evaluation']>;

/** One row of the submissions list: a guide-assigned project or a pathway reflection. */
export type SubmissionRow = {
  key: string;
  kind: 'guide' | 'pathway';
  title: string;
  course: string;
  submittedAt: string | null;
  version: number;
  status: string;
  files: ProjectFile[];
  reflection: string;
  projectUrl: string;
  review: { status: 'pending' | 'ready' | 'failed'; evaluation: AiEvaluation | null } | null;
};

export const isPathwaySubmitted = (e: Enrollment) =>
  statusLabel(e.status) === 'Awaiting mentor review' || ['completed', 'approved'].includes(e.status.toLowerCase());

export function submissionRows(assigned: StudentProjectAssignment[], enrollments: Enrollment[]): SubmissionRow[] {
  const guide = assigned.flatMap((a): SubmissionRow[] => {
    const s = a.latestSubmission;
    if (!s) return [];
    return [{
      key: `guide:${a.targetId}`, kind: 'guide', title: a.title, course: a.courseTitle, submittedAt: s.submittedAt, version: s.version,
      status: 'Final submission', files: s.files, reflection: s.reflection, projectUrl: s.projectUrl,
      review: { status: s.evaluationStatus, evaluation: s.evaluation ?? null },
    }];
  });
  const pathway = enrollments.filter(isPathwaySubmitted).map((e): SubmissionRow => ({
    key: `pathway:${e.id}`, kind: 'pathway', title: `${e.course.title} reflection`, course: `${e.hours}-hour pathway`, submittedAt: null, version: 1,
    status: statusLabel(e.status), files: e.portfolioFiles, reflection: e.reflection, projectUrl: e.projectUrl, review: null,
  }));
  return [...guide.sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')), ...pathway];
}
