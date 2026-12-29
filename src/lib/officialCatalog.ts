import type { ExamPaper, OfficialCatalogEntry, OfficialCatalogIndex } from '../types/exam';

const loadedPaperCache = new Map<string, ExamPaper>();

export async function fetchOfficialCatalogIndex(): Promise<OfficialCatalogIndex> {
  try {
    const res = await fetch('./papers/index.json', { cache: 'no-cache' });
    if (!res.ok) {
      return { schemaVersion: 1, updatedAt: '', papers: [] };
    }
    const data = (await res.json()) as Partial<OfficialCatalogIndex>;
    if (!data || !Array.isArray(data.papers)) {
      return { schemaVersion: 1, updatedAt: '', papers: [] };
    }
    return {
      schemaVersion: 1,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
      papers: data.papers,
    };
  } catch {
    return { schemaVersion: 1, updatedAt: '', papers: [] };
  }
}

export async function loadOfficialPaper(entry: OfficialCatalogEntry): Promise<ExamPaper> {
  const cached = loadedPaperCache.get(entry.id);
  if (cached) return cached;

  const res = await fetch(entry.paperPath);
  if (!res.ok) {
    throw new Error(`Could not load official paper "${entry.title}" (HTTP ${res.status}).`);
  }
  const paper = (await res.json()) as ExamPaper;
  loadedPaperCache.set(entry.id, paper);
  return paper;
}

export function getCachedOfficialPaper(paperId: string): ExamPaper | undefined {
  return loadedPaperCache.get(paperId);
}
