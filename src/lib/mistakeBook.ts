import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { AttemptAnalytics, ExamPaper, ExamSession, Question, QuestionEvaluation } from '../types/exam';
import { formatMarks, formatTimeShort } from './scoring';

export type MistakeFilterMode =
  | 'wrong_and_skipped'
  | 'wrong_only'
  | 'skipped_only'
  | 'marked'
  | 'slow_wrong'
  | 'fast_wrong';

export interface MistakeBookItem {
  question: Question;
  evaluation: QuestionEvaluation;
  sectionName: string;
}

export function filterMistakeQuestions(
  paper: ExamPaper,
  analytics: AttemptAnalytics,
  mode: MistakeFilterMode = 'wrong_and_skipped',
  sectionId = 'all',
): MistakeBookItem[] {
  const secMap = new Map(paper.sections.map((s) => [s.id, s.name]));
  const evalMap = new Map(analytics.evaluations.map((e) => [e.questionId, e]));

  const items: MistakeBookItem[] = [];
  for (const q of paper.questions) {
    if (sectionId !== 'all' && q.sectionId !== sectionId) continue;
    const ev = evalMap.get(q.id);
    if (!ev) continue;

    let include = false;
    switch (mode) {
      case 'wrong_and_skipped':
        include = ev.outcome === 'wrong' || ev.outcome === 'skipped';
        break;
      case 'wrong_only':
        include = ev.outcome === 'wrong';
        break;
      case 'skipped_only':
        include = ev.outcome === 'skipped';
        break;
      case 'marked':
        include = ev.status === 'marked_review' || ev.status === 'answered_marked';
        break;
      case 'slow_wrong':
        include = ev.timeCategory === 'slow_wrong';
        break;
      case 'fast_wrong':
        include = ev.timeCategory === 'fast_wrong';
        break;
    }

    if (include) {
      items.push({
        question: q,
        evaluation: ev,
        sectionName: secMap.get(q.sectionId) ?? q.sectionId,
      });
    }
  }
  return items;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeTsvField(text: string): string {
  return text.replace(/\r?\n/g, '<br>').replace(/\t/g, '  ');
}

function escapeCsvField(text: string): string {
  const clean = text.replace(/\r?\n/g, ' | ');
  if (clean.includes(',') || clean.includes('"')) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

/**
 * Generates an Anki-importable TSV file (Front \t Back \t Tags).
 * Supports HTML formatting for clean review inside Anki.
 */
export function generateAnkiTsv(paper: ExamPaper, items: MistakeBookItem[]): string {
  const rows: string[] = [];
  for (const { question, evaluation, sectionName } of items) {
    const frontParts: string[] = [
      `<b>[${escapeHtml(paper.title)} • Q${question.number} (${escapeHtml(sectionName)})]</b>`,
    ];
    if (question.text) {
      frontParts.push(escapeHtml(question.text));
    } else if (question.imageDataUrl) {
      frontParts.push(`<i>(PDF question card Q${question.number} — see Mistake Book PDF for diagram/image)</i>`);
    }
    if (question.codeBlock) {
      frontParts.push(`<pre>${escapeHtml(question.codeBlock)}</pre>`);
    }
    if (question.options && question.options.length > 0 && question.text) {
      const optHtml = question.options.map((o) => `(${o.id}) ${escapeHtml(o.text)}`).join('<br>');
      frontParts.push(optHtml);
    }

    const backParts: string[] = [
      `<b>Correct Answer:</b> ${escapeHtml(evaluation.correctAnswerDisplay)}`,
      `<b>Your Answer:</b> ${escapeHtml(evaluation.userAnswerDisplay)} (${evaluation.outcome.toUpperCase()}, ${formatMarks(evaluation.awardedMarks)} marks, ${formatTimeShort(evaluation.timeSpentSeconds)})`,
    ];
    if (evaluation.timeCategory === 'slow_wrong') {
      backParts.push(`<b>Flag:</b> Slow & Wrong (Time Trap)`);
    } else if (evaluation.timeCategory === 'fast_wrong') {
      backParts.push(`<b>Flag:</b> Fast & Wrong (Silly Mistake)`);
    }
    if (question.explanation) {
      backParts.push(`<b>Explanation:</b> ${escapeHtml(question.explanation)}`);
    }

    const safeTag = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const tags = [
      'examhall',
      safeTag(paper.examType),
      safeTag(sectionName),
      evaluation.outcome,
      evaluation.timeCategory === 'slow_wrong' ? 'time_trap' : '',
      evaluation.timeCategory === 'fast_wrong' ? 'silly_mistake' : '',
    ]
      .filter(Boolean)
      .join(' ');

    rows.push(`${escapeTsvField(frontParts.join('<br><br>'))}\t${escapeTsvField(backParts.join('<br>'))}\t${tags}`);
  }
  return rows.join('\n');
}

export function generateMistakeCsv(paper: ExamPaper, items: MistakeBookItem[]): string {
  const header = [
    'Paper',
    'Question #',
    'Section',
    'Type',
    'Outcome',
    'Time Flag',
    'Time Spent (s)',
    'Marks Awarded',
    'Your Answer',
    'Correct Answer',
    'Question Text',
    'Explanation',
  ].join(',');

  const lines = items.map(({ question, evaluation, sectionName }) =>
    [
      paper.title,
      String(question.number),
      sectionName,
      question.type,
      evaluation.outcome,
      evaluation.timeCategory,
      String(evaluation.timeSpentSeconds),
      formatMarks(evaluation.awardedMarks),
      evaluation.userAnswerDisplay,
      evaluation.correctAnswerDisplay,
      question.text ?? `[PDF Question Image Q${question.number}]`,
      question.explanation ?? '',
    ]
      .map(escapeCsvField)
      .join(','),
  );

  return [header, ...lines].join('\n');
}

/**
 * Generates a self-contained printable HTML document preserving Unicode (Hindi/Math)
 * and embedded WebP/PNG PDF question card images.
 */
export function generateMistakeBookHtml(
  paper: ExamPaper,
  session: ExamSession,
  analytics: AttemptAnalytics,
  items: MistakeBookItem[],
  heading = 'Mistake Book',
): string {
  const dateStr = new Date(session.submittedAt ?? Date.now()).toLocaleString();
  const cardsHtml = items
    .map(({ question, evaluation, sectionName }) => {
      const badgeColor =
        evaluation.outcome === 'wrong'
          ? '#fee2e2;color:#991b1b;border-color:#fca5a5'
          : evaluation.outcome === 'skipped'
            ? '#f1f5f9;color:#334155;border-color:#cbd5e1'
            : '#dcfce7;color:#166534;border-color:#86efac';
      const flagHtml =
        evaluation.timeCategory === 'slow_wrong'
          ? `<span class="badge" style="background:#fef3c7;color:#92400e;border-color:#fcd34d;">Slow &amp; Wrong (Trap)</span>`
          : evaluation.timeCategory === 'fast_wrong'
            ? `<span class="badge" style="background:#ffe4e6;color:#9f1239;border-color:#fda4af;">Fast &amp; Wrong (Silly)</span>`
            : '';

      return `
      <article class="card">
        <div class="card-head">
          <div>
            <strong>Q${question.number}</strong>
            <span class="meta">• ${escapeHtml(sectionName)} • ${question.type} • ${formatTimeShort(evaluation.timeSpentSeconds)}</span>
          </div>
          <div class="badges">
            ${flagHtml}
            <span class="badge" style="background:${badgeColor};">${evaluation.outcome.toUpperCase()} (${formatMarks(evaluation.awardedMarks)} / ${formatMarks(evaluation.maxMarks)})</span>
          </div>
        </div>
        ${question.text ? `<p class="q-text">${escapeHtml(question.text).replace(/\n/g, '<br>')}</p>` : ''}
        ${question.codeBlock ? `<pre class="code">${escapeHtml(question.codeBlock)}</pre>` : ''}
        ${question.imageDataUrl ? `<div class="img-wrap"><img src="${question.imageDataUrl}" alt="Question ${question.number}" /></div>` : ''}
        ${
          question.options && question.options.length > 0 && question.text
            ? `<ul class="opts">${question.options
                .map((o) => `<li><strong>(${escapeHtml(o.id)})</strong> ${escapeHtml(o.text)}</li>`)
                .join('')}</ul>`
            : ''
        }
        <div class="ans-bar">
          <span>Your Answer: <strong>${escapeHtml(evaluation.userAnswerDisplay)}</strong></span>
          <span>Correct Answer: <strong style="color:#15803d;">${escapeHtml(evaluation.correctAnswerDisplay)}</strong></span>
        </div>
        ${question.explanation ? `<div class="expl"><strong>Solution:</strong> ${escapeHtml(question.explanation).replace(/\n/g, '<br>')}</div>` : ''}
        <div class="notes-box">My Notes:</div>
      </article>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(paper.title)} — ${escapeHtml(heading)}</title>
<style>
  @page { margin: 14mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif; color: #0f172a; margin: 0; padding: 20px; background: #fff; line-height: 1.45; }
  header { border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
  h1 { margin: 0; font-size: 22px; color: #1e3a8a; }
  .sub { font-size: 12px; color: #475569; margin-top: 4px; }
  .stats { display: flex; gap: 16px; font-size: 12px; }
  .stat { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 14px; break-inside: avoid; page-break-inside: avoid; }
  .card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 8px; }
  .meta { font-size: 12px; color: #475569; margin-left: 4px; }
  .badges { display: flex; gap: 6px; flex-wrap: wrap; }
  .badge { font-size: 11px; font-weight: 700; border: 1px solid transparent; padding: 2px 7px; border-radius: 999px; }
  .q-text { margin: 6px 0 8px; font-size: 14px; }
  .code { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 8px; border-radius: 6px; font-size: 12px; overflow-x: auto; }
  .img-wrap img { max-width: 100%; height: auto; border: 1px solid #e2e8f0; border-radius: 4px; margin: 6px 0; }
  .opts { list-style: none; padding: 0; margin: 6px 0 10px; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; font-size: 13px; }
  .ans-bar { display: flex; gap: 20px; font-size: 13px; background: #f8fafc; padding: 6px 10px; border-radius: 6px; margin-top: 8px; }
  .expl { margin-top: 8px; font-size: 12.5px; color: #1e293b; background: #eff6ff; border-left: 3px solid #2563eb; padding: 6px 10px; border-radius: 0 4px 4px 0; }
  .notes-box { margin-top: 8px; border-top: 1px dashed #cbd5e1; padding-top: 6px; min-height: 28px; font-size: 11px; color: #94a3b8; }
  .print-btn { background: #1e3a8a; color: #fff; border: 0; padding: 8px 14px; border-radius: 6px; font-weight: 600; cursor: pointer; margin-bottom: 14px; }
  @media print { .print-btn { display: none; } body { padding: 0; } }
</style>
</head>
<body>
  <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  <header>
    <div>
      <h1>${escapeHtml(paper.title)} — ${escapeHtml(heading)}</h1>
      <div class="sub">Attempted ${escapeHtml(dateStr)} • ${items.length} question${items.length === 1 ? '' : 's'} included • Generated locally by ExamHall CBT</div>
    </div>
    <div class="stats">
      <div class="stat">Score: <strong>${formatMarks(analytics.totalScore)} / ${formatMarks(analytics.maxScore)}</strong></div>
      <div class="stat">Accuracy: <strong>${analytics.accuracyPercent}%</strong></div>
      <div class="stat">Wrong: <strong>${analytics.wrong}</strong> • Skipped: <strong>${analytics.skipped}</strong></div>
    </div>
  </header>
  ${cardsHtml || '<p>No questions match this Mistake Book filter. Great job!</p>'}
</body>
</html>`;
}

async function dataUrlToPngBytes(dataUrl: string): Promise<Uint8Array> {
  if (dataUrl.startsWith('data:image/png;base64,')) {
    const bin = atob(dataUrl.slice('data:image/png;base64,'.length));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  // Convert WebP or other raster format to PNG via offscreen canvas for pdf-lib compatibility
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
  }
  const pngUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  const bin = atob(pngUrl.slice('data:image/png;base64,'.length));
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
  return arr;
}

function sanitizePdfText(text: string): string {
  // Standard Helvetica font in pdf-lib only encodes WinAnsi characters
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function wrapText(text: string, maxChars: number): string[] {
  const result: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/\s+/);
    let line = '';
    for (const w of words) {
      if ((line + ' ' + w).trim().length <= maxChars) {
        line = (line + ' ' + w).trim();
      } else {
        if (line) result.push(line);
        line = w;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

/**
 * Generates a real downloadable Mistake Book PDF entirely client-side using pdf-lib.
 */
export async function buildMistakeBookPdf(
  paper: ExamPaper,
  analytics: AttemptAnalytics,
  items: MistakeBookItem[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595.28; // A4 width
  const pageH = 841.89; // A4 height
  const margin = 40;
  const contentW = pageW - margin * 2;

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
  };

  // Header
  page.drawText(sanitizePdfText(`${paper.title} - Mistake Book`), {
    x: margin,
    y: y - 16,
    size: 16,
    font: bold,
    color: rgb(0.118, 0.227, 0.541),
  });
  y -= 30;
  page.drawText(
    sanitizePdfText(
      `Score: ${formatMarks(analytics.totalScore)} / ${formatMarks(analytics.maxScore)}  |  Accuracy: ${analytics.accuracyPercent}%  |  Wrong: ${analytics.wrong}  |  Skipped: ${analytics.skipped}  |  Cards: ${items.length}`,
    ),
    { x: margin, y, size: 9.5, font, color: rgb(0.28, 0.33, 0.41) },
  );
  y -= 10;
  page.drawLine({
    start: { x: margin, y },
    end: { x: pageW - margin, y },
    thickness: 1.2,
    color: rgb(0.118, 0.227, 0.541),
  });
  y -= 18;

  for (const { question, evaluation, sectionName } of items) {
    ensureSpace(120);
    const title = sanitizePdfText(
      `Q${question.number} [${sectionName}] • ${evaluation.outcome.toUpperCase()} (${formatMarks(evaluation.awardedMarks)}/${formatMarks(evaluation.maxMarks)}) • ${formatTimeShort(evaluation.timeSpentSeconds)}`,
    );
    page.drawText(title, {
      x: margin,
      y,
      size: 10.5,
      font: bold,
      color: evaluation.outcome === 'wrong' ? rgb(0.6, 0.1, 0.1) : rgb(0.2, 0.25, 0.33),
    });
    y -= 14;

    if (question.text) {
      for (const line of wrapText(sanitizePdfText(question.text), 92)) {
        ensureSpace(14);
        page.drawText(line, { x: margin, y, size: 9.5, font, color: rgb(0.06, 0.09, 0.16) });
        y -= 13;
      }
      if (question.options && question.options.length > 0) {
        for (const opt of question.options) {
          ensureSpace(13);
          page.drawText(sanitizePdfText(`  (${opt.id}) ${opt.text}`), {
            x: margin,
            y,
            size: 9,
            font,
            color: rgb(0.2, 0.25, 0.33),
          });
          y -= 12;
        }
      }
    }

    if (question.imageDataUrl) {
      try {
        const pngBytes = await dataUrlToPngBytes(question.imageDataUrl);
        const embedded = await doc.embedPng(pngBytes);
        const scale = Math.min(contentW / embedded.width, 280 / embedded.height, 1);
        const dw = embedded.width * scale;
        const dh = embedded.height * scale;
        ensureSpace(dh + 10);
        page.drawImage(embedded, { x: margin, y: y - dh, width: dw, height: dh });
        y -= dh + 8;
      } catch {
        page.drawText('(Image omitted — use Print Mistake Book for full fidelity)', {
          x: margin,
          y,
          size: 8.5,
          font,
          color: rgb(0.45, 0.5, 0.55),
        });
        y -= 12;
      }
    }

    ensureSpace(22);
    page.drawText(
      sanitizePdfText(
        `Your Answer: ${evaluation.userAnswerDisplay}   |   Correct Answer: ${evaluation.correctAnswerDisplay}`,
      ),
      { x: margin, y, size: 9, font: bold, color: rgb(0.08, 0.4, 0.2) },
    );
    y -= 13;

    if (question.explanation) {
      for (const line of wrapText(sanitizePdfText(`Solution: ${question.explanation}`), 95)) {
        ensureSpace(12);
        page.drawText(line, { x: margin, y, size: 8.5, font, color: rgb(0.22, 0.28, 0.38) });
        y -= 11;
      }
    }

    y -= 6;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageW - margin, y },
      thickness: 0.5,
      color: rgb(0.8, 0.84, 0.88),
    });
    y -= 14;
  }

  return doc.save();
}

export function triggerFileDownload(content: string | Blob | Uint8Array, filename: string, mimeType: string): void {
  const blob =
    content instanceof Blob
      ? content
      : content instanceof Uint8Array
        ? new Blob([content.slice()], { type: mimeType })
        : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  papers: ExamPaper[];
  sessions: ExamSession[];
}

export function createBackupJson(papers: ExamPaper[], sessions: ExamSession[]): string {
  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    papers,
    sessions,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(raw: string): BackupPayload {
  const parsed = JSON.parse(raw) as Partial<BackupPayload>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON backup file.');
  }
  if (!Array.isArray(parsed.papers) || !Array.isArray(parsed.sessions)) {
    throw new Error('Backup file must contain "papers" and "sessions" arrays.');
  }
  return {
    schemaVersion: 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    papers: parsed.papers,
    sessions: parsed.sessions,
  };
}
