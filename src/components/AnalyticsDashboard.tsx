import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileDown,
  KeyRound,
  Printer,
  RotateCcw,
  Target,
  Zap,
} from 'lucide-react';
import type { ExamPaper, ExamSession, Question } from '../types/exam';
import {
  computeAttemptAnalytics,
  formatMarks,
  formatTimeShort,
} from '../lib/scoring';
import {
  buildMistakeBookPdf,
  filterMistakeQuestions,
  generateAnkiTsv,
  generateMistakeBookHtml,
  generateMistakeCsv,
  triggerFileDownload,
  type MistakeFilterMode,
} from '../lib/mistakeBook';
import { AnswerKeyModal } from './AnswerKeyModal';

interface AnalyticsDashboardProps {
  paper: ExamPaper;
  session: ExamSession;
  onUpdatePaper: (updated: ExamPaper) => void;
  onRetake: (paper: ExamPaper) => void;
  onBackHome: () => void;
}

type ReviewFilter =
  | 'all'
  | 'correct'
  | 'wrong'
  | 'skipped'
  | 'marked'
  | 'slow_wrong'
  | 'fast_wrong';

export function AnalyticsDashboard({
  paper,
  session,
  onUpdatePaper,
  onRetake,
  onBackHome,
}: AnalyticsDashboardProps) {
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [mistakeMode, setMistakeMode] = useState<MistakeFilterMode>('wrong_and_skipped');
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [highlightedQId, setHighlightedQId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const analytics = useMemo(() => computeAttemptAnalytics(paper, session), [paper, session]);
  const sectionNameMap = useMemo(
    () => new Map(paper.sections.map((s) => [s.id, s.name])),
    [paper.sections],
  );
  const evalMap = useMemo(
    () => new Map(analytics.evaluations.map((e) => [e.questionId, e])),
    [analytics.evaluations],
  );

  const maxQuestionTime = useMemo(
    () => Math.max(10, ...analytics.evaluations.map((e) => e.timeSpentSeconds)),
    [analytics.evaluations],
  );

  const filteredReviewItems = useMemo(() => {
    return paper.questions
      .filter((q) => sectionFilter === 'all' || q.sectionId === sectionFilter)
      .map((q) => ({ q, ev: evalMap.get(q.id)! }))
      .filter(({ ev }) => {
        if (!ev) return false;
        switch (reviewFilter) {
          case 'correct':
            return ev.outcome === 'correct';
          case 'wrong':
            return ev.outcome === 'wrong';
          case 'skipped':
            return ev.outcome === 'skipped';
          case 'marked':
            return ev.status === 'marked_review' || ev.status === 'answered_marked';
          case 'slow_wrong':
            return ev.timeCategory === 'slow_wrong';
          case 'fast_wrong':
            return ev.timeCategory === 'fast_wrong';
          default:
            return true;
        }
      });
  }, [paper.questions, sectionFilter, reviewFilter, evalMap]);

  const mistakeItems = useMemo(
    () => filterMistakeQuestions(paper, analytics, mistakeMode, 'all'),
    [paper, analytics, mistakeMode],
  );

  const slugTitle = paper.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48);

  const handlePrintMistakeBook = () => {
    const html = generateMistakeBookHtml(paper, session, analytics, mistakeItems);
    const win = window.open('', '_blank', 'width=960,height=780');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      return;
    }
    // Fallback download if popup blocked
    triggerFileDownload(html, `${slugTitle}-mistake-book.html`, 'text/html;charset=utf-8');
  };

  const handleDownloadPdfMistakeBook = async () => {
    setExportingPdf(true);
    try {
      const pdfBytes = await buildMistakeBookPdf(paper, analytics, mistakeItems);
      triggerFileDownload(pdfBytes, `${slugTitle}-mistake-book.pdf`, 'application/pdf');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadAnki = () => {
    const tsv = generateAnkiTsv(paper, mistakeItems);
    triggerFileDownload(tsv, `${slugTitle}-anki.tsv`, 'text/tab-separated-values;charset=utf-8');
  };

  const handleDownloadCsv = () => {
    const csv = generateMistakeCsv(paper, mistakeItems);
    triggerFileDownload(csv, `${slugTitle}-mistakes.csv`, 'text/csv;charset=utf-8');
  };

  const handleApplyKey = (updatedQuestions: Question[]) => {
    onUpdatePaper({ ...paper, questions: updatedQuestions });
  };

  const jumpToQuestionCard = (qId: string) => {
    setReviewFilter('all');
    setSectionFilter('all');
    setHighlightedQId(qId);
    setTimeout(() => {
      const el = document.getElementById(`review-q-${qId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    setTimeout(() => setHighlightedQId((cur) => (cur === qId ? null : cur)), 2400);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-16 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white px-4 py-4 shadow-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackHome}
              className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </button>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                Exam Analytics — {paper.title}
              </h1>
              <p className="text-xs text-slate-500">
                Candidate: {session.candidateName} • Submitted{' '}
                {new Date(session.submittedAt ?? Date.now()).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowKeyModal(true)}
              className="flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {analytics.hasAnswerKey ? 'Edit Answer Key' : 'Enter Answer Key'}
            </button>
            <button
              type="button"
              onClick={() => onRetake(paper)}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retake Test
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-6">
        {/* Missing Answer Key Callout */}
        {!analytics.hasAnswerKey && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <strong>No Answer Key Loaded Yet.</strong> Your responses and per-question timing
                are safely saved locally. Paste or tap in the official answer key now to compute
                your exact score, accuracy, and Mistake Book!
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowKeyModal(true)}
              className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
            >
              Enter Answer Key
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500">Total Score</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold text-indigo-900">
                {formatMarks(analytics.totalScore)}
              </span>
              <span className="text-xs font-semibold text-slate-400">
                / {formatMarks(analytics.maxScore)}
              </span>
            </div>
            <div className="mt-1 text-xs font-semibold text-indigo-700">
              {analytics.percentage}% overall
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-1 text-xs font-semibold text-slate-500">
              <Target className="h-3.5 w-3.5 text-emerald-600" />
              Accuracy
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700">
              {analytics.accuracyPercent}%
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {analytics.correct} right • {analytics.wrong} wrong
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold text-slate-500">Attempted</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">
              {analytics.attempted} / {analytics.totalQuestions}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {analytics.skipped} skipped • {analytics.markedCount} marked
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-1 text-xs font-semibold text-slate-500">
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              Time Spent
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">
              {formatTimeShort(analytics.totalTimeSeconds)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Avg {formatTimeShort(analytics.avgTimePerAttemptedSeconds)} / attempted
            </div>
          </div>

          <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-1">
            <div className="flex items-center gap-1 text-xs font-semibold text-slate-500">
              <Zap className="h-3.5 w-3.5 text-amber-600" />
              Error Traps
            </div>
            <div className="mt-1 flex items-center gap-3">
              <div>
                <div className="text-xl font-extrabold text-amber-700">
                  {analytics.slowWrongCount}
                </div>
                <div className="text-[10px] font-semibold text-amber-800">Slow &amp; Wrong</div>
              </div>
              <div className="h-7 w-px bg-slate-200" />
              <div>
                <div className="text-xl font-extrabold text-rose-700">
                  {analytics.fastWrongCount}
                </div>
                <div className="text-[10px] font-semibold text-rose-800">Fast &amp; Wrong</div>
              </div>
            </div>
          </div>
        </section>

        {/* Mistake Book Export Card */}
        <section className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-blue-50 p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-indigo-950">
                <BookOpen className="h-5 w-5 text-indigo-700" />
                1-Click Mistake Book &amp; Anki Export
              </h2>
              <p className="text-xs text-slate-600">
                Export only the questions you need to revise — including embedded PDF question
                images in Print/PDF mode.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={mistakeMode}
                onChange={(e) => setMistakeMode(e.target.value as MistakeFilterMode)}
                className="rounded-lg border border-indigo-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800"
                aria-label="Mistake Book Filter"
              >
                <option value="wrong_and_skipped">Wrong &amp; Unattempted</option>
                <option value="wrong_only">Wrong Only</option>
                <option value="skipped_only">Unattempted Only</option>
                <option value="slow_wrong">Slow &amp; Wrong (Traps)</option>
                <option value="fast_wrong">Fast &amp; Wrong (Silly)</option>
                <option value="marked">Marked for Review</option>
              </select>

              <button
                type="button"
                disabled={mistakeItems.length === 0}
                onClick={handlePrintMistakeBook}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white shadow hover:bg-indigo-800 disabled:opacity-40"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF ({mistakeItems.length})
              </button>

              <button
                type="button"
                disabled={mistakeItems.length === 0 || exportingPdf}
                onClick={() => void handleDownloadPdfMistakeBook()}
                className="flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-50 disabled:opacity-40"
              >
                <FileDown className="h-3.5 w-3.5" />
                {exportingPdf ? 'Building PDF...' : 'Download .PDF'}
              </button>

              <button
                type="button"
                disabled={mistakeItems.length === 0}
                onClick={handleDownloadAnki}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Anki TSV
              </button>

              <button
                type="button"
                disabled={mistakeItems.length === 0}
                onClick={handleDownloadCsv}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
            </div>
          </div>
        </section>

        {/* Section Breakdown */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-extrabold text-slate-900">Section-wise Breakdown</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold">Section</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Score</th>
                  <th className="px-3 py-2.5 text-center font-semibold">Accuracy</th>
                  <th className="px-3 py-2.5 text-center font-semibold text-emerald-700">Right</th>
                  <th className="px-3 py-2.5 text-center font-semibold text-rose-700">Wrong</th>
                  <th className="px-3 py-2.5 text-center font-semibold text-slate-500">Skipped</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Time</th>
                </tr>
              </thead>
              <tbody>
                {analytics.sections.map((sec) => (
                  <tr key={sec.sectionId} className="border-b border-slate-100 last:border-b-0">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{sec.sectionName}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-indigo-900">
                      {formatMarks(sec.score)} / {formatMarks(sec.maxScore)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-center gap-2">
                        <div className="h-2 w-16 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(100, sec.accuracyPercent)}%` }}
                          />
                        </div>
                        <span className="min-w-[38px] text-xs font-bold text-slate-700">
                          {sec.accuracyPercent}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center font-semibold text-emerald-700">
                      {sec.correct}
                    </td>
                    <td className="px-3 py-2.5 text-center font-semibold text-rose-700">
                      {sec.wrong}
                    </td>
                    <td className="px-3 py-2.5 text-center text-slate-500">{sec.skipped}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-600">
                      {formatTimeShort(sec.totalTimeSeconds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Per-Question Time Spent Chart */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Per-Question Time Spent Analysis
              </h2>
              <p className="text-xs text-slate-500">
                Click any bar to jump to that question below. Amber = Slow &amp; Wrong (trap),
                Pink = Fast &amp; Wrong (silly mistake).
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Correct
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Slow &amp; Wrong
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Fast &amp; Wrong
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-sm bg-red-400" /> Wrong
              </span>
              <span className="flex items-center gap-1">
                <i className="h-2.5 w-2.5 rounded-sm bg-slate-300" /> Skipped
              </span>
            </div>
          </div>

          <div className="exam-scroll flex h-44 items-end gap-1.5 overflow-x-auto rounded-lg border border-slate-100 bg-slate-50 px-3 pt-6 pb-2">
            {analytics.evaluations.map((ev) => {
              const pct = Math.max(4, Math.round((ev.timeSpentSeconds / maxQuestionTime) * 100));
              const barColor =
                ev.timeCategory === 'slow_wrong'
                  ? 'bg-amber-500 hover:bg-amber-600'
                  : ev.timeCategory === 'fast_wrong'
                    ? 'bg-rose-500 hover:bg-rose-600'
                    : ev.outcome === 'correct'
                      ? 'bg-emerald-500 hover:bg-emerald-600'
                      : ev.outcome === 'wrong'
                        ? 'bg-red-400 hover:bg-red-500'
                        : 'bg-slate-300 hover:bg-slate-400';

              return (
                <button
                  key={ev.questionId}
                  type="button"
                  onClick={() => jumpToQuestionCard(ev.questionId)}
                  title={`Q${ev.questionNumber}: ${formatTimeShort(ev.timeSpentSeconds)} • ${ev.outcome}`}
                  className="group flex h-full min-w-[26px] flex-1 flex-col items-center justify-end gap-1"
                >
                  <span className="text-[9px] font-semibold text-slate-500 opacity-0 group-hover:opacity-100">
                    {ev.timeSpentSeconds}s
                  </span>
                  <div
                    className={`w-full max-w-[34px] rounded-t transition ${barColor}`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className="text-[10px] font-bold text-slate-600">Q{ev.questionNumber}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Filterable Review Mode */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-slate-900">
              Detailed Review ({filteredReviewItems.length})
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'correct', label: `Correct (${analytics.correct})` },
                  { id: 'wrong', label: `Wrong (${analytics.wrong})` },
                  { id: 'skipped', label: `Skipped (${analytics.skipped})` },
                  { id: 'marked', label: `Marked (${analytics.markedCount})` },
                  { id: 'slow_wrong', label: `Slow & Wrong (${analytics.slowWrongCount})` },
                  { id: 'fast_wrong', label: `Fast & Wrong (${analytics.fastWrongCount})` },
                ] as Array<{ id: ReviewFilter; label: string }>
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setReviewFilter(chip.id)}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                    reviewFilter === chip.id
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {chip.label}
                </button>
              ))}

              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-700"
                aria-label="Filter Review by Section"
              >
                <option value="all">All Sections</option>
                {paper.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredReviewItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No questions match the selected filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReviewItems.map(({ q, ev }) => {
                const isHighlighted = highlightedQId === q.id;
                const badgeStyle =
                  ev.outcome === 'correct'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : ev.outcome === 'wrong'
                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                      : ev.outcome === 'ungraded'
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-slate-100 text-slate-700 border-slate-300';

                return (
                  <article
                    id={`review-q-${q.id}`}
                    key={q.id}
                    className={`rounded-xl border bg-white p-4 shadow-sm transition ${
                      isHighlighted ? 'border-blue-600 ring-2 ring-blue-300' : 'border-slate-200'
                    }`}
                  >
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded bg-slate-900 px-2 py-0.5 font-extrabold text-white">
                          Q{q.number}
                        </span>
                        <span className="font-semibold text-slate-600">
                          {sectionNameMap.get(q.sectionId) ?? q.sectionId}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-bold text-slate-600">
                          {q.type}
                        </span>
                        {q.topic && <span className="text-slate-400">• {q.topic}</span>}
                        <span className="flex items-center gap-1 font-mono text-slate-500">
                          <Clock className="h-3 w-3" />
                          {formatTimeShort(ev.timeSpentSeconds)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ev.timeCategory === 'slow_wrong' && (
                          <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                            Slow &amp; Wrong (Trap)
                          </span>
                        )}
                        {ev.timeCategory === 'fast_wrong' && (
                          <span className="rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-900">
                            Fast &amp; Wrong (Silly)
                          </span>
                        )}
                        <span
                          className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${badgeStyle}`}
                        >
                          {ev.outcome === 'correct' && <CheckCircle2 className="h-3 w-3" />}
                          {ev.outcome} ({formatMarks(ev.awardedMarks)} / {formatMarks(ev.maxMarks)})
                        </span>
                      </div>
                    </div>

                    {q.text && (
                      <p className="mb-3 whitespace-pre-line text-sm leading-relaxed text-slate-900">
                        {q.text}
                      </p>
                    )}

                    {q.imageDataUrl && (
                      <img
                        src={q.imageDataUrl}
                        alt={`Question ${q.number}`}
                        className="mb-3 max-h-[380px] w-auto max-w-full rounded border border-slate-200 bg-white"
                      />
                    )}

                    {q.options && q.text && (
                      <div className="mb-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {q.options.map((opt) => {
                          const isCorrectOpt = Array.isArray(q.correctAnswer)
                            ? q.correctAnswer.includes(opt.id)
                            : q.correctAnswer === opt.id;
                          return (
                            <div
                              key={opt.id}
                              className={`rounded-md border px-3 py-1.5 text-xs ${
                                isCorrectOpt
                                  ? 'border-emerald-400 bg-emerald-50 font-semibold text-emerald-950'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="font-bold">({opt.id})</span> {opt.text}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-4 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <span>
                        Your Answer:{' '}
                        <strong
                          className={
                            ev.outcome === 'correct'
                              ? 'text-emerald-700'
                              : ev.outcome === 'wrong'
                                ? 'text-rose-700'
                                : 'text-slate-700'
                          }
                        >
                          {ev.userAnswerDisplay}
                        </strong>
                      </span>
                      <span>
                        Correct Answer:{' '}
                        <strong className="text-emerald-700">{ev.correctAnswerDisplay}</strong>
                      </span>
                    </div>

                    {q.explanation && (
                      <div className="mt-2.5 rounded-r-lg border-l-4 border-blue-600 bg-blue-50/70 px-3 py-2 text-xs leading-relaxed text-slate-800">
                        <strong className="text-blue-900">Solution:</strong> {q.explanation}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {showKeyModal && (
        <AnswerKeyModal
          paper={paper}
          onClose={() => setShowKeyModal(false)}
          onApply={handleApplyKey}
        />
      )}
    </div>
  );
}
