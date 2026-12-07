import type { CareerQualificationLevel, CareerQualificationStatus } from '@workspace/api-client-react';

/** Every state and Union Territory, in the order learners expect to scan them. */
export const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
] as const;
export const UNION_TERRITORIES = [
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir',
  'Ladakh', 'Lakshadweep', 'Puducherry',
] as const;
export const PLACES = [...STATES, ...UNION_TERRITORIES];

export const WEST_BENGAL_DISTRICTS = [
  'Alipurduar', 'Bankura', 'Birbhum', 'Cooch Behar', 'Dakshin Dinajpur', 'Darjeeling', 'Hooghly', 'Howrah', 'Jalpaiguri',
  'Jhargram', 'Kalimpong', 'Kolkata', 'Malda', 'Murshidabad', 'Nadia', 'North 24 Parganas', 'Paschim Bardhaman',
  'Paschim Medinipur', 'Purba Bardhaman', 'Purba Medinipur', 'Purulia', 'South 24 Parganas', 'Uttar Dinajpur',
];

/** Keep in step with JOBHUNT_SECTORS in artifacts/api-server/src/lib/jobhunt-notice-facts.ts: notices are filed under these. */
export const SECTORS = [
  'Administration', 'Banking and finance', 'Defence and armed forces', 'Education and teaching',
  'Engineering and technical', 'Health and medical', 'Judiciary and law', 'Police and public safety',
  'Railways and transport', 'Agriculture and rural development', 'Research and science', 'Other',
];
/** Values notices carry as government level (see the source registry). */
export const GOVERNMENT_LEVELS = ['Central', 'State', 'Union Territory'];
/** Values the AI notice reader uses for employment type, plus "Any". */
export const JOB_TYPES = ['Permanent', 'Contract', 'Temporary', 'Apprenticeship', 'Any'];
export const CAREER_AREAS = [
  'Public administration', 'Community development', 'Teaching', 'Public finance', 'Health services',
  'Environment', 'Law and justice', 'Research', 'Technology and IT', 'Media and communication',
];
export const EXAM_LANGUAGES = ['English', 'Bengali', 'Hindi', 'Odia', 'Assamese', 'Urdu', 'Nepali', 'Santali'];
export const STUDY_MINUTES = [30, 60, 90, 120, 180];

type LevelInfo = { label: string; hint: string; examples: string[]; hasBoard: 'board' | 'university' | 'institute' };
/** Plain-language names for qualification levels, with the usual West Bengal and Indian names. */
export const LEVELS: Record<CareerQualificationLevel, LevelInfo> = {
  below_class10: { label: 'Below Class 10', hint: 'Class 8 or below Madhyamik', examples: ['Class 8 pass'], hasBoard: 'board' },
  class10: { label: 'Class 10', hint: 'Madhyamik, SSC or matriculation', examples: ['Madhyamik Pariksha', 'Class 10 (CBSE)', 'Class 10 (ICSE)'], hasBoard: 'board' },
  class12: { label: 'Class 12', hint: 'Higher Secondary, HSC, Intermediate or 10+2', examples: ['Higher Secondary (Science)', 'Higher Secondary (Arts)', 'Higher Secondary (Commerce)', 'Class 12 (CBSE)', 'ISC'], hasBoard: 'board' },
  iti: { label: 'ITI', hint: 'ITI or NCVT/SCVT trade certificate', examples: ['ITI Electrician', 'ITI Fitter', 'ITI COPA'], hasBoard: 'institute' },
  vocational: { label: 'Vocational', hint: 'A recognised vocational certificate', examples: ['Vocational certificate'], hasBoard: 'institute' },
  diploma: { label: 'Diploma', hint: 'Polytechnic or other recognised diploma', examples: ['Diploma in Civil Engineering', 'Diploma in Electrical Engineering', 'Diploma in Pharmacy'], hasBoard: 'institute' },
  undergraduate: { label: "Bachelor's degree", hint: 'B.A., B.Sc., B.Com., BBA, BCA and similar', examples: ['B.A. (Honours)', 'B.A. (General)', 'B.Sc. (Honours)', 'B.Com. (Honours)', 'BBA', 'BCA'], hasBoard: 'university' },
  engineering: { label: 'Engineering degree', hint: 'B.E. or B.Tech', examples: ['B.Tech in Computer Science', 'B.Tech in Civil Engineering', 'B.E. in Electrical Engineering'], hasBoard: 'university' },
  postgraduate: { label: "Master's or higher", hint: 'M.A., M.Sc., M.Com., MBA, M.Tech, M.Phil., Ph.D.', examples: ['M.A.', 'M.Sc.', 'M.Com.', 'MBA', 'M.Tech', 'Ph.D.'], hasBoard: 'university' },
  teaching: { label: 'Teaching qualification', hint: 'B.Ed., D.El.Ed. or a TET pass', examples: ['B.Ed.', 'D.El.Ed.', 'WB TET', 'CTET'], hasBoard: 'university' },
  professional: { label: 'Professional qualification', hint: 'CA, CS, CMA, LLB, MBBS, nursing and similar', examples: ['LLB', 'MBBS', 'B.Sc. Nursing', 'CA', 'CS'], hasBoard: 'institute' },
  other: { label: 'Other', hint: 'Anything that fits none of the above', examples: [], hasBoard: 'institute' },
};
/** Highest first, for sorting a learner's qualifications. */
export const LEVEL_ORDER: CareerQualificationLevel[] = ['postgraduate', 'professional', 'teaching', 'engineering', 'undergraduate', 'diploma', 'iti', 'vocational', 'class12', 'class10', 'below_class10', 'other'];

export const STATUSES: Record<CareerQualificationStatus, { label: string; hint: string }> = {
  completed: { label: 'Completed', hint: 'You have passed and have the result' },
  pursuing: { label: 'Studying now', hint: 'You are still enrolled in this course' },
  awaiting_results: { label: 'Waiting for results', hint: 'Exams are over, result not yet out' },
  discontinued: { label: 'Left the course', hint: 'You did not complete it' },
};

// ---------- Category and eligibility ----------

type Choice<T extends string> = { value: T; label: string; hint?: string };
export const SOCIAL_CATEGORIES: Choice<'general' | 'ews' | 'obc' | 'sc' | 'st'>[] = [
  { value: 'general', label: 'General (UR)', hint: 'No reservation certificate' },
  { value: 'ews', label: 'EWS', hint: 'Economically Weaker Section certificate' },
  { value: 'obc', label: 'OBC', hint: 'Non-creamy layer certificate' },
  { value: 'sc', label: 'SC', hint: 'Scheduled Caste certificate' },
  { value: 'st', label: 'ST', hint: 'Scheduled Tribe certificate' },
];
export const GENDERS: Choice<'female' | 'male' | 'transgender'>[] = [
  { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'transgender', label: 'Transgender' },
];
export const MARITAL_STATUSES: Choice<'unmarried' | 'married' | 'widowed' | 'divorced'>[] = [
  { value: 'unmarried', label: 'Unmarried' }, { value: 'married', label: 'Married' }, { value: 'widowed', label: 'Widowed' }, { value: 'divorced', label: 'Divorced' },
];
export const GOVERNMENT_EMPLOYEE: Choice<'no' | 'central' | 'state'>[] = [
  { value: 'no', label: 'No' }, { value: 'central', label: 'Yes, Central Government' }, { value: 'state', label: 'Yes, State Government' },
];
/**
 * Disability types as recruitment notices list them (RPwD Act 2016). Keep the codes in step with
 * PWBD_CODES in artifacts/api-server/src/lib/jobhunt-notice-facts.ts.
 */
export const DISABILITY_GROUPS: { group: string; items: [code: string, label: string][] }[] = [
  { group: 'Blindness and low vision', items: [['B', 'Blind'], ['LV', 'Low vision']] },
  { group: 'Deaf and hard of hearing', items: [['D', 'Deaf'], ['HH', 'Hard of hearing']] },
  { group: 'Locomotor disability', items: [
    ['OL', 'One leg affected'], ['OA', 'One arm affected'], ['BL', 'Both legs affected'], ['BA', 'Both arms affected'],
    ['BH', 'Stiff back and hips'], ['OLA', 'One leg and one arm'], ['BLA', 'Both legs and both arms'], ['BLOA', 'Both legs and one arm'],
    ['CP', 'Cerebral palsy'], ['LC', 'Leprosy cured'], ['DW', 'Dwarfism'], ['AAV', 'Acid attack victim'], ['MDy', 'Muscular dystrophy'],
    ['SD', 'Spinal deformity'], ['SI', 'Spinal injury'],
  ] },
  { group: 'Autism, intellectual and learning disability, mental illness', items: [
    ['ASD', 'Autism spectrum disorder'], ['ID', 'Intellectual disability'], ['SLD', 'Specific learning disability'], ['MI', 'Mental illness'],
  ] },
  { group: 'Multiple disabilities', items: [['MD', 'Multiple disabilities']] },
];
/** English and the 22 languages of the Eighth Schedule, the ones notices ask for. */
export const LANGUAGES = [
  'English', 'Hindi', 'Bengali', 'Nepali', 'Santali', 'Odia', 'Assamese', 'Urdu', 'Maithili', 'Bodo', 'Manipuri',
  'Marathi', 'Gujarati', 'Punjabi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Konkani', 'Sindhi', 'Kashmiri', 'Dogri', 'Sanskrit',
];
