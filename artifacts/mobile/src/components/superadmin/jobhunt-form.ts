// Form state for a JobHunt notice (with its posts), and its conversion to the API input. Pure, so it is tested.

export const CATEGORY_CODES = ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08', 'C09', 'C10'] as const;
export const QUALIFICATION_LEVELS = [
  'below_class10', 'class10', 'class12', 'iti', 'vocational', 'diploma', 'undergraduate', 'engineering', 'postgraduate', 'teaching', 'professional', 'other',
] as const;
export const LIFECYCLES = ['upcoming', 'open', 'closed', 'exam_announced', 'completed', 'cancelled', 'archived', 'unknown'] as const;

export type PostForm = {
  id?: string; title: string; postCode: string; vacancies: string; employmentType: string; payRange: string; locations: string;
  categories: string[]; levels: string[]; subjects: string; qualificationSummary: string; minimumPercentage: string;
  allowsPursuing: boolean; minimumAge: string; maximumAge: string; ageCutoffDate: string; stages: string; description: string; examId: string | null;
};

export type NoticeForm = {
  officialNumber: string; title: string; authority: string; department: string; governmentLevel: string; state: string; sector: string;
  publishedAt: string; openDate: string; closeDate: string; applicationFee: string; officialNoticeUrl: string; applicationUrl: string;
  lifecycle: (typeof LIFECYCLES)[number]; posts: PostForm[];
};

export const emptyPost = (): PostForm => ({
  title: '', postCode: '', vacancies: '', employmentType: 'Regular', payRange: '', locations: '', categories: [], levels: [], subjects: '',
  qualificationSummary: '', minimumPercentage: '', allowsPursuing: false, minimumAge: '', maximumAge: '', ageCutoffDate: '', stages: '', description: '', examId: null,
});

export const emptyNotice = (): NoticeForm => ({
  officialNumber: '', title: '', authority: '', department: '', governmentLevel: 'State', state: '', sector: '', publishedAt: '', openDate: '', closeDate: '',
  applicationFee: '', officialNoticeUrl: 'https://', applicationUrl: '', lifecycle: 'open', posts: [emptyPost()],
});

const list = (text: string) => text.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const nullable = (text: string) => (text.trim() ? text.trim() : null);
/** Blank is null; anything else must be a whole or decimal number. Throws with a plain message. */
function number(text: string, label: string, max?: number): number | null {
  if (!text.trim()) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0 || (max !== undefined && n > max)) throw new Error(`${label} must be a number${max !== undefined ? ` up to ${max}` : ''}.`);
  return n;
}

/** The notice payload the API takes. Throws Error with a message the form can show. */
export function toNoticeInput(f: NoticeForm) {
  if (f.title.trim().length < 3) throw new Error('Give the notice a title of at least 3 characters.');
  if (f.authority.trim().length < 2) throw new Error('Name the authority that issued the notice.');
  if (!/^https:\/\//.test(f.officialNoticeUrl.trim())) throw new Error('The official notice link must start with https://.');
  if (f.applicationUrl.trim() && !/^https:\/\//.test(f.applicationUrl.trim())) throw new Error('The application link must start with https://.');
  return {
    officialNumber: nullable(f.officialNumber), title: f.title.trim(), authority: f.authority.trim(), department: nullable(f.department),
    governmentLevel: f.governmentLevel.trim(), state: nullable(f.state), sector: f.sector.trim(),
    publishedAt: nullable(f.publishedAt), openDate: nullable(f.openDate), closeDate: nullable(f.closeDate),
    applicationFee: number(f.applicationFee, 'The application fee', 100000),
    officialNoticeUrl: f.officialNoticeUrl.trim(), applicationUrl: nullable(f.applicationUrl),
    lifecycle: f.lifecycle,
    posts: f.posts.map((p) => {
      if (p.title.trim().length < 3) throw new Error('Every post needs a title of at least 3 characters.');
      return {
        ...(p.id ? { id: p.id } : {}),
        title: p.title.trim(), postCode: nullable(p.postCode), vacancies: number(p.vacancies, 'Vacancies'),
        employmentType: p.employmentType.trim() || 'Regular', payRange: nullable(p.payRange), locations: list(p.locations),
        categories: p.categories as never, requiredQualificationLevels: p.levels as never, requiredSubjects: list(p.subjects),
        qualificationSummary: p.qualificationSummary.trim(), minimumPercentage: number(p.minimumPercentage, 'The minimum percentage', 100),
        allowsPursuing: p.allowsPursuing, minimumAge: number(p.minimumAge, 'The minimum age'), maximumAge: number(p.maximumAge, 'The maximum age'),
        ageCutoffDate: nullable(p.ageCutoffDate), selectionStages: list(p.stages), description: p.description.trim(), examId: p.examId,
      };
    }),
  };
}

const text = (n: unknown) => (n === null || n === undefined ? '' : String(n));

/** Fills the form from a saved notice, for editing. */
export function noticeToForm(n: {
  officialNumber: string | null; title: string; authority: string; department: string | null; governmentLevel: string; state: string | null; sector: string;
  publishedAt: string | null; openDate: string | null; closeDate: string | null; applicationFee: number | null; officialNoticeUrl: string; applicationUrl: string | null;
  lifecycle: string; posts: { id: string; title: string; postCode: string | null; vacancies: number | null; employmentType: string; payRange: string | null; locations: string[];
    categories: string[]; requiredQualificationLevels: string[]; requiredSubjects: string[]; qualificationSummary: string; minimumPercentage: number | null;
    allowsPursuing: boolean; minimumAge: number | null; maximumAge: number | null; ageCutoffDate: string | null; selectionStages: string[]; description: string; examId: string | null }[];
}): NoticeForm {
  return {
    officialNumber: text(n.officialNumber), title: n.title, authority: n.authority, department: text(n.department), governmentLevel: n.governmentLevel,
    state: text(n.state), sector: n.sector, publishedAt: text(n.publishedAt).slice(0, 10), openDate: text(n.openDate).slice(0, 10),
    closeDate: text(n.closeDate).slice(0, 10), applicationFee: text(n.applicationFee), officialNoticeUrl: n.officialNoticeUrl, applicationUrl: text(n.applicationUrl),
    lifecycle: n.lifecycle as NoticeForm['lifecycle'],
    posts: n.posts.map((p) => ({
      id: p.id, title: p.title, postCode: text(p.postCode), vacancies: text(p.vacancies), employmentType: p.employmentType, payRange: text(p.payRange),
      locations: p.locations.join(', '), categories: p.categories, levels: p.requiredQualificationLevels, subjects: p.requiredSubjects.join(', '),
      qualificationSummary: p.qualificationSummary, minimumPercentage: text(p.minimumPercentage), allowsPursuing: p.allowsPursuing,
      minimumAge: text(p.minimumAge), maximumAge: text(p.maximumAge), ageCutoffDate: text(p.ageCutoffDate).slice(0, 10),
      stages: p.selectionStages.join(', '), description: p.description, examId: p.examId,
    })),
  };
}
