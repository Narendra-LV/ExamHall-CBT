import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  HelpCircle,
  Home,
  Maximize,
  Minimize,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Send,
  User,
} from 'lucide-react';
import type { ExamPaper, ExamSession, QuestionResponse } from '../types/exam';
import {
  clearQuestionResponse,
  ensureResponse,
  formatDuration,
  formatMarks,
  getNegativePenalty,
  getPaletteCounts,
  markForReviewResponse,
  saveAndNextResponse,
  visitQuestionResponse,
} from '../lib/scoring';
import { createInitialCalculatorState, type CalculatorState } from '../lib/calculator';
import { getPaletteClass, PaletteLegend } from './exam/ExamPaletteIcons';
import { QuestionCardContent } from './exam/QuestionCardContent';
import {
  InstructionsModal,
  QuestionPaperModal,
  SubmitConfirmModal,
} from './exam/ExamModals';
import { GateCalculator } from './exam/GateCalculator';

interface ExamSimulatorProps {
  paper: ExamPaper;
  initialSession: ExamSession;
  onSessionUpdate: (session: ExamSession) => void;
  onSubmit: (finalSession: ExamSession) => void;
  onExitHome: (currentSession: ExamSession) => void;
}

export function ExamSimulator({
  paper,
  initialSession,
  onSessionUpdate,
  onSubmit,
  onExitHome,
}: ExamSimulatorProps) {
  const [session, setSession] = useState<ExamSession>(initialSession);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [showPaperModal, setShowPaperModal] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [calcState, setCalcState] = useState<CalculatorState>(createInitialCalculatorState);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const sessionRef = useRef<ExamSession>(session);
  sessionRef.current = session;
  const submittedRef = useRef(false);

  const skin = session.skin;
  const currentQuestion = paper.questions[session.currentQuestionIndex] ?? paper.questions[0];
  const currentResponse: QuestionResponse = ensureResponse(
    session.responses[currentQuestion.id],
    currentQuestion.id,
  );
  const currentSection = paper.sections.find((s) => s.id === currentQuestion.sectionId);

  const sectionQuestions = useMemo(
    () =>
      paper.questions
        .map((q, globalIndex) => ({ q, globalIndex }))
        .filter(({ q }) => q.sectionId === currentQuestion.sectionId),
    [paper.questions, currentQuestion.sectionId],
  );

  const overallCounts = useMemo(
    () => getPaletteCounts(paper.questions, session.responses),
    [paper.questions, session.responses],
  );

  const sectionCounts = useMemo(
    () => getPaletteCounts(sectionQuestions.map((s) => s.q), session.responses),
    [sectionQuestions, session.responses],
  );

  const persistSession = useCallback(
    (next: ExamSession) => {
      sessionRef.current = next;
      setSession(next);
      onSessionUpdate(next);
    },
    [onSessionUpdate],
  );

  const finalizeSubmit = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const now = Date.now();
    const finalSession: ExamSession = {
      ...sessionRef.current,
      isSubmitted: true,
      submittedAt: now,
      lastUpdatedAt: now,
    };
    sessionRef.current = finalSession;
    setSession(finalSession);
    onSubmit(finalSession);
  }, [onSubmit]);

  // Countdown timer + per-question active time tracking + instant IndexedDB auto-save every tick
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (submittedRef.current) return;
      const cur = sessionRef.current;
      if (cur.isSubmitted) return;

      const activeQ = paper.questions[cur.currentQuestionIndex];
      if (!activeQ) return;

      const prevResp = ensureResponse(cur.responses[activeQ.id], activeQ.id);
      const nextRemaining = Math.max(0, cur.remainingSeconds - 1);
      const nextSession: ExamSession = {
        ...cur,
        remainingSeconds: nextRemaining,
        lastUpdatedAt: Date.now(),
        responses: {
          ...cur.responses,
          [activeQ.id]: {
            ...prevResp,
            timeSpentSeconds: prevResp.timeSpentSeconds + 1,
          },
        },
      };

      sessionRef.current = nextSession;
      setSession(nextSession);
      onSessionUpdate(nextSession);

      if (nextRemaining === 0) {
        finalizeSubmit();
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [paper.questions, onSessionUpdate, finalizeSubmit]);

  // Track fullscreen changes
  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if blocked by browser policy
    }
  };

  const navigateToIndex = (targetIdx: number, updatedResponses?: Record<string, QuestionResponse>) => {
    const clamped = Math.max(0, Math.min(paper.questions.length - 1, targetIdx));
    const cur = sessionRef.current;
    const baseResponses = updatedResponses ?? cur.responses;
    const targetQ = paper.questions[clamped];
    const visited = visitQuestionResponse(baseResponses[targetQ.id], targetQ.id);

    persistSession({
      ...cur,
      currentQuestionIndex: clamped,
      lastUpdatedAt: Date.now(),
      responses: {
        ...baseResponses,
        [targetQ.id]: visited,
      },
    });
    setMobilePaletteOpen(false);
  };

  const handleSelectSection = (sectionId: string) => {
    const idx = paper.questions.findIndex((q) => q.sectionId === sectionId);
    if (idx >= 0) navigateToIndex(idx);
  };

  const handleSelectMcq = (optionId: string) => {
    const cur = sessionRef.current;
    const resp = ensureResponse(cur.responses[currentQuestion.id], currentQuestion.id);
    persistSession({
      ...cur,
      lastUpdatedAt: Date.now(),
      responses: {
        ...cur.responses,
        [currentQuestion.id]: {
          ...resp,
          selectedOption: optionId,
        },
      },
    });
  };

  const handleToggleMsq = (optionId: string) => {
    const cur = sessionRef.current;
    const resp = ensureResponse(cur.responses[currentQuestion.id], currentQuestion.id);
    const existing = resp.selectedOptions ?? [];
    const next = existing.includes(optionId)
      ? existing.filter((o) => o !== optionId)
      : [...existing, optionId].sort();
    persistSession({
      ...cur,
      lastUpdatedAt: Date.now(),
      responses: {
        ...cur.responses,
        [currentQuestion.id]: {
          ...resp,
          selectedOptions: next,
        },
      },
    });
  };

  const handleChangeNat = (val: string) => {
    const cur = sessionRef.current;
    const resp = ensureResponse(cur.responses[currentQuestion.id], currentQuestion.id);
    persistSession({
      ...cur,
      lastUpdatedAt: Date.now(),
      responses: {
        ...cur.responses,
        [currentQuestion.id]: {
          ...resp,
          numericalAnswer: val,
        },
      },
    });
  };

  const handleSaveAndNext = () => {
    const cur = sessionRef.current;
    const resp = ensureResponse(cur.responses[currentQuestion.id], currentQuestion.id);
    const saved = saveAndNextResponse(currentQuestion, resp);
    const nextResponses = { ...cur.responses, [currentQuestion.id]: saved };
    const nextIdx =
      cur.currentQuestionIndex < paper.questions.length - 1
        ? cur.currentQuestionIndex + 1
        : cur.currentQuestionIndex;
    navigateToIndex(nextIdx, nextResponses);
  };

  const handleMarkAndNext = () => {
    const cur = sessionRef.current;
    const resp = ensureResponse(cur.responses[currentQuestion.id], currentQuestion.id);
    const marked = markForReviewResponse(currentQuestion, resp);
    const nextResponses = { ...cur.responses, [currentQuestion.id]: marked };
    const nextIdx =
      cur.currentQuestionIndex < paper.questions.length - 1
        ? cur.currentQuestionIndex + 1
        : cur.currentQuestionIndex;
    navigateToIndex(nextIdx, nextResponses);
  };

  const handleClearResponse = () => {
    const cur = sessionRef.current;
    const resp = ensureResponse(cur.responses[currentQuestion.id], currentQuestion.id);
    const cleared = clearQuestionResponse(resp);
    persistSession({
      ...cur,
      lastUpdatedAt: Date.now(),
      responses: {
        ...cur.responses,
        [currentQuestion.id]: cleared,
      },
    });
  };

  const handleSaveMarkStay = () => {
    const cur = sessionRef.current;
    const resp = ensureResponse(cur.responses[currentQuestion.id], currentQuestion.id);
    const marked = markForReviewResponse(currentQuestion, resp);
    persistSession({
      ...cur,
      lastUpdatedAt: Date.now(),
      responses: {
        ...cur.responses,
        [currentQuestion.id]: marked,
      },
    });
  };

  const isLowTime = session.remainingSeconds <= 300;
  const headerClass =
    skin === 'tcs-ion' ? 'tcs-header' : skin === 'gate' ? 'gate-header' : 'nta-header';
  const skinLabel =
    skin === 'tcs-ion' ? 'TCS-iON CBT' : skin === 'gate' ? 'GATE CBT' : 'NTA CBT';
  const negPenalty = getNegativePenalty(currentQuestion);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100 text-slate-900">
      {/* Top Exam-Hall Header */}
      <header
        className={`${headerClass} flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2 text-white shadow-md sm:px-4`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => onExitHome(sessionRef.current)}
            title="Save & Exit to Home"
            className="flex items-center gap-1 rounded bg-white/15 px-2 py-1 text-xs font-semibold hover:bg-white/25"
          >
            <Home className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Exit</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-bold sm:text-base">{paper.title}</span>
              <span className="hidden rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase md:inline">
                {skinLabel}
              </span>
            </div>
            <div className="text-[11px] text-white/80">
              Candidate: <strong className="text-white">{session.candidateName}</strong>
              <span className="ml-2 rounded bg-white/15 px-1.5 py-0.5 text-[10px] text-white">
                {paper.metadata?.region ?? 'National'} • {paper.metadata?.language ?? 'English'}
              </span>
              {skin === 'tcs-ion' && (
                <span className="ml-2 rounded bg-amber-300/20 px-1.5 py-0.5 text-[10px] text-amber-100">
                  Auto-saved locally
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Controls + Countdown Timer */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {skin === 'gate' && (
            <button
              type="button"
              onClick={() => setShowCalculator((v) => !v)}
              className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-bold shadow transition ${
                showCalculator
                  ? 'bg-amber-400 text-slate-900'
                  : 'bg-sky-400/25 text-white ring-1 ring-white/40 hover:bg-sky-400/40'
              }`}
            >
              <Calculator className="h-3.5 w-3.5" />
              <span>Calculator</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPaperModal(true)}
            className="hidden items-center gap-1 rounded bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25 md:flex"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Question Paper</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInstructions(true)}
            className="hidden items-center gap-1 rounded bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25 sm:flex"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Instructions</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen"
            className="hidden rounded bg-white/15 p-1.5 hover:bg-white/25 sm:flex"
          >
            {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
          </button>

          {/* Timer Badge */}
          <div
            className={`flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-sm font-bold shadow-inner sm:text-base ${
              isLowTime
                ? 'animate-pulse bg-rose-600 text-white'
                : skin === 'tcs-ion'
                  ? 'bg-white text-slate-900'
                  : 'bg-slate-900/60 text-amber-300 ring-1 ring-white/20'
            }`}
          >
            <Clock className="h-4 w-4 shrink-0" />
            <span>{formatDuration(session.remainingSeconds)}</span>
          </div>

          {/* Mobile Palette Toggle */}
          <button
            type="button"
            onClick={() => setMobilePaletteOpen((v) => !v)}
            className="rounded bg-white/20 px-2 py-1.5 text-xs font-bold lg:hidden"
          >
            Q-Grid
          </button>
        </div>
      </header>

      {/* Section Tabs Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-300 bg-white px-2 py-1.5 shadow-sm sm:px-4">
        <div className="exam-scroll flex flex-1 items-center gap-1.5 overflow-x-auto">
          <span className="mr-1 hidden text-[11px] font-bold uppercase tracking-wider text-slate-500 sm:inline">
            Sections:
          </span>
          {paper.sections.map((sec) => {
            const isActive = sec.id === currentQuestion.sectionId;
            const secQs = paper.questions.filter((q) => q.sectionId === sec.id);
            const secCounts = getPaletteCounts(secQs, session.responses);
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => handleSelectSection(sec.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded px-3 py-1.5 text-xs font-bold transition sm:text-[13px] ${
                  isActive
                    ? skin === 'tcs-ion'
                      ? 'bg-[#2d6fa5] text-white shadow-sm'
                      : skin === 'gate'
                        ? 'bg-[#1d5a8a] text-white shadow-sm'
                        : 'bg-[#1e3a5f] text-white shadow-sm'
                    : 'border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>{sec.name}</span>
                <span
                  className={`rounded-full px-1.5 text-[10px] font-bold ${
                    isActive ? 'bg-white/25 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {secCounts.answered + secCounts.answeredMarked}/{secQs.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Desktop Collapse Palette Button */}
        <button
          type="button"
          onClick={() => setPaletteOpen((v) => !v)}
          title={paletteOpen ? 'Collapse Palette' : 'Expand Palette'}
          className="hidden shrink-0 items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 lg:flex"
        >
          {paletteOpen ? (
            <>
              <PanelRightClose className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Hide Palette</span>
            </>
          ) : (
            <>
              <PanelRightOpen className="h-3.5 w-3.5" />
              <span>Palette</span>
            </>
          )}
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Question Pane */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
          {/* Question Info Sub-header */}
          <div
            className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 ${
              skin === 'gate'
                ? 'border-sky-200 bg-sky-50'
                : skin === 'tcs-ion'
                  ? 'border-blue-200 bg-blue-50/60'
                  : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-slate-900 sm:text-base">
                Question No. {currentQuestion.number}
              </span>
              <span className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700">
                Type: {currentQuestion.type}
              </span>
              {currentQuestion.topic && (
                <span className="hidden rounded bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline">
                  {currentQuestion.topic}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="text-emerald-700">
                Marks: +{formatMarks(currentQuestion.marks)}
              </span>
              <span className="text-rose-700">
                Negative: {negPenalty > 0 ? `-${formatMarks(negPenalty)}` : '0'}
              </span>
              <span className="hidden text-slate-500 sm:inline">
                Time: {formatDuration(currentResponse.timeSpentSeconds)}
              </span>
            </div>
          </div>

          {/* Scrollable Question Body */}
          <div className="exam-scroll flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <div className="mx-auto max-w-4xl">
              <QuestionCardContent
                question={currentQuestion}
                response={currentResponse}
                skin={skin}
                onSelectMcq={handleSelectMcq}
                onToggleMsq={handleToggleMsq}
                onChangeNat={handleChangeNat}
                emphasizeZoom={skin === 'tcs-ion' || Boolean(currentQuestion.imageDataUrl)}
              />
            </div>
          </div>

          {/* Bottom Authentic Action Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-300 bg-slate-100 px-3 py-2.5 sm:px-4">
            <div className="flex flex-wrap items-center gap-2">
              {skin === 'nta' ? (
                <>
                  <button
                    type="button"
                    onClick={handleSaveAndNext}
                    className="rounded bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-emerald-700 sm:px-4 sm:text-sm"
                  >
                    Save &amp; Next
                  </button>
                  <button
                    type="button"
                    onClick={handleClearResponse}
                    className="flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 sm:text-sm"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Clear Response</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveMarkStay}
                    className="hidden rounded bg-amber-500 px-3 py-2 text-xs font-bold text-white hover:bg-amber-600 sm:inline-block sm:text-sm"
                  >
                    Save &amp; Mark for Review
                  </button>
                  <button
                    type="button"
                    onClick={handleMarkAndNext}
                    className="flex items-center gap-1 rounded bg-purple-700 px-3 py-2 text-xs font-bold text-white hover:bg-purple-800 sm:text-sm"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>Mark for Review &amp; Next</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleMarkAndNext}
                    className="flex items-center gap-1 rounded border border-slate-400 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-purple-50 hover:text-purple-900 sm:text-sm"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>Mark for Review &amp; Next</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearResponse}
                    className="rounded border border-slate-400 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 sm:text-sm"
                  >
                    Clear Response
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={session.currentQuestionIndex === 0}
                onClick={() => navigateToIndex(session.currentQuestionIndex - 1)}
                className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:text-sm"
              >
                <ChevronLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Back</span>
              </button>

              {skin === 'nta' ? (
                <button
                  type="button"
                  disabled={session.currentQuestionIndex >= paper.questions.length - 1}
                  onClick={() => navigateToIndex(session.currentQuestionIndex + 1)}
                  className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:text-sm"
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSaveAndNext}
                  className={`rounded px-4 py-2 text-xs font-bold text-white shadow sm:px-5 sm:text-sm ${
                    skin === 'gate'
                      ? 'bg-[#1d5a8a] hover:bg-[#164468]'
                      : 'bg-[#2d6fa5] hover:bg-[#1f5380]'
                  }`}
                >
                  Save &amp; Next
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="flex items-center gap-1 rounded bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 lg:hidden"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Submit</span>
              </button>
            </div>
          </div>
        </main>

        {/* Right Question Palette Sidebar (Desktop) + Drawer (Mobile) */}
        <aside
          className={`${
            mobilePaletteOpen ? 'fixed inset-y-0 right-0 z-30 flex shadow-2xl' : 'hidden'
          } ${
            paletteOpen ? 'lg:flex' : 'lg:hidden'
          } w-[290px] shrink-0 flex-col border-l border-slate-300 bg-[#f4f7fb] sm:w-[304px]`}
        >
          {/* Mobile drawer close header */}
          <div className="flex items-center justify-between bg-slate-800 px-3 py-2 text-xs font-bold text-white lg:hidden">
            <span>Question Palette</span>
            <button
              type="button"
              onClick={() => setMobilePaletteOpen(false)}
              className="rounded bg-white/15 px-2 py-0.5"
            >
              Close
            </button>
          </div>

          {/* Candidate Info Card */}
          <div className="flex items-center gap-3 border-b border-slate-300 bg-white px-3.5 py-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-slate-100 text-slate-500">
              <User className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-slate-900">
                {session.candidateName}
              </div>
              <div className="text-[11px] text-slate-500">
                Attempted: {overallCounts.answered + overallCounts.answeredMarked} /{' '}
                {paper.questions.length}
              </div>
            </div>
          </div>

          {/* Exact 5-Shape Status Legend */}
          <div className="border-b border-slate-300 bg-white/80 px-3 py-2.5">
            <PaletteLegend counts={overallCounts} compact />
          </div>

          {/* Section Palette Header */}
          <div
            className={`px-3 py-1.5 text-xs font-bold text-white ${
              skin === 'tcs-ion'
                ? 'bg-[#3b82b6]'
                : skin === 'gate'
                  ? 'bg-[#2a6ea0]'
                  : 'bg-[#24436b]'
            }`}
          >
            {currentSection?.name ?? 'Questions'} ({sectionCounts.answered + sectionCounts.answeredMarked}/
            {sectionQuestions.length})
          </div>

          <div className="px-3 pt-2 text-[11px] font-semibold text-slate-600">
            Choose a Question
          </div>

          {/* Numbered Palette Grid */}
          <div className="exam-scroll flex-1 overflow-y-auto p-3">
            <div className="grid grid-cols-5 gap-2">
              {sectionQuestions.map(({ q, globalIndex }) => {
                const status = session.responses[q.id]?.status ?? 'not_visited';
                const isCurrent = globalIndex === session.currentQuestionIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => navigateToIndex(globalIndex)}
                    className={`${getPaletteClass(status, isCurrent)} h-9 w-full text-xs`}
                    title={`Q${q.number} • ${status.replace('_', ' ')}`}
                  >
                    {q.number}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer Controls & Submit */}
          <div className="space-y-2 border-t border-slate-300 bg-white p-3">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setShowPaperModal(true)}
                className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                Question Paper
              </button>
              <button
                type="button"
                onClick={() => setShowInstructions(true)}
                className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                Instructions
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded bg-emerald-600 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-700"
            >
              <Send className="h-4 w-4" />
              <span>Submit Exam</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Floating Draggable GATE Virtual Scientific Calculator */}
      {skin === 'gate' && showCalculator && (
        <GateCalculator
          state={calcState}
          onStateChange={setCalcState}
          onClose={() => setShowCalculator(false)}
        />
      )}

      {/* Modals */}
      {showPaperModal && (
        <QuestionPaperModal
          paper={paper}
          onClose={() => setShowPaperModal(false)}
          onJumpToIndex={(idx) => navigateToIndex(idx)}
        />
      )}
      {showInstructions && (
        <InstructionsModal paper={paper} onClose={() => setShowInstructions(false)} />
      )}
      {showSubmitModal && (
        <SubmitConfirmModal
          paper={paper}
          responses={session.responses}
          onCancel={() => setShowSubmitModal(false)}
          onConfirm={() => {
            setShowSubmitModal(false);
            finalizeSubmit();
          }}
        />
      )}
    </div>
  );
}
