export type ExamSkin = 'nta' | 'tcs-ion' | 'gate';

export type ExamType =
  | 'JEE_MAIN'
  | 'JEE_ADV'
  | 'NEET_UG'
  | 'SSC_CGL'
  | 'GATE'
  | 'UPSC'
  | 'STATE_CET'
  | 'STATE_PSC'
  | 'CUSTOM';

export type QuestionType = 'MCQ' | 'MSQ' | 'NAT';

export type QuestionStatus =
  | 'not_visited'
  | 'not_answered'
  | 'answered'
  | 'marked_review'
  | 'answered_marked';

export interface QuestionOption {
  id: string; // 'A' | 'B' | 'C' | 'D'
  text: string;
}

export interface NatRange {
  min: number;
  max: number;
}

export type CorrectAnswer = string | string[] | number | NatRange;

export interface PdfCropMeta {
  pageNumber: number;
  column: number;
  xStart: number; // normalized 0..1 or PDF coords
  xEnd: number;
  yStart: number;
  yEnd: number;
  pageWidth: number;
  pageHeight: number;
  isScannedFallback?: boolean;
}

export interface Question {
  id: string;
  number: number;
  sectionId: string;
  type: QuestionType;
  text?: string;
  codeBlock?: string;
  imageDataUrl?: string;
  pdfMeta?: PdfCropMeta;
  options?: QuestionOption[];
  correctAnswer?: CorrectAnswer;
  marks: number;
  negativeMarks: number;
  explanation?: string;
  topic?: string;
}

export interface ExamSection {
  id: string;
  name: string;
  defaultMarks?: number;
  defaultNegative?: number;
}

export interface OfficialPaperSource {
  authority: string; // e.g. 'IIT Roorkee (GATE 2025)', 'NTA', 'SSC', 'UPSC'
  sourceTier?: 'official' | 'public_archive';
  canonicalKey?: string;
  contentHash?: string;
  questionPaperUrl: string;
  answerKeyUrl?: string;
  portalUrl?: string;
  syncedAt: string; // ISO timestamp
}

export interface OfficialCatalogEntry {
  id: string;
  title: string;
  subtitle?: string;
  examType: ExamType;
  defaultSkin: ExamSkin;
  durationMinutes: number;
  questionCount: number;
  totalMarks: number;
  sections: string[];
  year?: string;
  shift?: string;
  region?: string; // 'National' or Indian State/UT (e.g. 'Karnataka', 'Maharashtra')
  language?: string; // e.g. 'English', 'Hindi', 'Kannada', 'Tamil', 'Bilingual (EN/HI)'
  paperPath: string; // relative path under public/, e.g. './papers/gate-2025-cs1.json'
  officialSource: OfficialPaperSource;
}

export interface OfficialCatalogIndex {
  schemaVersion: 1;
  updatedAt: string;
  papers: OfficialCatalogEntry[];
}

export interface ExamPaper {
  id: string;
  title: string;
  subtitle?: string;
  examType: ExamType;
  defaultSkin: ExamSkin;
  durationMinutes: number;
  sections: ExamSection[];
  questions: Question[];
  source: 'builtin' | 'official' | 'pdf' | 'imported';
  createdAt: number;
  instructions?: string[];
  officialSource?: OfficialPaperSource;
  metadata?: {
    year?: string;
    shift?: string;
    region?: string;
    language?: string;
    totalMarks?: number;
  };
}

export interface QuestionResponse {
  questionId: string;
  status: QuestionStatus;
  selectedOption?: string;
  selectedOptions?: string[];
  numericalAnswer?: string;
  timeSpentSeconds: number;
  visitCount: number;
}

export interface ExamSession {
  id: string;
  paperId: string;
  skin: ExamSkin;
  candidateName: string;
  startedAt: number;
  lastUpdatedAt: number;
  remainingSeconds: number;
  currentQuestionIndex: number;
  responses: Record<string, QuestionResponse>;
  isSubmitted: boolean;
  submittedAt?: number;
}

export type QuestionOutcome = 'correct' | 'wrong' | 'skipped' | 'ungraded';

export type TimeBehaviorCategory =
  | 'slow_wrong'
  | 'fast_wrong'
  | 'normal_wrong'
  | 'slow_correct'
  | 'fast_correct'
  | 'normal_correct'
  | 'skipped'
  | 'ungraded';

export interface QuestionEvaluation {
  questionId: string;
  questionNumber: number;
  sectionId: string;
  type: QuestionType;
  outcome: QuestionOutcome;
  awardedMarks: number;
  maxMarks: number;
  timeSpentSeconds: number;
  status: QuestionStatus;
  userAnswerDisplay: string;
  correctAnswerDisplay: string;
  timeCategory: TimeBehaviorCategory;
}

export interface SectionAnalytics {
  sectionId: string;
  sectionName: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  wrong: number;
  skipped: number;
  ungraded: number;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  totalTimeSeconds: number;
}

export interface AttemptAnalytics {
  totalScore: number;
  maxScore: number;
  percentage: number;
  accuracyPercent: number;
  totalQuestions: number;
  attempted: number;
  correct: number;
  wrong: number;
  skipped: number;
  ungraded: number;
  markedCount: number;
  totalTimeSeconds: number;
  avgTimePerAttemptedSeconds: number;
  slowWrongCount: number;
  fastWrongCount: number;
  hasAnswerKey: boolean;
  sections: SectionAnalytics[];
  evaluations: QuestionEvaluation[];
}

export interface MarkingPreset {
  id: string;
  label: string;
  description: string;
  defaultSkin: ExamSkin;
  examType: ExamType;
  positive: number;
  negative: number;
  defaultDurationMinutes: number;
}
