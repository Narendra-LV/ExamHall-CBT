import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { CorrectAnswer, ExamPaper, ExamSection, ExamSkin, ExamType, PdfCropMeta, Question } from '../types/exam';
import { applyAnswerKeyToQuestions, detectAnswerKeyPage, parseAnswerKeyText } from './answerKeyParser';
import {
  computeQuestionCrops,
  groupItemsIntoLines,
  detectColumnLayout,
  normalizePdfJsItems,
  type PageTextInput,
} from './pdfCropper';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfProcessOptions {
  title: string;
  examType: ExamType;
  skin: ExamSkin;
  durationMinutes: number;
  positiveMarks: number;
  negativeMarks: number;
  region?: string;
  language?: string;
  autoDetectAnswerKey: boolean;
  skipHeaderFooter: boolean;
  onProgress?: (progress: PdfProcessProgress) => void;
}

export interface PdfProcessProgress {
  stage: 'loading' | 'analyzing' | 'rendering' | 'done';
  currentPage: number;
  totalPages: number;
  questionsFound: number;
  message: string;
}

export interface PdfProcessResult {
  paper: ExamPaper;
  pdfBytes: ArrayBuffer;
  dominantLayout: 1 | 2;
  scannedPagesCount: number;
  detectedAnswerKeyCount: number;
  detectedAnswerKeyPages: number[];
}

function encodeCanvasToDataUrl(canvas: HTMLCanvasElement): string {
  // Prefer compact WebP (~40-60% smaller than PNG in IndexedDB); fall back to PNG if unsupported
  try {
    const webp = canvas.toDataURL('image/webp', 0.82);
    if (webp.startsWith('data:image/webp')) return webp;
  } catch {
    // ignore fallback
  }
  return canvas.toDataURL('image/png');
}

/**
 * Computes responsive render scale so mobile devices don't exceed ~1600px width (preventing OOM crashes).
 */
function getSafeRenderScale(pageWidth: number): number {
  const targetMaxWidth = 1600;
  const preferredScale = 1.8;
  if (pageWidth * preferredScale > targetMaxWidth) {
    return Math.max(1.0, targetMaxWidth / pageWidth);
  }
  return preferredScale;
}

/**
 * Crops a normalized rectangle out of a rendered page canvas.
 */
function cropCanvasRegion(
  sourceCanvas: HTMLCanvasElement,
  meta: PdfCropMeta,
): HTMLCanvasElement {
  const sx = Math.max(0, Math.floor(meta.xStart * sourceCanvas.width));
  const sy = Math.max(0, Math.floor(meta.yStart * sourceCanvas.height));
  const sw = Math.max(10, Math.min(sourceCanvas.width - sx, Math.ceil((meta.xEnd - meta.xStart) * sourceCanvas.width)));
  const sh = Math.max(10, Math.min(sourceCanvas.height - sy, Math.ceil((meta.yEnd - meta.yStart) * sourceCanvas.height)));

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  return out;
}

/**
 * Vertically stacks multiple cropped canvases (e.g. a question wrapping across columns/pages or merged cards).
 */
function stackCanvasesVertically(canvases: HTMLCanvasElement[]): string {
  if (canvases.length === 1) {
    const url = encodeCanvasToDataUrl(canvases[0]);
    canvases[0].width = 0;
    canvases[0].height = 0;
    return url;
  }
  const maxW = Math.max(...canvases.map((c) => c.width));
  const gap = 8;
  const totalH = canvases.reduce((sum, c) => sum + c.height, 0) + gap * (canvases.length - 1);

  const merged = document.createElement('canvas');
  merged.width = maxW;
  merged.height = totalH;
  const ctx = merged.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, maxW, totalH);
    let y = 0;
    for (const c of canvases) {
      ctx.drawImage(c, 0, y);
      y += c.height + gap;
      c.width = 0;
      c.height = 0;
    }
  }
  const url = encodeCanvasToDataUrl(merged);
  merged.width = 0;
  merged.height = 0;
  return url;
}

/**
 * Lightweight scanned-page fallback: finds broad horizontal white bands to auto-slice stacked questions.
 */
function detectScannedPageBands(canvas: HTMLCanvasElement, minBandGapPx = 28): Array<{ yStart: number; yEnd: number }> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return [{ yStart: 0.03, yEnd: 0.97 }];

  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h).data;

  // Row ink density check (sample every 4th pixel for speed)
  const rowHasInk = new Uint8Array(h);
  for (let y = 0; y < h; y += 1) {
    let dark = 0;
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x += 4) {
      const i = rowOffset + x * 4;
      const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
      if (lum < 215) dark += 1;
    }
    if (dark >= Math.max(3, Math.floor(w / 400))) {
      rowHasInk[y] = 1;
    }
  }

  const segments: Array<{ yStart: number; yEnd: number }> = [];
  let inContent = false;
  let startY = 0;
  let whiteRun = 0;

  for (let y = Math.floor(h * 0.03); y < Math.floor(h * 0.97); y += 1) {
    if (rowHasInk[y]) {
      if (!inContent) {
        startY = y;
        inContent = true;
      }
      whiteRun = 0;
    } else if (inContent) {
      whiteRun += 1;
      if (whiteRun >= minBandGapPx) {
        const endY = y - whiteRun;
        if (endY - startY >= Math.floor(h * 0.06)) {
          segments.push({
            yStart: Math.max(0, (startY - 8) / h),
            yEnd: Math.min(1, (endY + 8) / h),
          });
        }
        inContent = false;
      }
    }
  }

  if (inContent && h * 0.97 - startY >= h * 0.06) {
    segments.push({
      yStart: Math.max(0, (startY - 8) / h),
      yEnd: Math.min(1, Math.min(h - 1, h * 0.97) / h),
    });
  }

  // Only accept auto-bands if it looks reasonable (2..12 bands); otherwise keep whole page
  if (segments.length >= 2 && segments.length <= 12) {
    return segments;
  }
  return [{ yStart: 0.03, yEnd: 0.97 }];
}

/**
 * Main client-side PDF processor:
 * 1) Extracts text coordinates per page & detects trailing answer key pages.
 * 2) Runs smart 1-col / 2-col column-aware question anchor detection.
 * 3) Renders each page sequentially one-at-a-time, immediately disposing canvases to avoid mobile OOM.
 */
export async function processPdfToExamPaper(
  file: File,
  options: PdfProcessOptions,
): Promise<PdfProcessResult> {
  const originalBuffer = await file.arrayBuffer();
  // Clone bytes because pdf.js transfers/detaches buffers in worker mode
  const pdfJsBytes = originalBuffer.slice(0);
  const storedBytes = originalBuffer.slice(0);

  options.onProgress?.({
    stage: 'loading',
    currentPage: 0,
    totalPages: 0,
    questionsFound: 0,
    message: 'Opening PDF securely in browser memory...',
  });

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfJsBytes) });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;

  // Step 1: Extract text coordinates from every page sequentially
  const pagesData: PageTextInput[] = [];
  const answerKeyMap: Record<number, CorrectAnswer> = {};
  const detectedAnswerKeyPages: number[] = [];

  for (let p = 1; p <= totalPages; p += 1) {
    options.onProgress?.({
      stage: 'analyzing',
      currentPage: p,
      totalPages,
      questionsFound: 0,
      message: `Analyzing layout on page ${p} of ${totalPages}...`,
    });

    const page = await pdfDoc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const items = normalizePdfJsItems(
      textContent.items as Array<{ str?: string; transform?: number[]; width?: number; height?: number }>,
      vp.width,
      vp.height,
    );
    pagesData.push({
      pageNumber: p,
      pageWidth: vp.width,
      pageHeight: vp.height,
      items,
    });
    page.cleanup();
  }

  // Detect trailing answer key pages (up to last 3 pages)
  if (options.autoDetectAnswerKey && totalPages >= 2) {
    const startCheck = Math.max(1, totalPages - 2);
    for (let p = totalPages; p >= startCheck; p -= 1) {
      const pData = pagesData[p - 1];
      const layout = detectColumnLayout(pData.items);
      const lines = groupItemsIntoLines(pData.items, p, layout).map((l) => l.text);
      const check = detectAnswerKeyPage(lines);
      if (check.isAnswerKey) {
        detectedAnswerKeyPages.unshift(p);
        const parsed = parseAnswerKeyText(lines.join('\n'));
        Object.assign(answerKeyMap, parsed.map);
      } else {
        break;
      }
    }
  }

  const excludeLastPages =
    detectedAnswerKeyPages.length > 0 && detectedAnswerKeyPages.length < totalPages
      ? detectedAnswerKeyPages.length
      : 0;

  const analysis = computeQuestionCrops(pagesData, {
    skipHeaderFooter: options.skipHeaderFooter,
    excludeLastPages,
  });

  // Group crops by primary & continuation page so we only render each PDF page ONCE sequentially!
  const cropsByPage = new Map<number, Array<{ cropIdx: number; meta: PdfCropMeta; isPrimary: boolean }>>();
  for (let i = 0; i < analysis.crops.length; i += 1) {
    const crop = analysis.crops[i];
    const pushSlice = (meta: PdfCropMeta, isPrimary: boolean) => {
      const list = cropsByPage.get(meta.pageNumber) ?? [];
      list.push({ cropIdx: i, meta, isPrimary });
      cropsByPage.set(meta.pageNumber, list);
    };
    pushSlice(crop.meta, true);
    if (crop.continuationSlices) {
      for (const s of crop.continuationSlices) pushSlice(s, false);
    }
  }

  const sliceDataUrls = new Map<number, HTMLCanvasElement[]>();
  const scannedExpandedQuestions: Question[] = [];
  const sectionOrder: string[] = [];
  const sectionIdMap = new Map<string, string>();

  const ensureSectionId = (label?: string): string => {
    const clean = label?.trim() || 'General';
    if (!sectionIdMap.has(clean)) {
      const id = `sec-${sectionOrder.length + 1}-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      sectionIdMap.set(clean, id);
      sectionOrder.push(clean);
    }
    return sectionIdMap.get(clean)!;
  };

  // Step 2: Render each active page sequentially & immediately dispose canvas
  const maxActivePage = totalPages - excludeLastPages;
  for (let p = 1; p <= maxActivePage; p += 1) {
    const entries = cropsByPage.get(p);
    if (!entries || entries.length === 0) continue;

    options.onProgress?.({
      stage: 'rendering',
      currentPage: p,
      totalPages: maxActivePage,
      questionsFound: analysis.crops.length + scannedExpandedQuestions.length,
      message: `Cropping questions from page ${p} of ${maxActivePage}...`,
    });

    const page = await pdfDoc.getPage(p);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = getSafeRenderScale(baseVp.width);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    }

    const isScanned = analysis.scannedPages.includes(p);
    if (isScanned) {
      const bands = detectScannedPageBands(canvas);
      const secId = ensureSectionId(analysis.crops[entries[0].cropIdx]?.detectedSection);
      for (const band of bands) {
        const meta: PdfCropMeta = {
          pageNumber: p,
          column: 0,
          xStart: 0.02,
          xEnd: 0.98,
          yStart: Number(band.yStart.toFixed(4)),
          yEnd: Number(band.yEnd.toFixed(4)),
          pageWidth: baseVp.width,
          pageHeight: baseVp.height,
          isScannedFallback: true,
        };
        const subCanvas = cropCanvasRegion(canvas, meta);
        const imgUrl = encodeCanvasToDataUrl(subCanvas);
        subCanvas.width = 0;
        subCanvas.height = 0;

        scannedExpandedQuestions.push({
          id: `pdf-q-${Date.now()}-${p}-${scannedExpandedQuestions.length + 1}`,
          number: 0, // renumbered sequentially below
          sectionId: secId,
          type: 'MCQ',
          imageDataUrl: imgUrl,
          pdfMeta: meta,
          options: [
            { id: 'A', text: 'Option A' },
            { id: 'B', text: 'Option B' },
            { id: 'C', text: 'Option C' },
            { id: 'D', text: 'Option D' },
          ],
          marks: options.positiveMarks,
          negativeMarks: options.negativeMarks,
        });
      }
    } else {
      for (const entry of entries) {
        const subCanvas = cropCanvasRegion(canvas, entry.meta);
        const existing = sliceDataUrls.get(entry.cropIdx) ?? [];
        existing.push(subCanvas);
        sliceDataUrls.set(entry.cropIdx, existing);
      }
    }

    // Immediate memory disposal for mobile safety
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
  }

  // Build final Question objects in reading order
  const questions: Question[] = [];
  const baseTime = Date.now();

  if (analysis.scannedPages.length === maxActivePage && scannedExpandedQuestions.length > 0) {
    questions.push(...scannedExpandedQuestions);
  } else {
    for (let i = 0; i < analysis.crops.length; i += 1) {
      const crop = analysis.crops[i];
      if (crop.isScannedFallback) {
        const matchingScanned = scannedExpandedQuestions.filter((q) => q.pdfMeta?.pageNumber === crop.meta.pageNumber);
        questions.push(...matchingScanned);
        continue;
      }
      const canvases = sliceDataUrls.get(i);
      if (!canvases || canvases.length === 0) continue;
      const imageDataUrl = stackCanvasesVertically(canvases);
      sliceDataUrls.delete(i);

      const secId = ensureSectionId(crop.detectedSection);
      questions.push({
        id: `pdf-q-${baseTime}-${i + 1}`,
        number: crop.questionNumber || i + 1,
        sectionId: secId,
        type: 'MCQ',
        imageDataUrl,
        pdfMeta: crop.meta,
        options: [
          { id: 'A', text: 'Option A' },
          { id: 'B', text: 'Option B' },
          { id: 'C', text: 'Option C' },
          { id: 'D', text: 'Option D' },
        ],
        marks: options.positiveMarks,
        negativeMarks: options.negativeMarks,
      });
    }
  }

  // Renumber cleanly if duplicates or gaps exist (prefer sequential 1..N when scanned or ambiguous)
  const seenNums = new Set<number>();
  let needsSequential = false;
  for (const q of questions) {
    if (q.number <= 0 || seenNums.has(q.number)) {
      needsSequential = true;
      break;
    }
    seenNums.add(q.number);
  }
  const finalQuestions = needsSequential
    ? questions.map((q, idx) => ({ ...q, number: idx + 1 }))
    : questions;

  // Apply detected answer key if found
  const keyedQuestions =
    Object.keys(answerKeyMap).length > 0
      ? applyAnswerKeyToQuestions(finalQuestions, answerKeyMap)
      : finalQuestions;

  const sections: ExamSection[] =
    sectionOrder.length > 0
      ? sectionOrder.map((name) => ({
          id: sectionIdMap.get(name)!,
          name,
          defaultMarks: options.positiveMarks,
          defaultNegative: options.negativeMarks,
        }))
      : [
          {
            id: 'sec-1-general',
            name: 'General',
            defaultMarks: options.positiveMarks,
            defaultNegative: options.negativeMarks,
          },
        ];

  await pdfDoc.destroy();

  const paper: ExamPaper = {
    id: `pdf-paper-${baseTime}`,
    title: options.title.trim() || file.name.replace(/\.pdf$/i, ''),
    subtitle: `Local PDF • ${totalPages} page${totalPages === 1 ? '' : 's'} • ${analysis.dominantLayout}-col layout`,
    examType: options.examType,
    defaultSkin: options.skin,
    durationMinutes: options.durationMinutes,
    sections,
    questions: keyedQuestions,
    source: 'pdf',
    createdAt: baseTime,
    metadata: {
      region: options.region || 'National',
      language: options.language || 'English',
      totalMarks: keyedQuestions.reduce((acc, q) => acc + q.marks, 0),
    },
  };

  options.onProgress?.({
    stage: 'done',
    currentPage: maxActivePage,
    totalPages: maxActivePage,
    questionsFound: keyedQuestions.length,
    message: `Extracted ${keyedQuestions.length} question cards.`,
  });

  return {
    paper,
    pdfBytes: storedBytes,
    dominantLayout: analysis.dominantLayout,
    scannedPagesCount: analysis.scannedPages.length,
    detectedAnswerKeyCount: Object.keys(answerKeyMap).length,
    detectedAnswerKeyPages,
  };
}

/**
 * Re-crops a single question card from stored PDF bytes (used by Quick Crop Review bounds slider).
 */
export async function reCropQuestionFromPdfBytes(
  pdfBytes: ArrayBuffer,
  meta: PdfCropMeta,
): Promise<string> {
  const copy = pdfBytes.slice(0);
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(copy) });
  const pdfDoc = await loadingTask.promise;
  try {
    const page = await pdfDoc.getPage(meta.pageNumber);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = getSafeRenderScale(baseVp.width);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    }

    const cropped = cropCanvasRegion(canvas, meta);
    const url = encodeCanvasToDataUrl(cropped);
    cropped.width = 0;
    cropped.height = 0;
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
    return url;
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * Merges two image data URLs vertically (works even without raw PDF bytes).
 */
export async function mergeTwoQuestionImages(firstUrl: string, secondUrl: string): Promise<string> {
  const load = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });

  const [img1, img2] = await Promise.all([load(firstUrl), load(secondUrl)]);
  const maxW = Math.max(img1.width, img2.width);
  const gap = 10;
  const canvas = document.createElement('canvas');
  canvas.width = maxW;
  canvas.height = img1.height + img2.height + gap;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img1, 0, 0);
    ctx.drawImage(img2, 0, img1.height + gap);
  }
  const url = encodeCanvasToDataUrl(canvas);
  canvas.width = 0;
  canvas.height = 0;
  return url;
}

/**
 * Splits a single image data URL vertically at a normalized ratio [0.15..0.85].
 */
export async function splitQuestionImage(imageUrl: string, ratio = 0.5): Promise<[string, string]> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = imageUrl;
  });

  const clamped = Math.max(0.15, Math.min(0.85, ratio));
  const splitY = Math.round(img.height * clamped);

  const slice = (sy: number, sh: number) => {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = Math.max(10, sh);
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, c.width, c.height);
    }
    const url = encodeCanvasToDataUrl(c);
    c.width = 0;
    c.height = 0;
    return url;
  };

  return [slice(0, splitY), slice(splitY, img.height - splitY)];
}
