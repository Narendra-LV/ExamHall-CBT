import { describe, expect, it } from 'vitest';
import {
  clearQuestionResponse,
  computeAttemptAnalytics,
  createInitialResponses,
  getPaletteCounts,
  markForReviewResponse,
  saveAndNextResponse,
} from '../scoring';
import { BUILTIN_PAPERS } from '../../data/papers';
import type { ExamPaper, ExamSession, QuestionResponse } from '../../types/exam';

describe('scoring & analytics engine', () => {
  it('scores JEE (+4/-1), SSC (+2/-0.5), GATE 1m/2m MCQ, MSQ (0 neg), and NAT (0 neg / range)', () => {
    const paper: ExamPaper = {
      id: 'test-paper',
      title: 'Mixed Scoring Paper',
      examType: 'GATE',
      defaultSkin: 'gate',
      durationMinutes: 60,
      source: 'builtin',
      createdAt: 0,
      sections: [
        { id: 's1', name: 'Sec 1' },
        { id: 's2', name: 'Sec 2' },
      ],
      questions: [
        { id: 'q1', number: 1, sectionId: 's1', type: 'MCQ', marks: 4, negativeMarks: 1, correctAnswer: 'B' },
        { id: 'q2', number: 2, sectionId: 's1', type: 'MCQ', marks: 2, negativeMarks: 0.5, correctAnswer: 'C' },
        { id: 'q3', number: 3, sectionId: 's1', type: 'MCQ', marks: 1, negativeMarks: 1 / 3, correctAnswer: 'A' },
        { id: 'q4', number: 4, sectionId: 's2', type: 'MSQ', marks: 2, negativeMarks: 2 / 3, correctAnswer: ['A', 'C'] },
        { id: 'q5', number: 5, sectionId: 's2', type: 'MSQ', marks: 2, negativeMarks: 2 / 3, correctAnswer: ['B', 'D'] },
        { id: 'q6', number: 6, sectionId: 's2', type: 'NAT', marks: 2, negativeMarks: 1, correctAnswer: { min: 1.8, max: 1.83 } },
        { id: 'q7', number: 7, sectionId: 's2', type: 'NAT', marks: 4, negativeMarks: 1, correctAnswer: 59 },
      ],
    };

    const responses: Record<string, QuestionResponse> = {
      // Correct MCQ (+4)
      q1: { questionId: 'q1', status: 'answered', selectedOption: 'B', timeSpentSeconds: 60, visitCount: 1 },
      // Wrong MCQ (-0.5) AND slow trap (180s)
      q2: { questionId: 'q2', status: 'answered', selectedOption: 'A', timeSpentSeconds: 180, visitCount: 2 },
      // Wrong 1m GATE MCQ (-0.33) AND fast silly mistake (8s)
      q3: { questionId: 'q3', status: 'answered_marked', selectedOption: 'D', timeSpentSeconds: 8, visitCount: 1 },
      // Exact MSQ (+2)
      q4: { questionId: 'q4', status: 'answered', selectedOptions: ['C', 'A'], timeSpentSeconds: 70, visitCount: 1 },
      // Partial MSQ (0 negative!)
      q5: { questionId: 'q5', status: 'answered', selectedOptions: ['B'], timeSpentSeconds: 50, visitCount: 1 },
      // In-range NAT (+2)
      q6: { questionId: 'q6', status: 'answered', numericalAnswer: '1.82', timeSpentSeconds: 80, visitCount: 1 },
      // Marked for review ONLY (no answer -> skipped, 0)
      q7: { questionId: 'q7', status: 'marked_review', timeSpentSeconds: 30, visitCount: 1 },
    };

    const session: ExamSession = {
      id: 'sess-1',
      paperId: paper.id,
      skin: 'gate',
      candidateName: 'Tester',
      startedAt: 0,
      lastUpdatedAt: 1000,
      remainingSeconds: 1000,
      currentQuestionIndex: 0,
      responses,
      isSubmitted: true,
      submittedAt: 1000,
    };

    const analytics = computeAttemptAnalytics(paper, session);
    // Expected: 4 - 0.5 - 0.3333 + 2 + 0 + 2 + 0 = 7.1667 -> 7.17
    expect(analytics.totalScore).toBeCloseTo(7.17, 2);
    expect(analytics.maxScore).toBe(17);
    expect(analytics.correct).toBe(3);
    expect(analytics.wrong).toBe(3);
    expect(analytics.skipped).toBe(1);
    expect(analytics.accuracyPercent).toBe(50);
    expect(analytics.slowWrongCount).toBe(1);
    expect(analytics.fastWrongCount).toBe(1);
    expect(analytics.evaluations.find((e) => e.questionId === 'q2')?.timeCategory).toBe('slow_wrong');
    expect(analytics.evaluations.find((e) => e.questionId === 'q3')?.timeCategory).toBe('fast_wrong');
    expect(analytics.evaluations.find((e) => e.questionId === 'q5')?.awardedMarks).toBe(0);
    expect(analytics.evaluations.find((e) => e.questionId === 'q7')?.outcome).toBe('skipped');
  });

  it('tracks exact 5 NTA/GATE palette status transitions correctly', () => {
    const q = { id: 'q1', number: 1, sectionId: 's', type: 'MCQ' as const, marks: 4, negativeMarks: 1 };
    const q2 = { id: 'q2', number: 2, sectionId: 's', type: 'MCQ' as const, marks: 4, negativeMarks: 1 };
    const init = createInitialResponses([q, q2]);
    expect(getPaletteCounts([q, q2], init)).toEqual({
      notVisited: 1,
      notAnswered: 1,
      answered: 0,
      markedReview: 0,
      answeredMarked: 0,
    });

    const saved = saveAndNextResponse(q, { ...init.q1, selectedOption: 'A' });
    expect(saved.status).toBe('answered');

    const ansMarked = markForReviewResponse(q, { ...init.q1, selectedOption: 'A' });
    expect(ansMarked.status).toBe('answered_marked');

    const onlyMarked = markForReviewResponse(q, init.q1);
    expect(onlyMarked.status).toBe('marked_review');

    const cleared = clearQuestionResponse(saved);
    expect(cleared.status).toBe('not_answered');
    expect(cleared.selectedOption).toBeUndefined();
  });

  it('validates all 3 built-in practice papers score 100% with their own answer keys', () => {
    for (const paper of BUILTIN_PAPERS) {
      const ids = new Set(paper.questions.map((q) => q.id));
      expect(ids.size).toBe(paper.questions.length);

      const sectionIds = new Set(paper.sections.map((s) => s.id));
      const responses: Record<string, QuestionResponse> = {};

      for (const q of paper.questions) {
        expect(sectionIds.has(q.sectionId)).toBe(true);
        expect(q.correctAnswer).toBeDefined();

        if (q.type === 'MCQ') {
          responses[q.id] = {
            questionId: q.id,
            status: 'answered',
            selectedOption: String(q.correctAnswer),
            timeSpentSeconds: 45,
            visitCount: 1,
          };
        } else if (q.type === 'MSQ') {
          responses[q.id] = {
            questionId: q.id,
            status: 'answered',
            selectedOptions: q.correctAnswer as string[],
            timeSpentSeconds: 60,
            visitCount: 1,
          };
        } else {
          const val =
            typeof q.correctAnswer === 'number'
              ? String(q.correctAnswer)
              : String(((q.correctAnswer as { min: number; max: number }).min + (q.correctAnswer as { min: number; max: number }).max) / 2);
          responses[q.id] = {
            questionId: q.id,
            status: 'answered',
            numericalAnswer: val,
            timeSpentSeconds: 75,
            visitCount: 1,
          };
        }
      }

      const session: ExamSession = {
        id: `verify-${paper.id}`,
        paperId: paper.id,
        skin: paper.defaultSkin,
        candidateName: 'Verifier',
        startedAt: 0,
        lastUpdatedAt: 100,
        remainingSeconds: 100,
        currentQuestionIndex: 0,
        responses,
        isSubmitted: true,
        submittedAt: 100,
      };

      const analytics = computeAttemptAnalytics(paper, session);
      expect(analytics.totalScore).toBe(analytics.maxScore);
      expect(analytics.accuracyPercent).toBe(100);
      expect(analytics.wrong).toBe(0);
      expect(analytics.skipped).toBe(0);
    }
  });
});
