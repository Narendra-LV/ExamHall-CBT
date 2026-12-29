import type { CorrectAnswer, Question, QuestionType } from '../types/exam';
import { formatCorrectAnswer } from './scoring';

export interface ParsedAnswerEntry {
  questionNumber: number;
  answer: CorrectAnswer;
  inferredType: QuestionType;
  rawToken: string;
}

export interface AnswerKeyParseResult {
  entries: ParsedAnswerEntry[];
  warnings: string[];
  map: Record<number, CorrectAnswer>;
}

const OPTION_LETTERS_RE = /^[A-D](?:\s*,\s*[A-D])*$/i;
const COMPACT_MSQ_RE = /^[A-D]{2,4}$/i;
const NUMERIC_RANGE_RE = /^(-?\d+(?:\.\d+)?)\s*(?:to|–|—|-)\s*(-?\d+(?:\.\d+)?)$/i;
const NUMERIC_SINGLE_RE = /^-?\d+(?:\.\d+)?$/;

function normalizeValue(raw: string): { answer: CorrectAnswer; inferredType: QuestionType } | null {
  const cleaned = raw
    .trim()
    .replace(/^[(\[{]+|[)\]}.,;]+$/g, '')
    .trim();

  if (!cleaned) return null;

  // Single MCQ option: A, B, C, D (or lowercase)
  if (/^[A-D]$/i.test(cleaned)) {
    return { answer: cleaned.toUpperCase(), inferredType: 'MCQ' };
  }

  // Option index digit? No — digits 1-4 are ambiguous with NAT numerical answers.
  // MSQ comma separated: A, C or A,B,D
  if (OPTION_LETTERS_RE.test(cleaned)) {
    const letters = [...new Set(cleaned.split(',').map((s) => s.trim().toUpperCase()))].sort();
    if (letters.length === 1) {
      return { answer: letters[0], inferredType: 'MCQ' };
    }
    return { answer: letters, inferredType: 'MSQ' };
  }

  // MSQ compact: AC, ABD
  if (COMPACT_MSQ_RE.test(cleaned)) {
    const letters = [...new Set(cleaned.toUpperCase().split(''))].sort();
    if (letters.length >= 2) {
      return { answer: letters, inferredType: 'MSQ' };
    }
  }

  // Numeric range: "10 to 12", "1.5-2.0"
  const rangeMatch = cleaned.match(NUMERIC_RANGE_RE);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return {
        answer: { min: Math.min(a, b), max: Math.max(a, b) },
        inferredType: 'NAT',
      };
    }
  }

  // Single numerical answer
  if (NUMERIC_SINGLE_RE.test(cleaned)) {
    const n = Number(cleaned);
    if (Number.isFinite(n)) {
      return { answer: n, inferredType: 'NAT' };
    }
  }

  return null;
}

const NOISE_LINE_RE =
  /^(?:answer\s*key|official\s*answer|solutions?|hints?|page\s*\d+|set\s*[a-d]|paper\s*[ivx\d]+|section\s*[a-z\d]+|physics|chemistry|mathematics|maths|biology|english|reasoning|quant|general\s+awareness|computer\s+science|aptitude|q\.?\s*no\.?\s+ans(?:wer)?)$/i;

/**
 * Parses answer keys from almost any common format:
 * - "1. A", "1) B", "1-C", "1 (D)", "Q.1 A", "Question 2: B"
 * - Compact paste: "1A 2C 3D 4B", "1-a, 2-b; 3-c"
 * - Multi-column trailing PDF answer key lines: "1. A   26. B   51. C"
 * - MSQ: "4. A,C", "5: BD"
 * - NAT: "6. 12.5", "7. -3.2", "8. 10 to 12"
 * - Pure unnumbered sequence: "ABCDACDB" or "A, B, C, D"
 */
export function parseAnswerKeyText(rawText: string): AnswerKeyParseResult {
  const warnings: string[] = [];
  const entriesByNum = new Map<number, ParsedAnswerEntry>();

  const sanitized = rawText.replace(/\r/g, '\n').trim();
  if (!sanitized) {
    return { entries: [], warnings: [], map: {} };
  }

  // Filter obvious header/footer noise lines
  const lines = sanitized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !NOISE_LINE_RE.test(l) && !/^https?:\/\//i.test(l));

  const cleanedText = lines.join('\n');

  // Pattern captures numbered pairs including ranges and MSQ lists:
  // e.g. "Q.12. A,C", "1-B", "2 (C)", "3A", "4: 10 to 12", "5. -2.5"
  const pairRegex =
    /(?:^|[\s,;|])(?:Q(?:ues(?:tion)?)?\.?\s*-?\s*)?(\d{1,3})(?:\s*(?:[.):\-=])\s*|\s*\(\s*|\s+(?=[A-D]{1,4}(?:$|[\s,;|)])|-?\d)|(?=[A-D]{1,4}(?:$|[\s,;|])))((?:[A-D](?:\s*,\s*[A-D])+|[A-D]{1,4}|-?\d+(?:\.\d+)?\s*(?:to|–|—|-)\s*-?\d+(?:\.\d+)?|-?\d+(?:\.\d+)?))\)?(?=$|[\s,;|])/gi;

  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(cleanedText)) !== null) {
    const qNum = Number(match[1]);
    const valRaw = match[2];
    if (!Number.isInteger(qNum) || qNum < 1 || qNum > 500) continue;

    // Guard against matching standalone "12 13" where 13 looks like next Q number separated by space
    const afterChar = cleanedText[match.index + match[0].length];
    const hasExplicitSeparator = /[.):\-=(]/.test(match[0].slice(match[0].indexOf(match[1]) + match[1].length));
    if (!hasExplicitSeparator && /^\d+$/.test(valRaw.trim()) && afterChar === '.') {
      continue;
    }

    const parsed = normalizeValue(valRaw);
    if (!parsed) {
      warnings.push(`Could not interpret answer "${valRaw}" for Q${qNum}`);
      continue;
    }

    // Avoid overwriting an entry parsed from a strong separator with an accidental weak match
    const existing = entriesByNum.get(qNum);
    if (existing && !hasExplicitSeparator) continue;

    entriesByNum.set(qNum, {
      questionNumber: qNum,
      answer: parsed.answer,
      inferredType: parsed.inferredType,
      rawToken: `${qNum} -> ${valRaw.trim()}`,
    });
  }

  // Fallback: pure unnumbered letter sequence like "ABCDACDB" or "A B C D" or "A, B, C, D"
  if (entriesByNum.size === 0) {
    const compactOnlyLetters = cleanedText.replace(/[\s,;|]+/g, '').toUpperCase();
    if (/^[A-D]{2,}$/.test(compactOnlyLetters)) {
      for (let i = 0; i < compactOnlyLetters.length; i += 1) {
        entriesByNum.set(i + 1, {
          questionNumber: i + 1,
          answer: compactOnlyLetters[i],
          inferredType: 'MCQ',
          rawToken: `${i + 1} -> ${compactOnlyLetters[i]}`,
        });
      }
    } else if (/^[A-D]$/i.test(cleanedText)) {
      entriesByNum.set(1, {
        questionNumber: 1,
        answer: cleanedText.toUpperCase(),
        inferredType: 'MCQ',
        rawToken: `1 -> ${cleanedText.toUpperCase()}`,
      });
    } else {
      warnings.push('No valid answer pairs found. Try formats like "1. A, 2. C" or "1A 2C 3D" or "ABCD".');
    }
  }

  const entries = Array.from(entriesByNum.values()).sort((a, b) => a.questionNumber - b.questionNumber);
  const map: Record<number, CorrectAnswer> = {};
  for (const e of entries) {
    map[e.questionNumber] = e.answer;
  }

  return { entries, warnings, map };
}

/**
 * Heuristically determines whether a PDF page (given its extracted lines) is a trailing answer key page.
 */
export function detectAnswerKeyPage(lines: string[]): {
  isAnswerKey: boolean;
  confidence: number;
  parsedCount: number;
} {
  const joined = lines.join('\n').trim();
  if (!joined) return { isAnswerKey: false, confidence: 0, parsedCount: 0 };

  const hasKeyword = /\b(?:answer\s*key|answers?\s*sheet|official\s*keys?|correct\s*answers?|key\s*table)\b/i.test(
    joined.slice(0, 600),
  );

  // Exclude solution pages with heavy prose unless keyword strongly dominates with high pair ratio
  const parsed = parseAnswerKeyText(joined);
  const parsedCount = parsed.entries.length;
  const wordCount = joined.split(/\s+/).filter(Boolean).length;
  const pairDensity = wordCount > 0 ? (parsedCount * 2) / wordCount : 0;

  let confidence = 0;
  if (hasKeyword) confidence += 0.45;
  if (parsedCount >= 5) confidence += 0.25;
  if (parsedCount >= 15) confidence += 0.15;
  if (pairDensity >= 0.45) confidence += 0.25;
  else if (pairDensity >= 0.28) confidence += 0.1;

  // Penalize pages filled with long English sentences (likely actual questions or prose solutions)
  const avgLineLen = lines.length > 0 ? joined.length / lines.length : 0;
  if (avgLineLen > 95 && pairDensity < 0.35) {
    confidence -= 0.4;
  }

  const isAnswerKey = parsedCount >= 3 && (confidence >= 0.55 || (hasKeyword && parsedCount >= 3));
  return {
    isAnswerKey,
    confidence: Math.max(0, Math.min(1, Number(confidence.toFixed(2)))),
    parsedCount,
  };
}

export function formatAnswerKeyToText(questions: Question[]): string {
  const lines: string[] = [];
  for (const q of questions) {
    if (q.correctAnswer === undefined) continue;
    const val = formatCorrectAnswer(q.correctAnswer);
    if (val !== 'Not set') {
      lines.push(`${q.number}. ${val}`);
    }
  }
  return lines.join('\n');
}

export function applyAnswerKeyToQuestions(
  questions: Question[],
  answerMap: Record<number, CorrectAnswer>,
): Question[] {
  return questions.map((q) => {
    if (!(q.number in answerMap)) return q;
    const nextAnswer = answerMap[q.number];
    let nextType = q.type;
    if (Array.isArray(nextAnswer) && nextAnswer.length > 1) {
      nextType = 'MSQ';
    } else if (typeof nextAnswer === 'number' || (typeof nextAnswer === 'object' && !Array.isArray(nextAnswer))) {
      nextType = 'NAT';
    }
    return {
      ...q,
      type: nextType,
      correctAnswer: nextAnswer,
    };
  });
}
