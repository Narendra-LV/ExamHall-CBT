import { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardPaste, Grid3X3, Trash2, Upload, X } from 'lucide-react';
import type { CorrectAnswer, ExamPaper, Question, QuestionType } from '../types/exam';
import { formatAnswerKeyToText, parseAnswerKeyText } from '../lib/answerKeyParser';
import { formatCorrectAnswer } from '../lib/scoring';

interface AnswerKeyModalProps {
  paper: ExamPaper;
  onClose: () => void;
  onApply: (updatedQuestions: Question[]) => void;
}

type KeyTab = 'paste' | 'omr' | 'file';

export function AnswerKeyModal({ paper, onClose, onApply }: AnswerKeyModalProps) {
  const [tab, setTab] = useState<KeyTab>('paste');
  const [rawPaste, setRawPaste] = useState(() => formatAnswerKeyToText(paper.questions));
  const [draftQuestions, setDraftQuestions] = useState<Question[]>(() =>
    paper.questions.map((q) => ({ ...q })),
  );
  const [fileError, setFileError] = useState<string | null>(null);

  const parsedPreview = useMemo(() => parseAnswerKeyText(rawPaste), [rawPaste]);

  const keyedCount = useMemo(
    () => draftQuestions.filter((q) => q.correctAnswer !== undefined).length,
    [draftQuestions],
  );

  const handleApplyPaste = () => {
    const map = parsedPreview.map;
    const next = draftQuestions.map((q) => {
      if (!(q.number in map)) return q;
      const ans = map[q.number];
      let nextType: QuestionType = q.type;
      if (Array.isArray(ans) && ans.length > 1) nextType = 'MSQ';
      else if (typeof ans === 'number' || (typeof ans === 'object' && !Array.isArray(ans))) {
        nextType = 'NAT';
      }
      return { ...q, type: nextType, correctAnswer: ans };
    });
    setDraftQuestions(next);
    setTab('omr');
  };

  const setQuestionAnswer = (qId: string, answer: CorrectAnswer | undefined) => {
    setDraftQuestions((prev) =>
      prev.map((q) => (q.id === qId ? { ...q, correctAnswer: answer } : q)),
    );
  };

  const toggleQuestionType = (qId: string) => {
    setDraftQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const order: QuestionType[] = ['MCQ', 'MSQ', 'NAT'];
        const nextType = order[(order.indexOf(q.type) + 1) % order.length];
        return { ...q, type: nextType, correctAnswer: undefined };
      }),
    );
  };

  const handleToggleMsqLetter = (q: Question, letter: string) => {
    const existing = Array.isArray(q.correctAnswer)
      ? q.correctAnswer
      : typeof q.correctAnswer === 'string' && /^[A-D]$/i.test(q.correctAnswer)
        ? [q.correctAnswer.toUpperCase()]
        : [];
    const next = existing.includes(letter)
      ? existing.filter((l) => l !== letter)
      : [...existing, letter].sort();
    setQuestionAnswer(q.id, next.length > 0 ? next : undefined);
  };

  const handleFileUpload = async (file: File) => {
    setFileError(null);
    try {
      const text = await file.text();
      setRawPaste(text);
      setTab('paste');
    } catch {
      setFileError('Could not read text file. Please paste the answer key directly.');
    }
  };

  const handleSaveAndClose = () => {
    // If the user is on the paste tab and edited text without clicking "Load into Grid", auto-merge it!
    if (tab === 'paste' && parsedPreview.entries.length > 0) {
      const merged = draftQuestions.map((q) => {
        if (!(q.number in parsedPreview.map)) return q;
        const ans = parsedPreview.map[q.number];
        let nextType: QuestionType = q.type;
        if (Array.isArray(ans) && ans.length > 1) nextType = 'MSQ';
        else if (typeof ans === 'number' || (typeof ans === 'object' && !Array.isArray(ans))) {
          nextType = 'NAT';
        }
        return { ...q, type: nextType, correctAnswer: ans };
      });
      onApply(merged);
      onClose();
      return;
    }
    onApply(draftQuestions);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-slate-900 px-5 py-3.5 text-white">
          <div>
            <h2 className="text-base font-bold">Answer Key Manager</h2>
            <p className="text-xs text-slate-300">
              {paper.title} • {keyedCount} / {draftQuestions.length} answers configured
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 hover:bg-white/15"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-5 pt-2">
          <button
            type="button"
            onClick={() => setTab('paste')}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === 'paste'
                ? 'border-blue-700 text-blue-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardPaste className="h-4 w-4" />
            Quick-Paste Parser
          </button>
          <button
            type="button"
            onClick={() => setTab('omr')}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === 'omr'
                ? 'border-blue-700 text-blue-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Grid3X3 className="h-4 w-4" />
            OMR Tap-Grid ({keyedCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('file')}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === 'file'
                ? 'border-blue-700 text-blue-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="h-4 w-4" />
            Import Text/CSV
          </button>
        </div>

        {/* Content */}
        <div className="exam-scroll flex-1 overflow-y-auto p-5">
          {tab === 'paste' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                <strong>Supported formats:</strong> <code>1A 2C 3D</code>, <code>1. A</code>,{' '}
                <code>1-B</code>, <code>1 (C)</code>, <code>Q.4: A,C</code> (MSQ),{' '}
                <code>5. 12.5</code> or <code>6. 10 to 12</code> (NAT), or raw letters{' '}
                <code>ABCDACDB</code>.
              </div>
              <textarea
                rows={7}
                value={rawPaste}
                onChange={(e) => setRawPaste(e.target.value)}
                placeholder={'Example:\n1A 2C 3D 4B 5A\n6. A,C\n7. 12.5'}
                className="w-full rounded-lg border border-slate-300 p-3 font-mono text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-200"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Detected:{' '}
                  <strong className="text-emerald-700">
                    {parsedPreview.entries.length} answer{parsedPreview.entries.length === 1 ? '' : 's'}
                  </strong>
                  {parsedPreview.warnings.length > 0 && (
                    <span className="ml-2 text-amber-700">{parsedPreview.warnings[0]}</span>
                  )}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRawPaste('')}
                    className="rounded border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Clear Text
                  </button>
                  <button
                    type="button"
                    disabled={parsedPreview.entries.length === 0}
                    onClick={handleApplyPaste}
                    className="flex items-center gap-1 rounded bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Preview in OMR Grid
                  </button>
                </div>
              </div>

              {parsedPreview.entries.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="mb-2 text-xs font-bold text-slate-700">Live Parsed Preview</div>
                  <div className="flex flex-wrap gap-1.5">
                    {parsedPreview.entries.slice(0, 120).map((entry) => (
                      <span
                        key={entry.questionNumber}
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800"
                      >
                        Q{entry.questionNumber}:{' '}
                        <span className="text-emerald-700">{formatCorrectAnswer(entry.answer)}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'omr' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-600">
                  Tap bubbles directly or toggle a question type badge to switch between MCQ, MSQ,
                  and NAT.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setDraftQuestions((prev) => prev.map((q) => ({ ...q, correctAnswer: undefined })))
                  }
                  className="flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear All Keys
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {draftQuestions.map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="min-w-[34px] text-xs font-extrabold text-slate-900">
                        Q{q.number}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleQuestionType(q.id)}
                        title="Click to cycle MCQ / MSQ / NAT"
                        className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-300 hover:bg-blue-50 hover:text-blue-700"
                      >
                        {q.type}
                      </button>
                    </div>

                    {q.type === 'NAT' ? (
                      <input
                        type="text"
                        value={
                          typeof q.correctAnswer === 'number'
                            ? String(q.correctAnswer)
                            : typeof q.correctAnswer === 'object' &&
                                q.correctAnswer !== null &&
                                !Array.isArray(q.correctAnswer)
                              ? `${q.correctAnswer.min}-${q.correctAnswer.max}`
                              : ''
                        }
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          if (!v) {
                            setQuestionAnswer(q.id, undefined);
                            return;
                          }
                          const rMatch = v.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
                          if (rMatch) {
                            setQuestionAnswer(q.id, {
                              min: Math.min(Number(rMatch[1]), Number(rMatch[2])),
                              max: Math.max(Number(rMatch[1]), Number(rMatch[2])),
                            });
                            return;
                          }
                          const n = Number(v);
                          if (Number.isFinite(n)) setQuestionAnswer(q.id, n);
                        }}
                        placeholder="e.g. 12.5"
                        className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs outline-none focus:border-blue-600"
                      />
                    ) : (
                      <div className="flex items-center gap-1">
                        {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                          const active =
                            q.type === 'MSQ'
                              ? Array.isArray(q.correctAnswer) && q.correctAnswer.includes(letter)
                              : q.correctAnswer === letter;
                          return (
                            <button
                              key={letter}
                              type="button"
                              onClick={() =>
                                q.type === 'MSQ'
                                  ? handleToggleMsqLetter(q, letter)
                                  : setQuestionAnswer(q.id, active ? undefined : letter)
                              }
                              className={`h-7 w-7 rounded-full text-xs font-bold transition ${
                                active
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : 'border border-slate-300 bg-white text-slate-700 hover:border-slate-500'
                              }`}
                            >
                              {letter}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'file' && (
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition hover:border-blue-500 hover:bg-blue-50/40">
                <Upload className="mb-2 h-8 w-8 text-blue-700" />
                <span className="text-sm font-bold text-slate-900">
                  Choose a .txt or .csv answer key file
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Parsed 100% locally in your browser — never uploaded.
                </span>
                <input
                  type="file"
                  accept=".txt,.csv,.tsv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f);
                  }}
                />
              </label>
              {fileError && <p className="text-xs font-semibold text-rose-600">{fileError}</p>}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-xs text-slate-500">
            Changes update scoring &amp; analytics immediately.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAndClose}
              className="rounded bg-emerald-600 px-5 py-1.5 text-sm font-bold text-white shadow hover:bg-emerald-700"
            >
              Save Answer Key
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
