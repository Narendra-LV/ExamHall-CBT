import { describe, expect, it } from 'vitest';
import {
  createBackupJson,
  filterMistakeQuestions,
  generateAnkiTsv,
  generateMistakeBookHtml,
  generateMistakeCsv,
  parseBackupJson,
} from '../mistakeBook';
import { computeAttemptAnalytics } from '../scoring';
import type { ExamPaper, ExamSession } from '../../types/exam';

const samplePaper: ExamPaper = {
  id: 'mb-paper',
  title: 'Physics & Math Drill',
  examType: 'JEE_MAIN',
  defaultSkin: 'nta',
  durationMinutes: 30,
  source: 'pdf',
  createdAt: 1000,
  sections: [
    { id: 'phy', name: 'Physics' },
    { id: 'math', name: 'Math' },
  ],
  questions: [
    {
      id: 'q1',
      number: 1,
      sectionId: 'phy',
      type: 'MCQ',
      text: 'Force = mass × acceleration?',
      options: [
        { id: 'A', text: 'True' },
        { id: 'B', text: 'False' },
      ],
      correctAnswer: 'A',
      marks: 4,
      negativeMarks: 1,
      explanation: 'Newton second law.',
    },
    {
      id: 'q2',
      number: 2,
      sectionId: 'phy',
      type: 'MCQ',
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      correctAnswer: 'C',
      marks: 4,
      negativeMarks: 1,
    },
    {
      id: 'q3',
      number: 3,
      sectionId: 'math',
      type: 'MCQ',
      text: 'Derivative of sin(x), comma test?',
      correctAnswer: 'B',
      marks: 4,
      negativeMarks: 1,
    },
    {
      id: 'q4',
      number: 4,
      sectionId: 'math',
      type: 'MCQ',
      text: '2 + 2 = ?',
      correctAnswer: 'A',
      marks: 4,
      negativeMarks: 1,
    },
  ],
};

const sampleSession: ExamSession = {
  id: 'mb-session',
  paperId: samplePaper.id,
  skin: 'nta',
  candidateName: 'Asha',
  startedAt: 0,
  lastUpdatedAt: 100,
  remainingSeconds: 500,
  currentQuestionIndex: 0,
  isSubmitted: true,
  submittedAt: 100,
  responses: {
    q1: { questionId: 'q1', status: 'answered', selectedOption: 'A', timeSpentSeconds: 60, visitCount: 1 },
    q2: { questionId: 'q2', status: 'answered', selectedOption: 'A', timeSpentSeconds: 200, visitCount: 1 }, // slow_wrong
    q3: { questionId: 'q3', status: 'answered', selectedOption: 'D', timeSpentSeconds: 8, visitCount: 1 }, // fast_wrong
    q4: { questionId: 'q4', status: 'not_visited', timeSpentSeconds: 0, visitCount: 0 }, // skipped
  },
};

describe('mistakeBook filters & exporters', () => {
  const analytics = computeAttemptAnalytics(samplePaper, sampleSession);

  it('filters wrong_and_skipped, wrong_only, skipped_only, slow_wrong, fast_wrong & section', () => {
    expect(filterMistakeQuestions(samplePaper, analytics, 'wrong_and_skipped').map((i) => i.question.id)).toEqual([
      'q2',
      'q3',
      'q4',
    ]);
    expect(filterMistakeQuestions(samplePaper, analytics, 'wrong_only').map((i) => i.question.id)).toEqual([
      'q2',
      'q3',
    ]);
    expect(filterMistakeQuestions(samplePaper, analytics, 'skipped_only').map((i) => i.question.id)).toEqual([
      'q4',
    ]);
    expect(filterMistakeQuestions(samplePaper, analytics, 'slow_wrong').map((i) => i.question.id)).toEqual([
      'q2',
    ]);
    expect(filterMistakeQuestions(samplePaper, analytics, 'fast_wrong').map((i) => i.question.id)).toEqual([
      'q3',
    ]);
    expect(
      filterMistakeQuestions(samplePaper, analytics, 'wrong_and_skipped', 'math').map((i) => i.question.id),
    ).toEqual(['q3', 'q4']);
  });

  it('generates Anki TSV with tags and CSV with proper quoting', () => {
    const items = filterMistakeQuestions(samplePaper, analytics, 'wrong_and_skipped');
    const tsv = generateAnkiTsv(samplePaper, items);
    const tsvLines = tsv.split('\n');
    expect(tsvLines).toHaveLength(3);
    expect(tsvLines[0]).toContain('examhall');
    expect(tsvLines[0]).toContain('time_trap');
    expect(tsvLines[1]).toContain('silly_mistake');

    const csv = generateMistakeCsv(samplePaper, items);
    expect(csv).toContain('"Derivative of sin(x), comma test?"');
  });

  it('generates printable Mistake Book HTML including embedded PDF card image', () => {
    const items = filterMistakeQuestions(samplePaper, analytics, 'wrong_and_skipped');
    const html = generateMistakeBookHtml(samplePaper, sampleSession, analytics, items);
    expect(html).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(html).toContain('Slow &amp; Wrong (Trap)');
    expect(html).toContain('Fast &amp; Wrong (Silly)');
    expect(html).toContain('window.print()');
  });

  it('round-trips JSON backup and rejects malformed backups', () => {
    const json = createBackupJson([samplePaper], [sampleSession]);
    const parsed = parseBackupJson(json);
    expect(parsed.papers).toHaveLength(1);
    expect(parsed.sessions).toHaveLength(1);
    expect(parsed.papers[0].id).toBe(samplePaper.id);

    expect(() => parseBackupJson('{"foo":"bar"}')).toThrow();
  });
});
