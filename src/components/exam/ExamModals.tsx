import { X } from 'lucide-react';
import type { ExamPaper, QuestionResponse } from '../../types/exam';
import { formatMarks, getPaletteCounts } from '../../lib/scoring';
import { PaletteLegend } from './ExamPaletteIcons';

interface QuestionPaperModalProps {
  paper: ExamPaper;
  onClose: () => void;
  onJumpToIndex: (index: number) => void;
}

export function QuestionPaperModal({ paper, onClose, onJumpToIndex }: QuestionPaperModalProps) {
  const secMap = new Map(paper.sections.map((s) => [s.id, s.name]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-800 px-5 py-3 text-white">
          <div>
            <h2 className="text-base font-bold">Question Paper Overview</h2>
            <p className="text-xs text-slate-300">
              {paper.title} • {paper.questions.length} Questions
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

        <div className="exam-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {paper.questions.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-white">Q.{q.number}</span>
                  <span>{secMap.get(q.sectionId) ?? q.sectionId}</span>
                  <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-800">{q.type}</span>
                  <span className="text-emerald-700">+{formatMarks(q.marks)}</span>
                  <span className="text-rose-700">
                    -{formatMarks(q.type === 'MCQ' ? q.negativeMarks : 0)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onJumpToIndex(idx);
                    onClose();
                  }}
                  className="rounded border border-blue-600 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                >
                  Jump to Q.{q.number}
                </button>
              </div>
              {q.text && <p className="whitespace-pre-line text-sm text-slate-900">{q.text}</p>}
              {q.imageDataUrl && (
                <img
                  src={q.imageDataUrl}
                  alt={`Q${q.number}`}
                  className="mt-2 max-h-48 w-auto rounded border border-slate-200 bg-white"
                />
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-slate-800 px-4 py-1.5 text-sm font-semibold text-white hover:bg-slate-700"
          >
            Back to Exam
          </button>
        </div>
      </div>
    </div>
  );
}

interface InstructionsModalProps {
  paper: ExamPaper;
  onClose: () => void;
}

export function InstructionsModal({ paper, onClose }: InstructionsModalProps) {
  const sampleCounts = {
    notVisited: 0,
    notAnswered: 0,
    answered: 0,
    markedReview: 0,
    answeredMarked: 0,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-800 px-5 py-3 text-white">
          <h2 className="text-base font-bold">Exam Instructions</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 hover:bg-white/15"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="exam-scroll space-y-4 overflow-y-auto p-5 text-sm text-slate-700">
          <div>
            <h3 className="mb-1.5 font-bold text-slate-900">General Rules</h3>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Total duration is <strong>{paper.durationMinutes} minutes</strong> across{' '}
                <strong>{paper.questions.length} questions</strong>.
              </li>
              <li>
                The countdown timer runs locally and auto-saves your responses to IndexedDB every
                second. Refreshing resumes safely.
              </li>
              <li>
                Both <strong>Answered</strong> and <strong>Answered &amp; Marked for Review</strong>{' '}
                responses are evaluated upon submission.
              </li>
              {(paper.instructions ?? []).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-2 font-bold text-slate-900">Question Palette Legend</h3>
            <div className="rounded border border-slate-200 bg-slate-50 p-3">
              <PaletteLegend counts={sampleCounts} />
            </div>
          </div>
        </div>
        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-blue-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-600"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

interface SubmitConfirmModalProps {
  paper: ExamPaper;
  responses: Record<string, QuestionResponse>;
  onCancel: () => void;
  onConfirm: () => void;
}

export function SubmitConfirmModal({
  paper,
  responses,
  onCancel,
  onConfirm,
}: SubmitConfirmModalProps) {
  const sectionRows = paper.sections.map((sec) => {
    const qs = paper.questions.filter((q) => q.sectionId === sec.id);
    const counts = getPaletteCounts(qs, responses);
    return { section: sec.name, total: qs.length, counts };
  });

  const totals = getPaletteCounts(paper.questions, responses);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-3xl overflow-hidden rounded-lg bg-white shadow-2xl">
        <div className="bg-slate-800 px-5 py-3 text-white">
          <h2 className="text-base font-bold">Exam Summary — Confirm Submission</h2>
        </div>

        <div className="space-y-4 p-5">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 text-slate-700">
                  <th className="px-3 py-2 font-semibold">Section</th>
                  <th className="px-2 py-2 text-center font-semibold">Total</th>
                  <th className="px-2 py-2 text-center font-semibold text-emerald-700">Answered</th>
                  <th className="px-2 py-2 text-center font-semibold text-rose-700">Not Ans.</th>
                  <th className="px-2 py-2 text-center font-semibold text-purple-700">Marked</th>
                  <th className="px-2 py-2 text-center font-semibold text-indigo-700">Ans+Mark</th>
                  <th className="px-2 py-2 text-center font-semibold text-slate-600">Not Vis.</th>
                </tr>
              </thead>
              <tbody>
                {sectionRows.map((row) => (
                  <tr key={row.section} className="border-b border-slate-200">
                    <td className="px-3 py-2 font-medium text-slate-900">{row.section}</td>
                    <td className="px-2 py-2 text-center font-semibold">{row.total}</td>
                    <td className="px-2 py-2 text-center text-emerald-700">{row.counts.answered}</td>
                    <td className="px-2 py-2 text-center text-rose-700">{row.counts.notAnswered}</td>
                    <td className="px-2 py-2 text-center text-purple-700">{row.counts.markedReview}</td>
                    <td className="px-2 py-2 text-center text-indigo-700">{row.counts.answeredMarked}</td>
                    <td className="px-2 py-2 text-center text-slate-600">{row.counts.notVisited}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td className="px-3 py-2">Overall</td>
                  <td className="px-2 py-2 text-center">{paper.questions.length}</td>
                  <td className="px-2 py-2 text-center text-emerald-700">{totals.answered}</td>
                  <td className="px-2 py-2 text-center text-rose-700">{totals.notAnswered}</td>
                  <td className="px-2 py-2 text-center text-purple-700">{totals.markedReview}</td>
                  <td className="px-2 py-2 text-center text-indigo-700">{totals.answeredMarked}</td>
                  <td className="px-2 py-2 text-center text-slate-600">{totals.notVisited}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="text-center text-sm text-slate-600">
            Are you sure you want to submit for final marking? You will be able to review analytics,
            import or edit an answer key, and export your Mistake Book right after.
          </p>

          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="rounded border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              No, Resume Test
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="rounded bg-emerald-600 px-6 py-2 text-sm font-bold text-white shadow hover:bg-emerald-700"
            >
              Yes, Submit Exam
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
