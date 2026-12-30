import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ExamPaper, ExamSession, ExamSkin, ExamType, OfficialCatalogEntry, Question } from './types/exam';
import { BUILTIN_PAPERS } from './data/papers';
import { createInitialResponses } from './lib/scoring';
import { fetchOfficialCatalogIndex, loadOfficialPaper } from './lib/officialCatalog';
import {
  deletePaper,
  deleteSession,
  getAllCustomPapers,
  getAllSessions,
  getPdfBlob,
  getPreference,
  importPapersAndSessions,
  savePaper,
  savePdfBlob,
  saveSession,
  setPreference,
} from './lib/storage';
import type { PdfProcessResult } from './lib/pdfProcessor';
import { HomeScreen } from './components/HomeScreen';
import { QuickCropReview } from './components/QuickCropReview';
import { ExamSimulator } from './components/ExamSimulator';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { BackupModal, HistoryModal } from './components/HistoryBackupModals';
import { AnswerKeyModal } from './components/AnswerKeyModal';

type AppView = 'home' | 'crop-review' | 'exam' | 'analytics';

const ACTIVE_SESSION_STORAGE_KEY = 'examhall_active_session_id';

export function App() {
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<AppView>('home');
  const [customPapers, setCustomPapers] = useState<ExamPaper[]>([]);
  const [officialCatalog, setOfficialCatalog] = useState<OfficialCatalogEntry[]>([]);
  const [loadedOfficialPapers, setLoadedOfficialPapers] = useState<Record<string, ExamPaper>>({});
  const [loadingOfficialId, setLoadingOfficialId] = useState<string | null>(null);
  const [officialLoadError, setOfficialLoadError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [candidateName, setCandidateName] = useState('Aspirant');

  const [selectedPaper, setSelectedPaper] = useState<ExamPaper | null>(null);
  const [selectedPdfBytes, setSelectedPdfBytes] = useState<ArrayBuffer | undefined>(undefined);
  const [cropMetaInfo, setCropMetaInfo] = useState<{
    layoutHint?: string;
    scannedPagesCount?: number;
    detectedKeyCount?: number;
  }>({});
  const [currentSession, setCurrentSession] = useState<ExamSession | null>(null);

  const [showHistory, setShowHistory] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [editingKeyPaper, setEditingKeyPaper] = useState<ExamPaper | null>(null);

  const initialQuery = useMemo(() => {
    if (typeof window === 'undefined') {
      return { tab: 'papers' as const, exam: 'ALL' as const, paperId: null as string | null };
    }
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab') === 'pdf' ? ('pdf' as const) : ('papers' as const);
    const rawExam = (params.get('exam') || 'ALL').toUpperCase();
    const validExams: Array<'ALL' | ExamType> = [
      'ALL',
      'GATE',
      'JEE_MAIN',
      'JEE_ADV',
      'NEET_UG',
      'SSC_CGL',
      'UPSC',
      'STATE_CET',
      'STATE_PSC',
      'CUSTOM',
    ];
    const exam = validExams.includes(rawExam as 'ALL' | ExamType)
      ? (rawExam as 'ALL' | ExamType)
      : ('ALL' as const);
    return { tab, exam, paperId: params.get('paper') };
  }, []);

  const allPapers = useMemo(
    () => [...BUILTIN_PAPERS, ...Object.values(loadedOfficialPapers), ...customPapers],
    [loadedOfficialPapers, customPapers],
  );
  const latestActiveSession = useMemo(
    () => sessions.find((s) => !s.isSubmitted),
    [sessions],
  );

  // Hydrate IndexedDB state & seamlessly resume if user refreshed mid-exam
  useEffect(() => {
    let cancelled = false;
    async function init() {
      const [loadedPapers, loadedSessions, savedName, catalogIndex] = await Promise.all([
        getAllCustomPapers(),
        getAllSessions(),
        getPreference<string>('candidateName'),
        fetchOfficialCatalogIndex(),
      ]);
      if (cancelled) return;
      setCustomPapers(loadedPapers);
      setOfficialCatalog(catalogIndex.papers);
      setSessions(loadedSessions);
      if (savedName) setCandidateName(savedName);

      try {
        const activeId = window.sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
        if (activeId) {
          const foundSession = loadedSessions.find((s) => s.id === activeId && !s.isSubmitted);
          const mergedPapers = [...BUILTIN_PAPERS, ...loadedPapers];
          let foundPaper = foundSession
            ? mergedPapers.find((p) => p.id === foundSession.paperId)
            : undefined;
          if (foundSession && !foundPaper) {
            const officialEntry = catalogIndex.papers.find((e) => e.id === foundSession.paperId);
            if (officialEntry) {
              try {
                foundPaper = await loadOfficialPaper(officialEntry);
                setLoadedOfficialPapers((prev) => ({ ...prev, [foundPaper!.id]: foundPaper! }));
              } catch {
                // ignore if offline and not yet cached
              }
            }
          }
          if (foundSession && foundPaper) {
            setSelectedPaper(foundPaper);
            setCurrentSession(foundSession);
            setView('exam');
          } else {
            window.sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
          }
        } else if (initialQuery.paperId) {
          const targetEntry = catalogIndex.papers.find((e) => e.id === initialQuery.paperId);
          if (targetEntry) {
            try {
              const paper = await loadOfficialPaper(targetEntry);
              if (!cancelled) {
                setLoadedOfficialPapers((prev) => ({ ...prev, [paper.id]: paper }));
                const now = Date.now();
                const deepSession: ExamSession = {
                  id: `session-${now}`,
                  paperId: paper.id,
                  skin: paper.defaultSkin,
                  candidateName: (savedName || 'Aspirant').trim() || 'Aspirant',
                  startedAt: now,
                  lastUpdatedAt: now,
                  remainingSeconds: Math.max(60, Math.round(paper.durationMinutes * 60)),
                  currentQuestionIndex: 0,
                  responses: createInitialResponses(paper.questions),
                  isSubmitted: false,
                };
                setSelectedPaper(paper);
                setCurrentSession(deepSession);
                void saveSession(deepSession);
                setSessions((prev) => [deepSession, ...prev]);
                window.sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, deepSession.id);
                window.history.replaceState({}, '', '/');
                setView('exam');
              }
            } catch {
              // stay on home screen if offline
            }
          }
        }
      } catch {
        // ignore sessionStorage restrictions
      }

      setHydrated(true);
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCandidateNameChange = (name: string) => {
    setCandidateName(name);
    void setPreference('candidateName', name);
  };

  const upsertPaperLocally = useCallback(async (paper: ExamPaper) => {
    if (paper.source === 'builtin' || paper.source === 'official') {
      if (paper.source === 'official') {
        setLoadedOfficialPapers((prev) => ({ ...prev, [paper.id]: paper }));
      }
      setSelectedPaper(paper);
      return;
    }
    await savePaper(paper);
    setCustomPapers((prev) => {
      const exists = prev.some((p) => p.id === paper.id);
      if (exists) return prev.map((p) => (p.id === paper.id ? paper : p));
      return [paper, ...prev];
    });
    setSelectedPaper((cur) => (cur?.id === paper.id ? paper : cur));
  }, []);

  const upsertSessionLocally = useCallback((session: ExamSession) => {
    void saveSession(session);
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === session.id);
      const next = exists
        ? prev.map((s) => (s.id === session.id ? session : s))
        : [session, ...prev];
      return next.sort((a, b) => b.lastUpdatedAt - a.lastUpdatedAt);
    });
  }, []);

  const startExamWithPaper = (paper: ExamPaper, skinOverride?: ExamSkin) => {
    const now = Date.now();
    const newSession: ExamSession = {
      id: `session-${now}`,
      paperId: paper.id,
      skin: skinOverride ?? paper.defaultSkin,
      candidateName: candidateName.trim() || 'Aspirant',
      startedAt: now,
      lastUpdatedAt: now,
      remainingSeconds: Math.max(60, Math.round(paper.durationMinutes * 60)),
      currentQuestionIndex: 0,
      responses: createInitialResponses(paper.questions),
      isSubmitted: false,
    };
    setSelectedPaper(paper);
    setCurrentSession(newSession);
    upsertSessionLocally(newSession);
    try {
      window.sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, newSession.id);
    } catch {
      // ignore
    }
    setView('exam');
  };

  const handleStartOfficialEntry = async (entry: OfficialCatalogEntry) => {
    setOfficialLoadError(null);
    setLoadingOfficialId(entry.id);
    try {
      const paper = await loadOfficialPaper(entry);
      setLoadedOfficialPapers((prev) => ({ ...prev, [paper.id]: paper }));
      startExamWithPaper(paper);
    } catch (err) {
      setOfficialLoadError(
        err instanceof Error ? err.message : `Failed to load official paper "${entry.title}".`,
      );
    } finally {
      setLoadingOfficialId(null);
    }
  };

  const handleResumeOfficialSession = async (
    session: ExamSession,
    entry: OfficialCatalogEntry,
  ) => {
    setOfficialLoadError(null);
    setLoadingOfficialId(entry.id);
    try {
      const paper = await loadOfficialPaper(entry);
      setLoadedOfficialPapers((prev) => ({ ...prev, [paper.id]: paper }));
      resumeExistingSession(session, paper);
    } catch (err) {
      setOfficialLoadError(
        err instanceof Error ? err.message : `Failed to load official paper "${entry.title}".`,
      );
    } finally {
      setLoadingOfficialId(null);
    }
  };

  const resumeExistingSession = (session: ExamSession, paper: ExamPaper) => {
    setSelectedPaper(paper);
    setCurrentSession(session);
    try {
      window.sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, session.id);
    } catch {
      // ignore
    }
    setShowHistory(false);
    setView('exam');
  };

  const handleExitExamHome = (session: ExamSession) => {
    upsertSessionLocally(session);
    try {
      window.sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setView('home');
  };

  const handleSubmitExam = (finalSession: ExamSession) => {
    upsertSessionLocally(finalSession);
    setCurrentSession(finalSession);
    try {
      window.sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
    setView('analytics');
  };

  const handlePdfProcessed = async (result: PdfProcessResult) => {
    await savePaper(result.paper);
    await savePdfBlob(result.paper.id, result.pdfBytes);
    setCustomPapers((prev) => [result.paper, ...prev]);
    setSelectedPaper(result.paper);
    setSelectedPdfBytes(result.pdfBytes);
    setCropMetaInfo({
      layoutHint: `${result.dominantLayout}-column layout detected`,
      scannedPagesCount: result.scannedPagesCount,
      detectedKeyCount: result.detectedAnswerKeyCount,
    });
    setView('crop-review');
  };

  const handleEditCustomPaperCrops = async (paper: ExamPaper) => {
    const blob = await getPdfBlob(paper.id);
    setSelectedPaper(paper);
    setSelectedPdfBytes(blob);
    setCropMetaInfo({
      layoutHint: paper.subtitle,
      scannedPagesCount: paper.questions.filter((q) => q.pdfMeta?.isScannedFallback).length,
      detectedKeyCount: paper.questions.filter((q) => q.correctAnswer !== undefined).length,
    });
    setView('crop-review');
  };

  const handleDeleteCustomPaper = async (paperId: string) => {
    await deletePaper(paperId);
    setCustomPapers((prev) => prev.filter((p) => p.id !== paperId));
  };

  const handleDeleteSession = async (sessionId: string) => {
    await deleteSession(sessionId);
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    try {
      if (window.sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) === sessionId) {
        window.sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  };

  const handleImportBackup = async (papers: ExamPaper[], importedSessions: ExamSession[]) => {
    await importPapersAndSessions(papers, importedSessions);
    const [refreshedPapers, refreshedSessions] = await Promise.all([
      getAllCustomPapers(),
      getAllSessions(),
    ]);
    setCustomPapers(refreshedPapers);
    setSessions(refreshedSessions);
  };

  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-600">
        Loading ExamHall CBT locally...
      </div>
    );
  }

  return (
    <>
      {view === 'home' && (
        <HomeScreen
          officialCatalog={officialCatalog}
          loadingOfficialId={loadingOfficialId}
          officialLoadError={officialLoadError}
          initialTab={initialQuery.tab}
          initialExamFilter={initialQuery.exam}
          builtinPapers={BUILTIN_PAPERS}
          customPapers={customPapers}
          sessions={sessions}
          activeSession={latestActiveSession}
          candidateName={candidateName}
          onCandidateNameChange={handleCandidateNameChange}
          onStartOfficialEntry={(entry) => void handleStartOfficialEntry(entry)}
          onStartPaper={startExamWithPaper}
          onResumeSession={resumeExistingSession}
          onResumeOfficialSession={(s, entry) => void handleResumeOfficialSession(s, entry)}
          onDiscardSession={(id) => void handleDeleteSession(id)}
          onPdfProcessed={(res) => void handlePdfProcessed(res)}
          onEditCustomPaperCrops={(p) => void handleEditCustomPaperCrops(p)}
          onEditCustomPaperKey={(p) => setEditingKeyPaper(p)}
          onDeleteCustomPaper={(id) => void handleDeleteCustomPaper(id)}
          onImportPaperJson={upsertPaperLocally}
          onOpenHistory={() => setShowHistory(true)}
          onOpenBackup={() => setShowBackup(true)}
        />
      )}

      {view === 'crop-review' && selectedPaper && (
        <QuickCropReview
          paper={selectedPaper}
          pdfBytes={selectedPdfBytes}
          layoutHint={cropMetaInfo.layoutHint}
          scannedPagesCount={cropMetaInfo.scannedPagesCount}
          detectedKeyCount={cropMetaInfo.detectedKeyCount}
          onSavePaper={(updated) => void upsertPaperLocally(updated)}
          onStartExam={(updated) => {
            void upsertPaperLocally(updated);
            startExamWithPaper(updated);
          }}
          onBack={() => setView('home')}
        />
      )}

      {view === 'exam' && selectedPaper && currentSession && (
        <ExamSimulator
          paper={selectedPaper}
          initialSession={currentSession}
          onSessionUpdate={upsertSessionLocally}
          onSubmit={handleSubmitExam}
          onExitHome={handleExitExamHome}
        />
      )}

      {view === 'analytics' && selectedPaper && currentSession && (
        <AnalyticsDashboard
          paper={selectedPaper}
          session={currentSession}
          onUpdatePaper={(updated) => void upsertPaperLocally(updated)}
          onRetake={(paper) => startExamWithPaper(paper)}
          onBackHome={() => setView('home')}
        />
      )}

      {showHistory && (
        <HistoryModal
          sessions={sessions}
          allPapers={allPapers}
          onClose={() => setShowHistory(false)}
          onOpenAnalytics={(s, p) => {
            setSelectedPaper(p);
            setCurrentSession(s);
            setShowHistory(false);
            setView('analytics');
          }}
          onResumeSession={resumeExistingSession}
          onDeleteSession={(id) => void handleDeleteSession(id)}
        />
      )}

      {showBackup && (
        <BackupModal
          customPapers={customPapers}
          sessions={sessions}
          onClose={() => setShowBackup(false)}
          onImport={handleImportBackup}
        />
      )}

      {editingKeyPaper && (
        <AnswerKeyModal
          paper={editingKeyPaper}
          onClose={() => setEditingKeyPaper(null)}
          onApply={(updatedQuestions: Question[]) => {
            void upsertPaperLocally({ ...editingKeyPaper, questions: updatedQuestions });
            setEditingKeyPaper(null);
          }}
        />
      )}
    </>
  );
}

export default App;
