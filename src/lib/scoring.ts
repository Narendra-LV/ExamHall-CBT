import type {
  AttemptAnalytics,
  CorrectAnswer,
  ExamPaper,
  ExamSession,
  MarkingPreset,
  NatRange,
  Question,
  QuestionEvaluation,
  QuestionOutcome,
  QuestionResponse,
  QuestionStatus,
  SectionAnalytics,
  TimeBehaviorCategory,
} from '../types/exam';

export const INDIAN_EXAM_REGIONS: string[] = [
  'National',
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Delhi',
  'Gujarat',
  'Haryana',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'West Bengal',
  'Other State / UT',
];

export const INDIAN_EXAM_LANGUAGES: string[] = [
  'English',
  'Hindi',
  'Bilingual (EN/HI)',
  'Assamese',
  'Bengali',
  'Gujarati',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Odia',
  'Punjabi',
  'Tamil',
  'Telugu',
  'Urdu',
];

export const MARKING_PRESETS: MarkingPreset[] = [
  {
    id: 'jee-main',
    label: 'JEE Main (+4 / -1)',
    description: 'NTA CBT skin • 3-hour style, +4 correct, -1 wrong MCQ, 0 wrong NAT',
    defaultSkin: 'nta',
    examType: 'JEE_MAIN',
    positive: 4,
    negative: 1,
    defaultDurationMinutes: 180,
  },
  {
    id: 'neet-ug',
    label: 'NEET UG (+4 / -1)',
    description: 'NTA skin • +4 correct, -1 wrong across Physics, Chemistry & Biology',
    defaultSkin: 'nta',
    examType: 'NEET_UG',
    positive: 4,
    negative: 1,
    defaultDurationMinutes: 200,
  },
  {
    id: 'ssc-cgl',
    label: 'SSC CGL / CHSL (+2 / -0.5)',
    description: 'TCS-iON skin • +2 correct, -0.5 negative marking',
    defaultSkin: 'tcs-ion',
    examType: 'SSC_CGL',
    positive: 2,
    negative: 0.5,
    defaultDurationMinutes: 60,
  },
  {
    id: 'banking',
    label: 'Banking / RRB (+1 / -0.25)',
    description: 'TCS-iON skin • +1 correct, -0.25 negative marking',
    defaultSkin: 'tcs-ion',
    examType: 'SSC_CGL',
    positive: 1,
    negative: 0.25,
    defaultDurationMinutes: 60,
  },
  {
    id: 'gate-1m',
    label: 'GATE 1-Mark (+1 / -1/3)',
    description: 'GATE skin with Virtual Scientific Calculator • +1 / -0.33 MCQ',
    defaultSkin: 'gate',
    examType: 'GATE',
    positive: 1,
    negative: 1 / 3,
    defaultDurationMinutes: 180,
  },
  {
    id: 'gate-2m',
    label: 'GATE 2-Mark (+2 / -2/3)',
    description: 'GATE skin with Virtual Scientific Calculator • +2 / -0.67 MCQ',
    defaultSkin: 'gate',
    examType: 'GATE',
    positive: 2,
    negative: 2 / 3,
    defaultDurationMinutes: 180,
  },
  {
    id: 'state-cet',
    label: 'State CET — KCET / MHT-CET / WBJEE (+1 / 0)',
    description: 'NTA/TCS style • State engineering & medical CETs with no negative marking',
    defaultSkin: 'nta',
    examType: 'STATE_CET',
    positive: 1,
    negative: 0,
    defaultDurationMinutes: 80,
  },
  {
    id: 'state-psc',
    label: 'UPSC / State PSC Prelims (+2 / -0.67)',
    description: 'TCS-iON skin • +2 correct, -1/3 negative marking',
    defaultSkin: 'tcs-ion',
    examType: 'STATE_PSC',
    positive: 2,
    negative: 2 / 3,
    defaultDurationMinutes: 120,
  },
  {
    id: 'custom',
    label: 'Custom Scheme',
    description: 'Set your own marks, negative penalty, skin & duration',
    defaultSkin: 'nta',
    examType: 'CUSTOM',
    positive: 1,
    negative: 0,
    defaultDurationMinutes: 60,
  },
];

export function roundMarks(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatMarks(value: number): string {
  const rounded = roundMarks(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTimeShort(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function isNatRange(val: CorrectAnswer): val is NatRange {
  return typeof val === 'object' && val !== null && !Array.isArray(val) && 'min' in val && 'max' in val;
}

export function hasResponseAnswer(question: Question, response?: QuestionResponse): boolean {
  if (!response) return false;
  if (question.type === 'MCQ') {
    return Boolean(response.selectedOption && response.selectedOption.trim().length > 0);
  }
  if (question.type === 'MSQ') {
    return Boolean(response.selectedOptions && response.selectedOptions.length > 0);
  }
  return Boolean(response.numericalAnswer !== undefined && response.numericalAnswer.trim().length > 0);
}

export function hasCorrectAnswer(question: Question): boolean {
  const ans = question.correctAnswer;
  if (ans === undefined || ans === null) return false;
  if (typeof ans === 'string') return ans.trim().length > 0;
  if (Array.isArray(ans)) return ans.length > 0;
  if (typeof ans === 'number') return Number.isFinite(ans);
  if (isNatRange(ans)) return Number.isFinite(ans.min) && Number.isFinite(ans.max);
  return false;
}

export function formatUserAnswer(question: Question, response?: QuestionResponse): string {
  if (!response) return '—';
  if (question.type === 'MCQ') return response.selectedOption?.trim().toUpperCase() || '—';
  if (question.type === 'MSQ') {
    const opts = response.selectedOptions ?? [];
    return opts.length > 0 ? [...opts].map((o) => o.trim().toUpperCase()).sort().join(', ') : '—';
  }
  const num = response.numericalAnswer?.trim();
  return num && num.length > 0 ? num : '—';
}

export function formatCorrectAnswer(answer?: CorrectAnswer): string {
  if (answer === undefined || answer === null) return 'Not set';
  if (typeof answer === 'string') return answer.trim().toUpperCase() || 'Not set';
  if (Array.isArray(answer)) {
    return answer.length > 0 ? [...answer].map((a) => a.trim().toUpperCase()).sort().join(', ') : 'Not set';
  }
  if (typeof answer === 'number') return String(roundMarks(answer));
  if (isNatRange(answer)) {
    return answer.min === answer.max
      ? String(roundMarks(answer.min))
      : `${roundMarks(answer.min)} to ${roundMarks(answer.max)}`;
  }
  return 'Not set';
}

export function isAnswerCorrect(question: Question, response: QuestionResponse): boolean {
  const expected = question.correctAnswer;
  if (expected === undefined || expected === null) return false;

  if (question.type === 'MCQ') {
    const actual = response.selectedOption?.trim().toUpperCase();
    if (!actual) return false;
    if (typeof expected === 'string') {
      return actual === expected.trim().toUpperCase();
    }
    if (Array.isArray(expected)) {
      return expected.map((e) => e.trim().toUpperCase()).includes(actual);
    }
    return false;
  }

  if (question.type === 'MSQ') {
    const actualList = [...new Set((response.selectedOptions ?? []).map((o) => o.trim().toUpperCase()).filter(Boolean))].sort();
    if (actualList.length === 0) return false;
    const expectedList = Array.isArray(expected)
      ? [...new Set(expected.map((e) => e.trim().toUpperCase()).filter(Boolean))].sort()
      : typeof expected === 'string'
        ? [...new Set(expected.split(/[,\s]+/).map((e) => e.trim().toUpperCase()).filter(Boolean))].sort()
        : [];
    if (expectedList.length === 0 || actualList.length !== expectedList.length) return false;
    return actualList.every((val, idx) => val === expectedList[idx]);
  }

  // NAT
  const raw = response.numericalAnswer?.trim();
  if (!raw) return false;
  const actualNum = Number(raw);
  if (!Number.isFinite(actualNum)) return false;

  if (isNatRange(expected)) {
    const eps = 1e-6;
    return actualNum >= expected.min - eps && actualNum <= expected.max + eps;
  }
  const targetNum = typeof expected === 'number' ? expected : Number(String(expected).trim());
  if (!Number.isFinite(targetNum)) return false;
  return Math.abs(actualNum - targetNum) <= 0.01 + 1e-6;
}

export function getNegativePenalty(question: Question): number {
  // MSQ & NAT never carry negative marking in JEE Main / GATE
  if (question.type === 'MSQ' || question.type === 'NAT') {
    return 0;
  }
  return Math.max(0, question.negativeMarks || 0);
}

/**
 * Per NTA / TCS-iON / GATE rules, both 'answered' and 'answered_marked' with a selected value
 * count as attempted and are evaluated.
 */
export function isResponseConsideredAttempted(question: Question, response?: QuestionResponse): boolean {
  if (!response) return false;
  if (response.status === 'answered' || response.status === 'answered_marked') {
    return hasResponseAnswer(question, response);
  }
  return false;
}

export function classifyTimeBehavior(
  outcome: QuestionOutcome,
  timeSpentSeconds: number,
  avgAttemptedTimeSeconds: number,
): TimeBehaviorCategory {
  if (outcome === 'skipped') return 'skipped';
  if (outcome === 'ungraded') return 'ungraded';

  const slowThreshold = avgAttemptedTimeSeconds > 0 ? Math.max(30, avgAttemptedTimeSeconds * 1.4) : 120;
  const fastThreshold = avgAttemptedTimeSeconds > 0 ? Math.min(35, avgAttemptedTimeSeconds * 0.45) : 15;

  if (outcome === 'wrong') {
    if (timeSpentSeconds >= slowThreshold) return 'slow_wrong';
    if (timeSpentSeconds > 0 && timeSpentSeconds <= fastThreshold) return 'fast_wrong';
    return 'normal_wrong';
  }

  if (timeSpentSeconds >= slowThreshold) return 'slow_correct';
  if (timeSpentSeconds > 0 && timeSpentSeconds <= fastThreshold) return 'fast_correct';
  return 'normal_correct';
}

export function evaluateQuestion(
  question: Question,
  response: QuestionResponse | undefined,
  avgAttemptedTimeSeconds: number,
): QuestionEvaluation {
  const status: QuestionStatus = response?.status ?? 'not_visited';
  const timeSpentSeconds = Math.max(0, response?.timeSpentSeconds ?? 0);
  const attempted = isResponseConsideredAttempted(question, response);
  const keyExists = hasCorrectAnswer(question);

  let outcome: QuestionOutcome;
  let awardedMarks = 0;

  if (!attempted) {
    outcome = 'skipped';
    awardedMarks = 0;
  } else if (!keyExists) {
    outcome = 'ungraded';
    awardedMarks = 0;
  } else if (isAnswerCorrect(question, response!)) {
    outcome = 'correct';
    awardedMarks = question.marks;
  } else {
    outcome = 'wrong';
    awardedMarks = -getNegativePenalty(question);
  }

  return {
    questionId: question.id,
    questionNumber: question.number,
    sectionId: question.sectionId,
    type: question.type,
    outcome,
    awardedMarks: roundMarks(awardedMarks),
    maxMarks: roundMarks(question.marks),
    timeSpentSeconds,
    status,
    userAnswerDisplay: attempted ? formatUserAnswer(question, response) : '—',
    correctAnswerDisplay: keyExists ? formatCorrectAnswer(question.correctAnswer) : 'Not set',
    timeCategory: classifyTimeBehavior(outcome, timeSpentSeconds, avgAttemptedTimeSeconds),
  };
}

export function computeAttemptAnalytics(paper: ExamPaper, session: ExamSession): AttemptAnalytics {
  const attemptedTimes: number[] = [];
  for (const q of paper.questions) {
    const resp = session.responses[q.id];
    if (isResponseConsideredAttempted(q, resp) && (resp?.timeSpentSeconds ?? 0) > 0) {
      attemptedTimes.push(resp!.timeSpentSeconds);
    }
  }

  const avgTimePerAttemptedSeconds =
    attemptedTimes.length >= 2
      ? attemptedTimes.reduce((acc, t) => acc + t, 0) / attemptedTimes.length
      : attemptedTimes.length === 1
        ? attemptedTimes[0]
        : 0;

  const evaluations = paper.questions.map((q) =>
    evaluateQuestion(q, session.responses[q.id], avgTimePerAttemptedSeconds),
  );

  const hasAnswerKey = paper.questions.some((q) => hasCorrectAnswer(q));

  let totalScore = 0;
  let maxScore = 0;
  let attempted = 0;
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let ungraded = 0;
  let markedCount = 0;
  let totalTimeSeconds = 0;
  let slowWrongCount = 0;
  let fastWrongCount = 0;

  const sectionBuckets = new Map<string, SectionAnalytics>();
  for (const sec of paper.sections) {
    sectionBuckets.set(sec.id, {
      sectionId: sec.id,
      sectionName: sec.name,
      totalQuestions: 0,
      attempted: 0,
      correct: 0,
      wrong: 0,
      skipped: 0,
      ungraded: 0,
      score: 0,
      maxScore: 0,
      accuracyPercent: 0,
      totalTimeSeconds: 0,
    });
  }

  for (const ev of evaluations) {
    totalScore += ev.awardedMarks;
    maxScore += ev.maxMarks;
    totalTimeSeconds += ev.timeSpentSeconds;

    if (ev.status === 'marked_review' || ev.status === 'answered_marked') {
      markedCount += 1;
    }

    if (ev.outcome === 'correct') {
      attempted += 1;
      correct += 1;
    } else if (ev.outcome === 'wrong') {
      attempted += 1;
      wrong += 1;
      if (ev.timeCategory === 'slow_wrong') slowWrongCount += 1;
      if (ev.timeCategory === 'fast_wrong') fastWrongCount += 1;
    } else if (ev.outcome === 'ungraded') {
      attempted += 1;
      ungraded += 1;
    } else {
      skipped += 1;
    }

    let sec = sectionBuckets.get(ev.sectionId);
    if (!sec) {
      sec = {
        sectionId: ev.sectionId,
        sectionName: ev.sectionId,
        totalQuestions: 0,
        attempted: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
        ungraded: 0,
        score: 0,
        maxScore: 0,
        accuracyPercent: 0,
        totalTimeSeconds: 0,
      };
      sectionBuckets.set(ev.sectionId, sec);
    }

    sec.totalQuestions += 1;
    sec.maxScore += ev.maxMarks;
    sec.score += ev.awardedMarks;
    sec.totalTimeSeconds += ev.timeSpentSeconds;

    if (ev.outcome === 'correct') {
      sec.attempted += 1;
      sec.correct += 1;
    } else if (ev.outcome === 'wrong') {
      sec.attempted += 1;
      sec.wrong += 1;
    } else if (ev.outcome === 'ungraded') {
      sec.attempted += 1;
      sec.ungraded += 1;
    } else {
      sec.skipped += 1;
    }
  }

  const sections = Array.from(sectionBuckets.values()).map((sec) => {
    const gradedAttempted = sec.correct + sec.wrong;
    return {
      ...sec,
      score: roundMarks(sec.score),
      maxScore: roundMarks(sec.maxScore),
      accuracyPercent: gradedAttempted > 0 ? roundMarks((sec.correct / gradedAttempted) * 100) : 0,
    };
  });

  const gradedAttempted = correct + wrong;
  const accuracyPercent = gradedAttempted > 0 ? roundMarks((correct / gradedAttempted) * 100) : 0;
  const percentage = maxScore > 0 ? roundMarks((totalScore / maxScore) * 100) : 0;

  return {
    totalScore: roundMarks(totalScore),
    maxScore: roundMarks(maxScore),
    percentage,
    accuracyPercent,
    totalQuestions: paper.questions.length,
    attempted,
    correct,
    wrong,
    skipped,
    ungraded,
    markedCount,
    totalTimeSeconds: Math.round(totalTimeSeconds),
    avgTimePerAttemptedSeconds: Math.round(avgTimePerAttemptedSeconds),
    slowWrongCount,
    fastWrongCount,
    hasAnswerKey,
    sections,
    evaluations,
  };
}

export interface PaletteCounts {
  notVisited: number;
  notAnswered: number;
  answered: number;
  markedReview: number;
  answeredMarked: number;
}

export function getPaletteCounts(
  questions: Question[],
  responses: Record<string, QuestionResponse>,
): PaletteCounts {
  const counts: PaletteCounts = {
    notVisited: 0,
    notAnswered: 0,
    answered: 0,
    markedReview: 0,
    answeredMarked: 0,
  };
  for (const q of questions) {
    const status = responses[q.id]?.status ?? 'not_visited';
    switch (status) {
      case 'answered':
        counts.answered += 1;
        break;
      case 'not_answered':
        counts.notAnswered += 1;
        break;
      case 'marked_review':
        counts.markedReview += 1;
        break;
      case 'answered_marked':
        counts.answeredMarked += 1;
        break;
      default:
        counts.notVisited += 1;
        break;
    }
  }
  return counts;
}

export function createInitialResponses(questions: Question[]): Record<string, QuestionResponse> {
  const responses: Record<string, QuestionResponse> = {};
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    responses[q.id] = {
      questionId: q.id,
      status: i === 0 ? 'not_answered' : 'not_visited',
      timeSpentSeconds: 0,
      visitCount: i === 0 ? 1 : 0,
    };
  }
  return responses;
}

export function ensureResponse(
  existing: QuestionResponse | undefined,
  questionId: string,
): QuestionResponse {
  return (
    existing ?? {
      questionId,
      status: 'not_visited',
      timeSpentSeconds: 0,
      visitCount: 0,
    }
  );
}

export function visitQuestionResponse(existing: QuestionResponse | undefined, questionId: string): QuestionResponse {
  const curr = ensureResponse(existing, questionId);
  return {
    ...curr,
    status: curr.status === 'not_visited' ? 'not_answered' : curr.status,
    visitCount: curr.visitCount + 1,
  };
}

export function saveAndNextResponse(question: Question, current: QuestionResponse): QuestionResponse {
  return {
    ...current,
    status: hasResponseAnswer(question, current) ? 'answered' : 'not_answered',
  };
}

export function markForReviewResponse(question: Question, current: QuestionResponse): QuestionResponse {
  return {
    ...current,
    status: hasResponseAnswer(question, current) ? 'answered_marked' : 'marked_review',
  };
}

export function clearQuestionResponse(current: QuestionResponse): QuestionResponse {
  return {
    ...current,
    selectedOption: undefined,
    selectedOptions: undefined,
    numericalAnswer: undefined,
    status: 'not_answered',
  };
}
