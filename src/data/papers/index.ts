import type { ExamPaper } from '../../types/exam';
import { jeeMainPaper } from './jeeMainPaper';
import { sscCglPaper } from './sscCglPaper';
import { gateCsPaper } from './gateCsPaper';

export const BUILTIN_PAPERS: ExamPaper[] = [jeeMainPaper, sscCglPaper, gateCsPaper];

export function getBuiltinPaperById(id: string): ExamPaper | undefined {
  return BUILTIN_PAPERS.find((p) => p.id === id);
}
