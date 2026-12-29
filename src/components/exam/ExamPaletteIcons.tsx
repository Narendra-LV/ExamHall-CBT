import type { QuestionStatus } from '../../types/exam';
import type { PaletteCounts } from '../../lib/scoring';

export function getPaletteClass(status: QuestionStatus, isCurrent = false): string {
  const base =
    status === 'answered'
      ? 'palette-answered'
      : status === 'not_answered'
        ? 'palette-not-answered'
        : status === 'marked_review'
          ? 'palette-marked-review'
          : status === 'answered_marked'
            ? 'palette-answered-marked'
            : 'palette-not-visited';
  return `palette-shape ${base}${isCurrent ? ' palette-current' : ''}`;
}

interface PaletteLegendProps {
  counts: PaletteCounts;
  compact?: boolean;
}

export function PaletteLegend({ counts, compact = false }: PaletteLegendProps) {
  const items: Array<{ status: QuestionStatus; label: string; count: number }> = [
    { status: 'not_visited', label: 'Not Visited', count: counts.notVisited },
    { status: 'not_answered', label: 'Not Answered', count: counts.notAnswered },
    { status: 'answered', label: 'Answered', count: counts.answered },
    { status: 'marked_review', label: 'Marked for Review', count: counts.markedReview },
    {
      status: 'answered_marked',
      label: 'Answered & Marked (evaluated)',
      count: counts.answeredMarked,
    },
  ];

  return (
    <div className={`grid ${compact ? 'grid-cols-2 gap-1.5 text-[11px]' : 'grid-cols-2 gap-2 text-xs'} text-slate-700`}>
      {items.map((item, idx) => (
        <div
          key={item.status}
          className={`flex items-center gap-2 ${idx === items.length - 1 ? 'col-span-2' : ''}`}
        >
          <span className={`${getPaletteClass(item.status)} h-7 w-7 shrink-0 text-[11px]`}>
            {item.count}
          </span>
          <span className="leading-tight">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
