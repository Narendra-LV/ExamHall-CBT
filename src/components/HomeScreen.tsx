import { useEffect, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Clock,
  Database,
  Download,
  ExternalLink,
  FileJson,
  FileUp,
  History,
  KeyRound,
  Landmark,
  Lock,
  Play,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import type { ExamPaper, ExamSession, ExamSkin, ExamType, OfficialCatalogEntry } from '../types/exam';
import {
  formatDuration,
  formatMarks,
  INDIAN_EXAM_LANGUAGES,
  INDIAN_EXAM_REGIONS,
  MARKING_PRESETS,
} from '../lib/scoring';
import { processPdfToExamPaper, type PdfProcessProgress, type PdfProcessResult } from '../lib/pdfProcessor';

interface HomeScreenProps {
  officialCatalog: OfficialCatalogEntry[];
  loadingOfficialId: string | null;
  officialLoadError: string | null;
  initialTab?: 'papers' | 'pdf';
  initialExamFilter?: 'ALL' | ExamType;
  builtinPapers: ExamPaper[];
  customPapers: ExamPaper[];
  sessions: ExamSession[];
  activeSession?: ExamSession;
  candidateName: string;
  onCandidateNameChange: (name: string) => void;
  onStartOfficialEntry: (entry: OfficialCatalogEntry) => void;
  onStartPaper: (paper: ExamPaper, skinOverride?: ExamSkin) => void;
  onResumeSession: (session: ExamSession, paper: ExamPaper) => void;
  onResumeOfficialSession: (session: ExamSession, entry: OfficialCatalogEntry) => void;
  onDiscardSession: (sessionId: string) => void;
  onPdfProcessed: (result: PdfProcessResult) => void;
  onEditCustomPaperCrops: (paper: ExamPaper) => void;
  onEditCustomPaperKey: (paper: ExamPaper) => void;
  onDeleteCustomPaper: (paperId: string) => void;
  onImportPaperJson: (paper: ExamPaper) => Promise<void>;
  onOpenHistory: () => void;
  onOpenBackup: () => void;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function HomeScreen({
  officialCatalog,
  loadingOfficialId,
  officialLoadError,
  initialTab = 'papers',
  initialExamFilter = 'ALL',
  builtinPapers,
  customPapers,
  sessions,
  activeSession,
  candidateName,
  onCandidateNameChange,
  onStartOfficialEntry,
  onStartPaper,
  onResumeSession,
  onResumeOfficialSession,
  onDiscardSession,
  onPdfProcessed,
  onEditCustomPaperCrops,
  onEditCustomPaperKey,
  onDeleteCustomPaper,
  onImportPaperJson,
  onOpenHistory,
  onOpenBackup,
}: HomeScreenProps) {
  const [activeTab, setActiveTab] = useState<'papers' | 'pdf'>(initialTab);
  const [officialFilter, setOfficialFilter] = useState<'ALL' | ExamType>(initialExamFilter);
  const [officialYearFilter, setOfficialYearFilter] = useState<string>('ALL');
  const [officialRegionFilter, setOfficialRegionFilter] = useState<string>('ALL');
  const [officialLanguageFilter, setOfficialLanguageFilter] = useState<string>('ALL');
  const [officialSearch, setOfficialSearch] = useState<string>('');
  const [visibleOfficialCount, setVisibleOfficialCount] = useState<number>(12);
  const [dragActive, setDragActive] = useState(false);

  // PDF converter config state
  const [presetId, setPresetId] = useState<string>('jee-main');
  const [pdfTitle, setPdfTitle] = useState<string>('');
  const [examType, setExamType] = useState<ExamType>('JEE_MAIN');
  const [skin, setSkin] = useState<ExamSkin>('nta');
  const [pdfRegion, setPdfRegion] = useState<string>('National');
  const [pdfLanguage, setPdfLanguage] = useState<string>('English');
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [positiveMarks, setPositiveMarks] = useState<number>(4);
  const [negativeMarks, setNegativeMarks] = useState<number>(1);
  const [autoDetectKey, setAutoDetectKey] = useState<boolean>(true);
  const [skipHeaderFooter, setSkipHeaderFooter] = useState<boolean>(true);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<PdfProcessProgress | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [jsonMessage, setJsonMessage] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  const handlePresetChange = (id: string) => {
    setPresetId(id);
    const preset = MARKING_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setExamType(preset.examType);
    setSkin(preset.defaultSkin);
    setPositiveMarks(preset.positive);
    setNegativeMarks(Number(preset.negative.toFixed(2)));
    setDurationMinutes(preset.defaultDurationMinutes);
  };

  const handlePdfFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setPdfError('Please select a valid .pdf question paper.');
      return;
    }
    setPdfError(null);
    setProcessing(true);
    setProgress({
      stage: 'loading',
      currentPage: 0,
      totalPages: 0,
      questionsFound: 0,
      message: 'Starting private on-device PDF processor...',
    });

    try {
      const result = await processPdfToExamPaper(file, {
        title: pdfTitle.trim() || file.name.replace(/\.pdf$/i, ''),
        examType,
        skin,
        durationMinutes: Math.max(5, Number(durationMinutes) || 60),
        positiveMarks: Math.max(0.25, Number(positiveMarks) || 1),
        negativeMarks: Math.max(0, Number(negativeMarks) || 0),
        region: pdfRegion,
        language: pdfLanguage,
        autoDetectAnswerKey: autoDetectKey,
        skipHeaderFooter,
        onProgress: setProgress,
      });
      onPdfProcessed(result);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? `Could not process PDF: ${err.message}`
          : 'Could not read PDF file. Ensure it is not password-protected.',
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleImportPaperJsonFile = async (file: File) => {
    setJsonMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ExamPaper;
      if (!parsed || !parsed.title || !Array.isArray(parsed.questions) || !Array.isArray(parsed.sections)) {
        throw new Error('JSON must include "title", "sections", and "questions" arrays.');
      }
      const normalized: ExamPaper = {
        ...parsed,
        id: parsed.id || `imported-${Date.now()}`,
        source: 'imported',
        createdAt: Date.now(),
      };
      await onImportPaperJson(normalized);
      setJsonMessage(`Imported "${normalized.title}" (${normalized.questions.length} questions)!`);
    } catch (err) {
      setJsonMessage(err instanceof Error ? `Import error: ${err.message}` : 'Invalid paper JSON.');
    }
  };

  const allPapers = [...builtinPapers, ...customPapers];
  const activePaper = activeSession
    ? allPapers.find((p) => p.id === activeSession.paperId)
    : undefined;
  const activeOfficialEntry =
    activeSession && !activePaper
      ? officialCatalog.find((e) => e.id === activeSession.paperId)
      : undefined;

  const availableOfficialYears = Array.from(
    new Set(officialCatalog.map((e) => e.year).filter((y): y is string => Boolean(y))),
  ).sort((a, b) => Number(b) - Number(a));

  const availableOfficialRegions = Array.from(
    new Set(officialCatalog.map((e) => e.region || 'National')),
  ).sort((a, b) => (a === 'National' ? -1 : b === 'National' ? 1 : a.localeCompare(b)));

  const availableOfficialLanguages = Array.from(
    new Set(officialCatalog.map((e) => e.language || 'English')),
  ).sort((a, b) => (a === 'English' ? -1 : b === 'English' ? 1 : a.localeCompare(b)));

  const filteredOfficialCatalog = officialCatalog.filter((entry) => {
    if (officialFilter !== 'ALL' && entry.examType !== officialFilter) return false;
    if (officialYearFilter !== 'ALL' && entry.year !== officialYearFilter) return false;
    if (officialRegionFilter !== 'ALL' && (entry.region || 'National') !== officialRegionFilter) return false;
    if (officialLanguageFilter !== 'ALL' && (entry.language || 'English') !== officialLanguageFilter) return false;
    if (officialSearch.trim()) {
      const q = officialSearch.trim().toLowerCase();
      const hay = `${entry.title} ${entry.subtitle ?? ''} ${entry.year ?? ''} ${entry.shift ?? ''} ${entry.region ?? 'National'} ${entry.language ?? 'English'} ${entry.officialSource.authority} ${entry.sections.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const visibleOfficialPapers = filteredOfficialCatalog.slice(0, visibleOfficialCount);

  const skinBadge = (s: ExamSkin) => {
    if (s === 'nta') return { label: 'NTA Skin', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
    if (s === 'tcs-ion') return { label: 'TCS-iON Skin', cls: 'bg-blue-100 text-blue-800 border-blue-200' };
    return { label: 'GATE Skin + Calc', cls: 'bg-sky-100 text-sky-900 border-sky-200' };
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 text-slate-900">
      {/* Top Nav */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon.svg?v=2"
              alt="ExamHall CBT — Kencha's Lab"
              className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-contain shadow-sm"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                  ExamHall CBT
                </h1>
                <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200 sm:inline-flex">
                  <WifiOff className="h-3 w-3" />
                  100% Local &amp; Offline
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500">
                Open-source MIT • Zero login • Private in browser •{' '}
                <a
                  href="https://kencha.pro/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-indigo-700 hover:underline"
                >
                  Part of Kencha&apos;s Lab (kencha.pro)
                </a>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {installPrompt && (
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                Install App
              </button>
            )}
            <button
              type="button"
              onClick={onOpenHistory}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <History className="h-3.5 w-3.5" />
              History ({sessions.length})
            </button>
            <button
              type="button"
              onClick={onOpenBackup}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Database className="h-3.5 w-3.5" />
              Backup
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:py-8">
        {/* Resume In-Progress Test Banner */}
        {activeSession && (activePaper || activeOfficialEntry) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 shadow-sm">
            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                Unfinished Mock Test Saved Locally
              </div>
              <div className="mt-0.5 text-base font-bold text-slate-900">
                {activePaper?.title ?? activeOfficialEntry?.title}
              </div>
              <div className="text-xs text-slate-600">
                Remaining Time: <strong>{formatDuration(activeSession.remainingSeconds)}</strong> •
                Question {activeSession.currentQuestionIndex + 1} of{' '}
                {activePaper?.questions.length ?? activeOfficialEntry?.questionCount}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onDiscardSession(activeSession.id)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activePaper) onResumeSession(activeSession, activePaper);
                  else if (activeOfficialEntry) onResumeOfficialSession(activeSession, activeOfficialEntry);
                }}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-emerald-700 sm:text-sm"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume Test
              </button>
            </div>
          </div>
        )}

        {/* Compact Hero */}
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-[#10233d] via-[#1a3a63] to-[#0f172a] p-6 text-white shadow-lg sm:p-7">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-sky-200 ring-1 ring-white/15">
                <ShieldCheck className="h-3.5 w-3.5" />
                Zero-Server • Zero-API-Key • On-Device IndexedDB Privacy
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                Real Exam-Hall CBT Practice — Straight From Any PDF or Built-In Mock
              </h2>
              <p className="text-sm leading-relaxed text-slate-200">
                Practice JEE Main, NEET UG, SSC CGL, Banking &amp; GATE with authentic NTA,
                TCS-iON, and GATE interfaces, a working Virtual Scientific Calculator, time-trap
                analytics, and 1-click Mistake Book PDF / Anki export.
              </p>
            </div>

            <div className="flex shrink-0 flex-col gap-1.5 rounded-xl bg-white/10 p-3.5 ring-1 ring-white/15">
              <label
                htmlFor="candidate-name-input"
                className="text-[11px] font-bold uppercase tracking-wider text-sky-200"
              >
                Local Candidate Name
              </label>
              <input
                id="candidate-name-input"
                type="text"
                value={candidateName}
                onChange={(e) => onCandidateNameChange(e.target.value)}
                placeholder="Aspirant"
                className="w-56 rounded-lg border border-white/25 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-sky-400"
              />
              <span className="text-[10px] text-slate-300">
                Displayed in the exam-hall header only.
              </span>
            </div>
          </div>
        </section>

        {/* Dual-Mode Tabs */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setActiveTab('papers')}
            className={`flex items-center gap-3 rounded-xl border-2 px-5 py-3.5 text-left transition ${
              activeTab === 'papers'
                ? 'border-indigo-700 bg-indigo-50/70 shadow-sm'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                activeTab === 'papers' ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-slate-900">
                Official-Style Practice Papers
              </div>
              <div className="text-xs text-slate-500">
                1-click start • JEE Main, SSC CGL &amp; GATE CS + saved papers
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pdf')}
            className={`flex items-center gap-3 rounded-xl border-2 px-5 py-3.5 text-left transition ${
              activeTab === 'pdf'
                ? 'border-indigo-700 bg-indigo-50/70 shadow-sm'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                activeTab === 'pdf' ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <FileUp className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-slate-900">
                Drop Your Own PDF → Timed Mock
              </div>
              <div className="text-xs text-slate-500">
                Smart 1/2-col auto-cropper • Scanned fallback • 100% private
              </div>
            </div>
          </button>
        </div>

        {/* TAB 1: READY-TO-TAKE PAPERS */}
        {activeTab === 'papers' && (
          <section className="space-y-6">
            {/* Official Government PYQ Archive (Auto-synced via GitHub Actions) */}
            <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Landmark className="h-4 w-4 text-indigo-700" />
                    <h3 className="text-sm font-extrabold text-slate-900 sm:text-base">
                      10-Year PYQ Archive ({officialCatalog.length})
                    </h3>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                      Auto-synced &amp; Deduplicated
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Real previous-year papers (last 10 years) sourced automatically from official
                    portals &amp; public-domain archives—lazy-loaded on demand.
                  </p>
                </div>

                {officialCatalog.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'ALL', label: 'All' },
                        { id: 'GATE', label: 'GATE' },
                        { id: 'JEE_MAIN', label: 'JEE Main' },
                        { id: 'JEE_ADV', label: 'JEE Adv' },
                        { id: 'NEET_UG', label: 'NEET UG' },
                        { id: 'SSC_CGL', label: 'SSC CGL' },
                        { id: 'UPSC', label: 'UPSC' },
                        { id: 'STATE_CET', label: 'State CET' },
                        { id: 'STATE_PSC', label: 'State PSC' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setOfficialFilter(f.id);
                          setVisibleOfficialCount(12);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                          officialFilter === f.id
                            ? 'bg-indigo-700 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {officialCatalog.length > 0 && (
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={officialSearch}
                      onChange={(e) => {
                        setOfficialSearch(e.target.value);
                        setVisibleOfficialCount(12);
                      }}
                      placeholder="Search by year, subject code (CS, EC, ME), shift, or authority..."
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-indigo-600 focus:bg-white"
                    />
                  </div>
                  <select
                    value={officialYearFilter}
                    onChange={(e) => {
                      setOfficialYearFilter(e.target.value);
                      setVisibleOfficialCount(12);
                    }}
                    aria-label="Filter official archive by year"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                  >
                    <option value="ALL">All Years ({availableOfficialYears.length})</option>
                    {availableOfficialYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                  <select
                    value={officialRegionFilter}
                    onChange={(e) => {
                      setOfficialRegionFilter(e.target.value);
                      setVisibleOfficialCount(12);
                    }}
                    aria-label="Filter official archive by state or region"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                  >
                    <option value="ALL">All Regions ({availableOfficialRegions.length})</option>
                    {availableOfficialRegions.map((reg) => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                  <select
                    value={officialLanguageFilter}
                    onChange={(e) => {
                      setOfficialLanguageFilter(e.target.value);
                      setVisibleOfficialCount(12);
                    }}
                    aria-label="Filter official archive by language"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                  >
                    <option value="ALL">All Languages ({availableOfficialLanguages.length})</option>
                    {availableOfficialLanguages.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {officialLoadError && (
                <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                  {officialLoadError}
                </div>
              )}

              {filteredOfficialCatalog.length === 0 ? (
                <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 p-4 text-xs leading-relaxed text-slate-700">
                  <strong className="text-indigo-950">
                    {officialCatalog.length === 0
                      ? 'Automatic GitHub Official Paper Sync Ready:'
                      : 'No official papers match this exam filter yet.'}
                  </strong>{' '}
                  {officialCatalog.length === 0 && (
                    <>
                      Push to GitHub and run the <strong>Sync Official Government Papers</strong>{' '}
                      Action (or wait for the weekly schedule) to automatically fetch, crop, parse
                      answer keys, validate, and publish official papers into{' '}
                      <code>public/papers/index.json</code>. You can also test locally anytime with{' '}
                      <code>npm run papers:sync</code>.
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {visibleOfficialPapers.map((entry) => {
                      const badge = skinBadge(entry.defaultSkin);
                      const isLoading = loadingOfficialId === entry.id;
                      return (
                        <article
                          key={entry.id}
                          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition hover:border-indigo-300 hover:bg-white hover:shadow-sm"
                        >
                          <div>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-[11px] font-bold text-slate-500">
                                {entry.year} {entry.shift ? `• ${entry.shift}` : ''}
                              </span>
                            </div>
                            <h4 className="text-sm font-extrabold text-slate-900">{entry.title}</h4>
                            <p className="mt-1 text-[11px] text-slate-600">
                              {entry.questionCount} Qs • {formatMarks(entry.totalMarks)} Marks •{' '}
                              {entry.durationMinutes} min
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-semibold">
                              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-slate-700">
                                {entry.region || 'National'}
                              </span>
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                                {entry.language || 'English'}
                              </span>
                            </div>
                            <a
                              href={entry.officialSource.questionPaperUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline"
                            >
                              <span>Source: {entry.officialSource.authority}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>

                          <button
                            type="button"
                            disabled={isLoading}
                            onClick={() => onStartOfficialEntry(entry)}
                            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-700 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-800 disabled:opacity-50"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            {isLoading ? 'Loading Official Paper...' : 'Start Official PYQ'}
                          </button>
                        </article>
                      );
                    })}
                  </div>

                  {filteredOfficialCatalog.length > visibleOfficialCount && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setVisibleOfficialCount((c) => c + 12)}
                        className="rounded-lg border border-indigo-300 bg-indigo-50 px-5 py-2 text-xs font-bold text-indigo-900 hover:bg-indigo-100"
                      >
                        Show More ({filteredOfficialCatalog.length - visibleOfficialCount} remaining)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Built-in Original Practice Starter Mocks */}
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Quick-Start Original Practice Mocks (Built-In)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Short, original mini-mocks bundled for instant offline practice across all 3
                    exam-hall skins.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {builtinPapers.map((paper) => {
                const badge = skinBadge(paper.defaultSkin);
                const totalMarks =
                  paper.metadata?.totalMarks ?? paper.questions.reduce((acc, q) => acc + q.marks, 0);
                const hasNat = paper.questions.some((q) => q.type === 'NAT');
                const hasMsq = paper.questions.some((q) => q.type === 'MSQ');

                return (
                  <article
                    key={paper.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
                  >
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="flex items-center gap-1 text-xs font-semibold text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          {paper.durationMinutes} min
                        </span>
                      </div>

                      <h3 className="text-base font-extrabold text-slate-900">{paper.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {paper.subtitle}
                      </p>

                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {paper.sections.map((s) => (
                          <span
                            key={s.id}
                            className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {s.name}
                          </span>
                        ))}
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center text-[11px]">
                        <div>
                          <div className="font-extrabold text-slate-900">
                            {paper.questions.length}
                          </div>
                          <div className="text-slate-500">Questions</div>
                        </div>
                        <div>
                          <div className="font-extrabold text-slate-900">
                            {formatMarks(totalMarks)}
                          </div>
                          <div className="text-slate-500">Marks</div>
                        </div>
                        <div>
                          <div className="font-extrabold text-slate-900">
                            MCQ{hasMsq ? '/MSQ' : ''}
                            {hasNat ? '/NAT' : ''}
                          </div>
                          <div className="text-slate-500">Format</div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartPaper(paper)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        Start Mock
                      </button>
                      {paper.defaultSkin === 'gate' && (
                        <span
                          title="Includes Virtual Scientific Calculator"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-800 ring-1 ring-sky-200"
                        >
                          <Calculator className="h-4 w-4" />
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
              </div>
            </div>

            {/* Saved PDF / Imported Custom Papers */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Your Private Coaching / Personal PDFs &amp; Imported Papers ({customPapers.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Add your own coaching or tutorial PDFs privately on Tab 2—stored exclusively in
                    your local IndexedDB, never uploaded.
                  </p>
                </div>

                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
                  <FileJson className="h-3.5 w-3.5 text-indigo-700" />
                  Import Paper JSON
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportPaperJsonFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {jsonMessage && (
                <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900">
                  {jsonMessage}
                </div>
              )}

              {customPapers.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-8 text-center">
                  <Sparkles className="mb-1.5 h-6 w-6 text-indigo-600" />
                  <p className="text-sm font-semibold text-slate-700">
                    No custom PDF papers added yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('pdf')}
                    className="mt-2 rounded-lg bg-indigo-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-800"
                  >
                    Convert a PDF Question Paper
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {customPapers.map((p) => {
                    const keyed = p.questions.filter((q) => q.correctAnswer !== undefined).length;
                    return (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-bold text-slate-900">
                              {p.title}
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 ring-1 ring-slate-200">
                              {p.source}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            {p.questions.length} Qs • {p.durationMinutes} min • Key: {keyed}/
                            {p.questions.length} • {skinBadge(p.defaultSkin).label}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditCustomPaperCrops(p)}
                            className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Scissors className="h-3.5 w-3.5" />
                            Crops
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditCustomPaperKey(p)}
                            className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Key
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartPaper(p)}
                            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            Start
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomPaper(p.id)}
                            title="Delete paper"
                            className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 2: DROP YOUR OWN PDF */}
        {activeTab === 'pdf' && (
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            {/* Configuration Pane */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
              <h3 className="text-sm font-extrabold text-slate-900">1. Exam &amp; Marking Setup</h3>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Mock Test Preset
                </label>
                <select
                  value={presetId}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                >
                  {MARKING_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Custom Title (optional)
                </label>
                <input
                  type="text"
                  value={pdfTitle}
                  onChange={(e) => setPdfTitle(e.target.value)}
                  placeholder="Defaults to PDF filename"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Simulator Skin
                  </label>
                  <select
                    value={skin}
                    onChange={(e) => setSkin(e.target.value as ExamSkin)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
                  >
                    <option value="nta">NTA (JEE / NEET)</option>
                    <option value="tcs-ion">TCS-iON (SSC / Bank)</option>
                    <option value="gate">GATE (+ Calculator)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Duration (min)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={360}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    State / Region
                  </label>
                  <select
                    value={pdfRegion}
                    onChange={(e) => setPdfRegion(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
                  >
                    {INDIAN_EXAM_REGIONS.map((reg) => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Exam Language
                  </label>
                  <select
                    value={pdfLanguage}
                    onChange={(e) => setPdfLanguage(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
                  >
                    {INDIAN_EXAM_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Marks (+ Correct)
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    value={positiveMarks}
                    onChange={(e) => setPositiveMarks(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm font-semibold text-emerald-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Penalty (- Wrong)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={negativeMarks}
                    onChange={(e) => setNegativeMarks(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm font-semibold text-rose-800"
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={autoDetectKey}
                    onChange={(e) => setAutoDetectKey(e.target.checked)}
                    className="h-4 w-4 accent-indigo-700"
                  />
                  <span>Auto-detect &amp; parse trailing answer key pages</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={skipHeaderFooter}
                    onChange={(e) => setSkipHeaderFooter(e.target.checked)}
                    className="h-4 w-4 accent-indigo-700"
                  />
                  <span>Skip repeated headers, footers &amp; page numbers</span>
                </label>
              </div>
            </div>

            {/* Dropzone Pane */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-3">
              <div>
                <h3 className="mb-3 text-sm font-extrabold text-slate-900">
                  2. Drop Your Question Paper PDF
                </h3>
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handlePdfFile(file);
                  }}
                  className={`flex min-h-[260px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
                    dragActive
                      ? 'border-indigo-600 bg-indigo-50'
                      : 'border-slate-300 bg-slate-50/70 hover:border-indigo-500 hover:bg-indigo-50/40'
                  } ${processing ? 'pointer-events-none opacity-80' : ''}`}
                >
                  {processing && progress ? (
                    <div className="w-full max-w-md space-y-3">
                      <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-700" />
                      <div className="text-sm font-bold text-slate-900">{progress.message}</div>
                      {progress.totalPages > 0 && (
                        <div className="space-y-1">
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-indigo-600 transition-all duration-200"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round((progress.currentPage / progress.totalPages) * 100),
                                )}%`,
                              }}
                            />
                          </div>
                          <div className="text-xs text-slate-500">
                            Page {progress.currentPage} / {progress.totalPages}
                            {progress.questionsFound > 0
                              ? ` • ${progress.questionsFound} questions detected`
                              : ''}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                        <FileUp className="h-7 w-7" />
                      </div>
                      <p className="text-base font-extrabold text-slate-900">
                        Drag &amp; drop a PDF here, or click to browse
                      </p>
                      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                        Auto-detects 1-column &amp; 2-column layouts, locates{' '}
                        <code>Q.1 / 1. / Question 1 / प्र. 1</code>, preserves math formulas,
                        diagrams &amp; Hindi/English text intact as compressed WebP cards.
                      </p>
                      <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                        <Lock className="h-3 w-3" />
                        Processed 100% locally — your PDF never leaves this device
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    disabled={processing}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePdfFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>

                {pdfError && (
                  <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                    {pdfError}
                  </div>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600 sm:grid-cols-3">
                <div>
                  <strong className="block text-slate-900">Mobile OOM-Safe</strong>
                  Renders one page at a time &amp; immediately frees canvas memory.
                </div>
                <div>
                  <strong className="block text-slate-900">Quick Crop Review</strong>
                  1-click Merge, Split, Bound Nudges &amp; Delete before starting.
                </div>
                <div>
                  <strong className="block text-slate-900">Flexible Answer Key</strong>
                  Auto-parse, quick-paste (<code>1A 2C</code>), or enter after the test.
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="mt-10 border-t border-slate-200 bg-white px-4 py-7 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-5xl space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-semibold text-slate-600">
            <a href="/exams/gate/" className="hover:text-indigo-700 hover:underline">
              GATE PYQ Archive
            </a>
            <a href="/exams/jee-advanced/" className="hover:text-indigo-700 hover:underline">
              JEE Advanced PYQs
            </a>
            <a href="/exams/jee-main/" className="hover:text-indigo-700 hover:underline">
              JEE Main CBT
            </a>
            <a href="/exams/neet-ug/" className="hover:text-indigo-700 hover:underline">
              NEET UG CBT
            </a>
            <a href="/exams/ssc-cgl/" className="hover:text-indigo-700 hover:underline">
              SSC CGL / TCS-iON
            </a>
            <a href="/pdf-to-mock/" className="hover:text-indigo-700 hover:underline">
              PDF to Mock Converter
            </a>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Part of
            </span>
            <a
              href="https://kencha.pro/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Kencha's Lab (kencha.pro)"
              className="inline-flex items-center rounded-lg px-2 py-1 transition hover:bg-slate-100"
            >
              <img
                src="/icons/kencha-lockup-light.svg"
                alt="Kencha's Lab"
                className="h-7 w-auto object-contain"
              />
            </a>
          </div>
          <p>
            ExamHall CBT • Open Source (MIT License) • Zero servers, zero ads •{' '}
            <a
              href="https://kencha.pro/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-indigo-700 hover:underline"
            >
              kencha.pro
            </a>{' '}
            •{' '}
            <a
              href="https://github.com/Narendra-LV/ExamHall-CBT"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-slate-700 hover:underline"
            >
              GitHub
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
