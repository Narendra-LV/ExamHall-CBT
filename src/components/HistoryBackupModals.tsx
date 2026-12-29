import { useState } from 'react';
import { BarChart3, Download, Play, Trash2, Upload, X } from 'lucide-react';
import type { ExamPaper, ExamSession } from '../types/exam';
import { computeAttemptAnalytics, formatMarks } from '../lib/scoring';
import { createBackupJson, parseBackupJson, triggerFileDownload } from '../lib/mistakeBook';

interface HistoryModalProps {
  sessions: ExamSession[];
  allPapers: ExamPaper[];
  onClose: () => void;
  onOpenAnalytics: (session: ExamSession, paper: ExamPaper) => void;
  onResumeSession: (session: ExamSession, paper: ExamPaper) => void;
  onDeleteSession: (sessionId: string) => void;
}

export function HistoryModal({
  sessions,
  allPapers,
  onClose,
  onOpenAnalytics,
  onResumeSession,
  onDeleteSession,
}: HistoryModalProps) {
  const paperMap = new Map(allPapers.map((p) => [p.id, p]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-3.5 text-white">
          <div>
            <h2 className="text-base font-bold">Local Test History</h2>
            <p className="text-xs text-slate-300">
              {sessions.length} attempt{sessions.length === 1 ? '' : 's'} stored in IndexedDB on this
              device
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-white/15">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="exam-scroll flex-1 overflow-y-auto p-5">
          {sessions.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No attempts saved yet. Start any practice paper or upload your own PDF!
            </p>
          ) : (
            <div className="space-y-2.5">
              {sessions.map((s) => {
                const paper = paperMap.get(s.paperId);
                if (!paper) return null;
                const analytics = s.isSubmitted ? computeAttemptAnalytics(paper, s) : null;

                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {paper.title}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            s.isSubmitted
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {s.isSubmitted ? 'Completed' : 'In Progress'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {new Date(s.lastUpdatedAt).toLocaleString()} • Skin: {s.skin}
                        {analytics && (
                          <>
                            {' '}
                            • Score:{' '}
                            <strong className="text-indigo-800">
                              {formatMarks(analytics.totalScore)}/{formatMarks(analytics.maxScore)}
                            </strong>{' '}
                            • Acc: <strong>{analytics.accuracyPercent}%</strong>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {s.isSubmitted ? (
                        <button
                          type="button"
                          onClick={() => onOpenAnalytics(s, paper)}
                          className="flex items-center gap-1 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-800"
                        >
                          <BarChart3 className="h-3.5 w-3.5" />
                          Analytics
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onResumeSession(s, paper)}
                          className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Resume
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteSession(s.id)}
                        title="Delete attempt"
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
      </div>
    </div>
  );
}

interface BackupModalProps {
  customPapers: ExamPaper[];
  sessions: ExamSession[];
  onClose: () => void;
  onImport: (papers: ExamPaper[], sessions: ExamSession[]) => Promise<void>;
}

export function BackupModal({ customPapers, sessions, onClose, onImport }: BackupModalProps) {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExport = () => {
    const json = createBackupJson(customPapers, sessions);
    const dateTag = new Date().toISOString().slice(0, 10);
    triggerFileDownload(json, `examhall-backup-${dateTag}.json`, 'application/json');
    setStatus(
      `Exported ${customPapers.length} custom paper(s) and ${sessions.length} attempt(s).`,
    );
    setError(null);
  };

  const handleImportFile = async (file: File) => {
    setError(null);
    setStatus(null);
    try {
      const text = await file.text();
      const payload = parseBackupJson(text);
      await onImport(payload.papers, payload.sessions);
      setStatus(
        `Restored ${payload.papers.length} paper(s) and ${payload.sessions.length} attempt(s) locally!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse backup file.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-3.5 text-white">
          <h2 className="text-base font-bold">Local Backup &amp; Restore (JSON)</h2>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-white/15">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-sm text-slate-700">
          <p className="text-xs text-slate-600">
            All ExamHall CBT data stays 100% inside your browser IndexedDB. Use JSON backup to move
            your papers and test history across devices.
          </p>

          <button
            type="button"
            onClick={handleExport}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-700 py-2.5 text-sm font-bold text-white shadow hover:bg-indigo-800"
          >
            <Download className="h-4 w-4" />
            Export Backup JSON ({customPapers.length} papers, {sessions.length} attempts)
          </button>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-7 text-center transition hover:border-indigo-500 hover:bg-indigo-50/40">
            <Upload className="mb-1.5 h-6 w-6 text-indigo-700" />
            <span className="text-sm font-bold text-slate-900">Restore from Backup JSON</span>
            <span className="mt-0.5 text-xs text-slate-500">
              Merges papers and attempts into local storage
            </span>
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportFile(f);
              }}
            />
          </label>

          {status && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
              {status}
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
