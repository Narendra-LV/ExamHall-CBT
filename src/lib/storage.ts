import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ExamPaper, ExamSession } from '../types/exam';

interface ExamHallDB extends DBSchema {
  papers: {
    key: string;
    value: ExamPaper;
  };
  sessions: {
    key: string;
    value: ExamSession;
    indexes: { 'by-paperId': string };
  };
  pdfBlobs: {
    key: string;
    value: { paperId: string; bytes: ArrayBuffer; updatedAt: number };
  };
  preferences: {
    key: string;
    value: { key: string; value: unknown };
  };
}

const DB_NAME = 'examhall-cbt-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<ExamHallDB>> | null = null;
const memoryPapers = new Map<string, ExamPaper>();
const memorySessions = new Map<string, ExamSession>();
const memoryPdfBlobs = new Map<string, ArrayBuffer>();
const memoryPrefs = new Map<string, unknown>();

async function getDb(): Promise<IDBPDatabase<ExamHallDB> | null> {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB<ExamHallDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('papers')) {
          db.createObjectStore('papers', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('sessions')) {
          const store = db.createObjectStore('sessions', { keyPath: 'id' });
          store.createIndex('by-paperId', 'paperId');
        }
        if (!db.objectStoreNames.contains('pdfBlobs')) {
          db.createObjectStore('pdfBlobs', { keyPath: 'paperId' });
        }
        if (!db.objectStoreNames.contains('preferences')) {
          db.createObjectStore('preferences', { keyPath: 'key' });
        }
      },
    }).catch(() => null) as Promise<IDBPDatabase<ExamHallDB>>;
  }
  return dbPromise;
}

export async function savePaper(paper: ExamPaper): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryPapers.set(paper.id, paper);
    return;
  }
  await db.put('papers', paper);
}

export async function getPaper(paperId: string): Promise<ExamPaper | undefined> {
  const db = await getDb();
  if (!db) return memoryPapers.get(paperId);
  return db.get('papers', paperId);
}

export async function getAllCustomPapers(): Promise<ExamPaper[]> {
  const db = await getDb();
  const list = db ? await db.getAll('papers') : Array.from(memoryPapers.values());
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deletePaper(paperId: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryPapers.delete(paperId);
    memoryPdfBlobs.delete(paperId);
    return;
  }
  await db.delete('papers', paperId);
  await db.delete('pdfBlobs', paperId);
}

export async function savePdfBlob(paperId: string, bytes: ArrayBuffer): Promise<void> {
  // Guard against overly huge blobs (> 60 MB) filling mobile storage quotas
  if (bytes.byteLength > 60 * 1024 * 1024) return;
  const db = await getDb();
  if (!db) {
    memoryPdfBlobs.set(paperId, bytes);
    return;
  }
  await db.put('pdfBlobs', { paperId, bytes, updatedAt: Date.now() });
}

export async function getPdfBlob(paperId: string): Promise<ArrayBuffer | undefined> {
  const db = await getDb();
  if (!db) return memoryPdfBlobs.get(paperId);
  const rec = await db.get('pdfBlobs', paperId);
  return rec?.bytes;
}

export async function saveSession(session: ExamSession): Promise<void> {
  const db = await getDb();
  if (!db) {
    memorySessions.set(session.id, session);
    return;
  }
  await db.put('sessions', session);
}

export async function getSession(sessionId: string): Promise<ExamSession | undefined> {
  const db = await getDb();
  if (!db) return memorySessions.get(sessionId);
  return db.get('sessions', sessionId);
}

export async function getAllSessions(): Promise<ExamSession[]> {
  const db = await getDb();
  const list = db ? await db.getAll('sessions') : Array.from(memorySessions.values());
  return list.sort((a, b) => b.lastUpdatedAt - a.lastUpdatedAt);
}

export async function getLatestActiveSession(): Promise<ExamSession | undefined> {
  const sessions = await getAllSessions();
  return sessions.find((s) => !s.isSubmitted);
}

export async function deleteSession(sessionId: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    memorySessions.delete(sessionId);
    return;
  }
  await db.delete('sessions', sessionId);
}

export async function setPreference<T>(key: string, value: T): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryPrefs.set(key, value);
    return;
  }
  await db.put('preferences', { key, value });
}

export async function getPreference<T>(key: string): Promise<T | undefined> {
  const db = await getDb();
  if (!db) return memoryPrefs.get(key) as T | undefined;
  const rec = await db.get('preferences', key);
  return rec?.value as T | undefined;
}

export async function importPapersAndSessions(
  papers: ExamPaper[],
  sessions: ExamSession[],
): Promise<void> {
  for (const p of papers) {
    await savePaper(p);
  }
  for (const s of sessions) {
    await saveSession(s);
  }
}

export async function clearAllLocalData(): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryPapers.clear();
    memorySessions.clear();
    memoryPdfBlobs.clear();
    memoryPrefs.clear();
    return;
  }
  await db.clear('papers');
  await db.clear('sessions');
  await db.clear('pdfBlobs');
  await db.clear('preferences');
}
