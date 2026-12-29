import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  KeyRound,
  Layers,
  Merge,
  Play,
  Plus,
  Scissors,
  Trash2,
  Undo2,
  AlertTriangle,
} from 'lucide-react';
import type { ExamPaper, ExamSection, Question, QuestionType } from '../types/exam';
import { adjustCropBounds } from '../lib/pdfCropper';
import {
  mergeTwoQuestionImages,
  reCropQuestionFromPdfBytes,
  splitQuestionImage,
} from '../lib/pdfProcessor';
import { formatCorrectAnswer, formatMarks } from '../lib/scoring';
import { AnswerKeyModal } from './AnswerKeyModal';

interface QuickCropReviewProps {
  paper: ExamPaper;
  pdfBytes?: ArrayBuffer;
  layoutHint?: string;
  scannedPagesCount?: number;
  detectedKeyCount?: number;
  onSavePaper: (updated: ExamPaper) => void;
  onStartExam: (updated: ExamPaper) => void;
  onBack: () => void;
}

export function QuickCropReview({
  paper: initialPaper,
  pdfBytes,
  layoutHint,
  scannedPagesCount = 0,
  detectedKeyCount = 0,
  onSavePaper,
  onStartExam,
  onBack,
}: QuickCropReviewProps) {
  const [paper, setPaper] = useState<ExamPaper>(initialPaper);
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [newSectionName, setNewSectionName] = useState('');
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [splitTarget, setSplitTarget] = useState<{ qId: string; ratio: number } | null>(null);
  const [deletedStack, setDeletedStack] = useState<Array<{ question: Question; index: number }>>([]);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  };

  const commitPaper = (next: ExamPaper) => {
    const withTotal: ExamPaper = {
      ...next,
      metadata: {
        ...next.metadata,
        totalMarks: next.questions.reduce((acc, q) => acc + q.marks, 0),
      },
    };
    setPaper(withTotal);
    onSavePaper(withTotal);
  };

  const renumber = (qs: Question[]) => qs.map((q, idx) => ({ ...q, number: idx + 1 }));

  const filteredQuestions = useMemo(() => {
    return paper.questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => sectionFilter === 'all' || q.sectionId === sectionFilter);
  }, [paper.questions, sectionFilter]);

  const keyedCount = useMemo(
    () => paper.questions.filter((q) => q.correctAnswer !== undefined).length,
    [paper.questions],
  );

  const handleDelete = (globalIdx: number) => {
    const removed = paper.questions[globalIdx];
    if (!removed) return;
    setDeletedStack((prev) => [...prev, { question: removed, index: globalIdx }]);
    const remaining = renumber(paper.questions.filter((_, i) => i !== globalIdx));
    commitPaper({ ...paper, questions: remaining });
    showToast(`Deleted Q${removed.number}. Click Undo to restore.`);
  };

  const handleUndoDelete = () => {
    const last = deletedStack[deletedStack.length - 1];
    if (!last) return;
    const copy = [...paper.questions];
    copy.splice(Math.min(last.index, copy.length), 0, last.question);
    setDeletedStack((prev) => prev.slice(0, -1));
    commitPaper({ ...paper, questions: renumber(copy) });
    showToast('Restored deleted card.');
  };

  const handleMergeWithNext = async (globalIdx: number) => {
    const first = paper.questions[globalIdx];
    const second = paper.questions[globalIdx + 1];
    if (!first || !second) return;
    setBusyCardId(first.id);
    try {
      let mergedImg = first.imageDataUrl;
      if (first.imageDataUrl && second.imageDataUrl) {
        mergedImg = await mergeTwoQuestionImages(first.imageDataUrl, second.imageDataUrl);
      } else {
        mergedImg = first.imageDataUrl ?? second.imageDataUrl;
      }

      const mergedQuestion: Question = {
        ...first,
        imageDataUrl: mergedImg,
        text: [first.text, second.text].filter(Boolean).join('\n\n') || undefined,
      };
      const nextList = [...paper.questions];
      nextList.splice(globalIdx, 2, mergedQuestion);
      commitPaper({ ...paper, questions: renumber(nextList) });
      showToast(`Merged Q${first.number} and Q${second.number}.`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmSplit = async (globalIdx: number, ratio: number) => {
    const target = paper.questions[globalIdx];
    if (!target || !target.imageDataUrl) return;
    setBusyCardId(target.id);
    try {
      const [topImg, bottomImg] = await splitQuestionImage(target.imageDataUrl, ratio);
      const qTop: Question = {
        ...target,
        id: `${target.id}-a-${Date.now()}`,
        imageDataUrl: topImg,
      };
      const qBottom: Question = {
        ...target,
        id: `${target.id}-b-${Date.now()}`,
        imageDataUrl: bottomImg,
        correctAnswer: undefined,
      };
      const nextList = [...paper.questions];
      nextList.splice(globalIdx, 1, qTop, qBottom);
      commitPaper({ ...paper, questions: renumber(nextList) });
      setSplitTarget(null);
      showToast(`Split Q${target.number} into 2 cards.`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleAdjustBounds = async (globalIdx: number, deltaTop: number, deltaBottom: number) => {
    const target = paper.questions[globalIdx];
    if (!target || !target.pdfMeta || !pdfBytes) {
      showToast('Original PDF bytes not available for live bound re-crop; use Split instead.');
      return;
    }
    setBusyCardId(target.id);
    try {
      const nextMeta = adjustCropBounds(target.pdfMeta, deltaTop, deltaBottom);
      const newUrl = await reCropQuestionFromPdfBytes(pdfBytes, nextMeta);
      const nextList = [...paper.questions];
      nextList[globalIdx] = { ...target, pdfMeta: nextMeta, imageDataUrl: newUrl };
      commitPaper({ ...paper, questions: nextList });
    } catch {
      showToast('Could not re-crop page region.');
    } finally {
      setBusyCardId(null);
    }
  };

  const handleAddSection = () => {
    const name = newSectionName.trim();
    if (!name) return;
    const id = `sec-${Date.now()}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const nextSec: ExamSection = {
      id,
      name,
      defaultMarks: paper.sections[0]?.defaultMarks ?? 4,
      defaultNegative: paper.sections[0]?.defaultNegative ?? 1,
    };
    commitPaper({ ...paper, sections: [...paper.sections, nextSec] });
    setNewSectionName('');
    showToast(`Added section "${name}".`);
  };

  const updateQuestionField = (globalIdx: number, patch: Partial<Question>) => {
    const nextList = [...paper.questions];
    nextList[globalIdx] = { ...nextList[globalIdx], ...patch };
    commitPaper({ ...paper, questions: nextList });
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24 text-slate-900">
      {/* Top Sticky Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 sm:text-lg">
                Quick Crop Review — {paper.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span>{paper.questions.length} cards</span>
                {layoutHint && (
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 font-semibold text-blue-800">
                    {layoutHint}
                  </span>
                )}
                {detectedKeyCount > 0 && (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                    Auto-detected {detectedKeyCount} answers
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {deletedStack.length > 0 && (
              <button
                type="button"
                onClick={handleUndoDelete}
                className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo Delete ({deletedStack.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowKeyModal(true)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 sm:text-sm"
            >
              <KeyRound className="h-4 w-4 text-blue-700" />
              Answer Key ({keyedCount}/{paper.questions.length})
            </button>
            <button
              type="button"
              disabled={paper.questions.length === 0}
              onClick={() => onStartExam(paper)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-40 sm:text-sm"
            >
              <Play className="h-4 w-4 fill-current" />
              Start Mock Test
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 pt-5">
        {scannedPagesCount > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 sm:text-sm">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <strong>Scanned / Image-Only Fallback Active:</strong> {scannedPagesCount} page
              {scannedPagesCount === 1 ? '' : 's'} had minimal selectable text. Horizontal
              whitespace bands were auto-sliced — use <strong>Split</strong>,{' '}
              <strong>Merge</strong>, or <strong>Top/Bottom Bound Nudges</strong> below to tidy any
              card.
            </div>
          </div>
        )}

        {/* Section Manager Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-xs font-bold text-slate-600">
              <Layers className="h-3.5 w-3.5" />
              Sections:
            </span>
            <button
              type="button"
              onClick={() => setSectionFilter('all')}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                sectionFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All ({paper.questions.length})
            </button>
            {paper.sections.map((sec) => {
              const count = paper.questions.filter((q) => q.sectionId === sec.id).length;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSectionFilter(sec.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    sectionFilter === sec.id
                      ? 'bg-blue-700 text-white'
                      : 'bg-blue-50 text-blue-800 hover:bg-blue-100'
                  }`}
                >
                  {sec.name} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newSectionName}
              onChange={(e) => setNewSectionName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddSection();
              }}
              placeholder="New section (e.g. Physics)"
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={handleAddSection}
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>

        {/* Question Scrubber Cards */}
        <div className="space-y-4">
          {filteredQuestions.map(({ q, idx }) => {
            const isBusy = busyCardId === q.id;
            const isSplitting = splitTarget?.qId === q.id;

            return (
              <div
                key={q.id}
                className={`overflow-hidden rounded-xl border bg-white shadow-sm transition ${
                  isBusy ? 'border-blue-400 opacity-70' : 'border-slate-200'
                }`}
              >
                {/* Card Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-extrabold text-white">
                      Q{q.number}
                    </span>
                    {q.pdfMeta && (
                      <span className="text-[11px] font-medium text-slate-500">
                        Page {q.pdfMeta.pageNumber} • Col {q.pdfMeta.column + 1}
                      </span>
                    )}
                    <select
                      value={q.sectionId}
                      onChange={(e) => updateQuestionField(idx, { sectionId: e.target.value })}
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-800"
                      aria-label={`Section for Q${q.number}`}
                    >
                      {paper.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={q.type}
                      onChange={(e) =>
                        updateQuestionField(idx, {
                          type: e.target.value as QuestionType,
                          negativeMarks: e.target.value === 'MCQ' ? q.negativeMarks : 0,
                        })
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-800"
                      aria-label={`Type for Q${q.number}`}
                    >
                      <option value="MCQ">MCQ</option>
                      <option value="MSQ">MSQ</option>
                      <option value="NAT">NAT</option>
                    </select>
                    <span className="text-[11px] font-semibold text-emerald-700">
                      +{formatMarks(q.marks)} / -{formatMarks(q.type === 'MCQ' ? q.negativeMarks : 0)}
                    </span>
                    {q.correctAnswer !== undefined && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">
                        Key: {formatCorrectAnswer(q.correctAnswer)}
                      </span>
                    )}
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {q.pdfMeta && pdfBytes && (
                      <div className="flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1 py-0.5 text-[10px] font-semibold text-slate-700">
                        <span className="px-1 text-slate-500">Top</span>
                        <button
                          type="button"
                          title="Expand top boundary"
                          onClick={() => void handleAdjustBounds(idx, -0.025, 0)}
                          className="rounded p-0.5 hover:bg-slate-200"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title="Trim top boundary"
                          onClick={() => void handleAdjustBounds(idx, 0.025, 0)}
                          className="rounded p-0.5 hover:bg-slate-200"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <span className="mx-0.5 text-slate-300">|</span>
                        <span className="px-1 text-slate-500">Bot</span>
                        <button
                          type="button"
                          title="Trim bottom boundary"
                          onClick={() => void handleAdjustBounds(idx, 0, -0.025)}
                          className="rounded p-0.5 hover:bg-slate-200"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title="Expand bottom boundary"
                          onClick={() => void handleAdjustBounds(idx, 0, 0.025)}
                          className="rounded p-0.5 hover:bg-slate-200"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    )}

                    {q.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setSplitTarget(isSplitting ? null : { qId: q.id, ratio: 0.5 })
                        }
                        className="flex items-center gap-1 rounded border border-indigo-300 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
                      >
                        <Scissors className="h-3 w-3" />
                        Split
                      </button>
                    )}

                    {idx < paper.questions.length - 1 && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleMergeWithNext(idx)}
                        className="flex items-center gap-1 rounded border border-blue-300 bg-blue-50 px-2 py-1 text-[11px] font-bold text-blue-800 hover:bg-blue-100"
                      >
                        <Merge className="h-3 w-3" />
                        Merge Next
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDelete(idx)}
                      className="flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Split slider bar */}
                {isSplitting && splitTarget && (
                  <div className="flex flex-wrap items-center gap-3 border-b border-indigo-200 bg-indigo-50 px-4 py-2 text-xs">
                    <span className="font-bold text-indigo-900">
                      Split Position: {Math.round(splitTarget.ratio * 100)}%
                    </span>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      value={Math.round(splitTarget.ratio * 100)}
                      onChange={(e) =>
                        setSplitTarget({ qId: q.id, ratio: Number(e.target.value) / 100 })
                      }
                      className="w-48 accent-indigo-700"
                    />
                    <button
                      type="button"
                      onClick={() => void handleConfirmSplit(idx, splitTarget.ratio)}
                      className="rounded bg-indigo-700 px-3 py-1 font-bold text-white hover:bg-indigo-800"
                    >
                      Apply Split
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitTarget(null)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* Card Body Preview */}
                <div className="p-3">
                  {q.imageDataUrl ? (
                    <div className="relative overflow-hidden rounded border border-slate-200 bg-white">
                      <img
                        src={q.imageDataUrl}
                        alt={`Cropped Question ${q.number}`}
                        className="mx-auto block max-h-[380px] w-auto max-w-full object-contain"
                      />
                      {isSplitting && splitTarget && (
                        <div
                          style={{ top: `${splitTarget.ratio * 100}%` }}
                          className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-rose-600"
                        />
                      )}
                    </div>
                  ) : (
                    <p className="whitespace-pre-line text-sm text-slate-800">{q.text}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {showKeyModal && (
        <AnswerKeyModal
          paper={paper}
          onClose={() => setShowKeyModal(false)}
          onApply={(updatedQuestions) => {
            commitPaper({ ...paper, questions: updatedQuestions });
            showToast('Answer key updated!');
          }}
        />
      )}
    </div>
  );
}
