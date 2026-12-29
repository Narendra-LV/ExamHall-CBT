import { describe, expect, it } from 'vitest';
import {
  applyAnswerKeyToQuestions,
  detectAnswerKeyPage,
  parseAnswerKeyText,
} from '../answerKeyParser';
import type { Question } from '../../types/exam';

describe('answerKeyParser', () => {
  it('parses standard list formats: "1. A", "2-B", "3 (C)", "Q.4: D"', () => {
    const text = `
      Answer Key
      1. A
      2-B
      3 (C)
      Q.4: D
      Question 5) a
    `;
    const res = parseAnswerKeyText(text);
    expect(res.map).toEqual({ 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'A' });
  });

  it('parses compact quick-paste format "1A 2C 3D 4B"', () => {
    const res = parseAnswerKeyText('1A 2C 3D 4B 5a');
    expect(res.map).toEqual({ 1: 'A', 2: 'C', 3: 'D', 4: 'B', 5: 'A' });
  });

  it('parses multi-column trailing answer key table rows', () => {
    const text = `
      1. A   26. B   51. C
      2. D   27. A   52. B
      3. C   28. D   53. A
    `;
    const res = parseAnswerKeyText(text);
    expect(res.entries).toHaveLength(9);
    expect(res.map[1]).toBe('A');
    expect(res.map[26]).toBe('B');
    expect(res.map[53]).toBe('A');
  });

  it('parses MSQ and NAT numerical / range answers', () => {
    const text = `
      1. A,C
      2: BD
      3. 12.5
      4. -3.25
      5. 10 to 12
      6. 1.80-1.83
    `;
    const res = parseAnswerKeyText(text);
    expect(res.map[1]).toEqual(['A', 'C']);
    expect(res.map[2]).toEqual(['B', 'D']);
    expect(res.map[3]).toBe(12.5);
    expect(res.map[4]).toBe(-3.25);
    expect(res.map[5]).toEqual({ min: 10, max: 12 });
    expect(res.map[6]).toEqual({ min: 1.8, max: 1.83 });
  });

  it('parses unnumbered raw letter sequences like "ABCDAC"', () => {
    const res = parseAnswerKeyText('ABCDAC');
    expect(res.map).toEqual({ 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'A', 6: 'C' });
  });

  it('detects trailing answer key pages and rejects normal prose question pages', () => {
    const keyLines = [
      'Official Answer Key — Set A',
      '1. A  2. C  3. D  4. B  5. A',
      '6. C  7. B  8. D  9. A  10. C',
    ];
    const questionLines = [
      'A train moving at 72 km/h crosses a pole in 15 seconds. What is the length of the train?',
      'Choose the most appropriate option from the list below after verifying all unit conversions carefully.',
      'Explain your reasoning when solving motion problems with constant velocity and uniform acceleration.',
    ];

    expect(detectAnswerKeyPage(keyLines).isAnswerKey).toBe(true);
    expect(detectAnswerKeyPage(questionLines).isAnswerKey).toBe(false);
  });

  it('applies parsed keys and infers MSQ/NAT question types automatically', () => {
    const qs: Question[] = [
      { id: 'q1', number: 1, sectionId: 's', type: 'MCQ', marks: 2, negativeMarks: 0.5 },
      { id: 'q2', number: 2, sectionId: 's', type: 'MCQ', marks: 2, negativeMarks: 0.5 },
      { id: 'q3', number: 3, sectionId: 's', type: 'MCQ', marks: 2, negativeMarks: 0.5 },
    ];
    const updated = applyAnswerKeyToQuestions(qs, {
      1: 'B',
      2: ['A', 'D'],
      3: 42.5,
    });
    expect(updated[0]).toMatchObject({ type: 'MCQ', correctAnswer: 'B' });
    expect(updated[1]).toMatchObject({ type: 'MSQ', correctAnswer: ['A', 'D'] });
    expect(updated[2]).toMatchObject({ type: 'NAT', correctAnswer: 42.5 });
  });
});
