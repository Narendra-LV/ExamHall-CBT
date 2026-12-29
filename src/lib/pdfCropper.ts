import type { PdfCropMeta } from '../types/exam';

export interface TextItemBox {
  str: string;
  /** Normalized left coordinate [0..1] */
  x: number;
  /** Normalized top coordinate [0..1] (0 = top of page, 1 = bottom) */
  y: number;
  /** Normalized width [0..1] */
  width: number;
  /** Normalized height [0..1] */
  height: number;
}

export interface LineBox {
  text: string;
  xStart: number;
  xEnd: number;
  yTop: number;
  yBottom: number;
  yMid: number;
  column: number; // 0 for single-col or left col, 1 for right col
  pageNumber: number;
  items: TextItemBox[];
}

export interface ColumnLayoutResult {
  columns: 1 | 2;
  /** Normalized X split coordinate [0..1] when columns === 2 */
  splitX: number;
  leftItemRatio: number;
  rightItemRatio: number;
  gutterDensity: number;
}

export interface PageTextInput {
  pageNumber: number;
  pageWidth: number;
  pageHeight: number;
  items: TextItemBox[];
}

export interface AnchorMatch {
  questionNumber: number;
  explicit: boolean;
  confidence: number;
}

export interface ComputedCrop {
  questionNumber: number;
  detectedSection?: string;
  meta: PdfCropMeta;
  /** Additional slices if a single question wraps across columns/pages */
  continuationSlices?: PdfCropMeta[];
  textPreview: string;
  isScannedFallback?: boolean;
}

/**
 * Converts raw pdfjs-dist textContent items (bottom-up transform matrix) into normalized top-down boxes.
 */
export function normalizePdfJsItems(
  rawItems: Array<{ str?: string; transform?: number[]; width?: number; height?: number }>,
  pageWidth: number,
  pageHeight: number,
): TextItemBox[] {
  if (pageWidth <= 0 || pageHeight <= 0) return [];
  const boxes: TextItemBox[] = [];

  for (const item of rawItems) {
    const str = (item.str ?? '').replace(/\s+/g, ' ');
    if (!str.trim() || !item.transform || item.transform.length < 6) continue;
    const tx = item.transform[4];
    const ty = item.transform[5];
    const scaleY = Math.hypot(item.transform[2], item.transform[3]);
    const hPx = item.height && item.height > 0 ? item.height : scaleY > 0 ? scaleY : 10;
    const wPx = item.width && item.width > 0 ? item.width : Math.max(4, str.length * hPx * 0.45);

    const x = Math.max(0, Math.min(1, tx / pageWidth));
    const width = Math.max(0.001, Math.min(1 - x, wPx / pageWidth));
    const height = Math.max(0.004, Math.min(0.15, hPx / pageHeight));
    const yBottom = 1 - ty / pageHeight;
    const y = Math.max(0, Math.min(1 - height, yBottom - height));

    boxes.push({ str, x, y, width, height });
  }

  return boxes;
}

/**
 * Detects whether a page uses a 1-column or 2-column layout via horizontal projection
 * over substantive body text (excluding top/bottom 7% margins where headers/footers span the page).
 */
export function detectColumnLayout(items: TextItemBox[]): ColumnLayoutResult {
  const bodyItems = items.filter((it) => {
    const trimmed = it.str.trim();
    if (!trimmed) return false;
    const yMid = it.y + it.height / 2;
    if (yMid < 0.07 || yMid > 0.93) return false;
    // Ignore very wide lines (e.g., full-width titles/banners/tables)
    if (it.width > 0.65) return false;
    return true;
  });

  if (bodyItems.length < 8) {
    return { columns: 1, splitX: 0.5, leftItemRatio: 0, rightItemRatio: 0, gutterDensity: 1 };
  }

  // Count how many items cross each X bin (100 bins from 0.0 to 1.0)
  const bins = new Array<number>(100).fill(0);
  let leftCount = 0;
  let rightCount = 0;

  for (const it of bodyItems) {
    const startBin = Math.max(0, Math.floor(it.x * 100));
    const endBin = Math.min(99, Math.ceil((it.x + it.width) * 100) - 1);
    for (let b = startBin; b <= endBin; b += 1) {
      bins[b] += 1;
    }
    const cx = it.x + it.width / 2;
    if (cx < 0.48) leftCount += 1;
    else if (cx > 0.52) rightCount += 1;
  }

  const leftItemRatio = leftCount / bodyItems.length;
  const rightItemRatio = rightCount / bodyItems.length;

  // Need substantive text on both halves
  if (leftItemRatio < 0.16 || rightItemRatio < 0.16) {
    return { columns: 1, splitX: 0.5, leftItemRatio, rightItemRatio, gutterDensity: 1 };
  }

  // Search for deepest gutter valley around center (38% to 62%)
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  const maxCrossingThreshold = Math.max(1, Math.floor(bodyItems.length * 0.03));

  let minBinCount = Infinity;
  let minBinIdx = 50;

  for (let b = 38; b <= 62; b += 1) {
    if (bins[b] < minBinCount) {
      minBinCount = bins[b];
      minBinIdx = b;
    }
    if (bins[b] <= maxCrossingThreshold) {
      if (curStart === -1) curStart = b;
      curLen += 1;
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  const gutterDensity = minBinCount / bodyItems.length;

  if (bestLen >= 2 && bestStart !== -1) {
    const splitX = (bestStart + bestLen / 2) / 100;
    return {
      columns: 2,
      splitX: Number(splitX.toFixed(3)),
      leftItemRatio: Number(leftItemRatio.toFixed(3)),
      rightItemRatio: Number(rightItemRatio.toFixed(3)),
      gutterDensity: Number(gutterDensity.toFixed(3)),
    };
  }

  // Secondary check: very clean minimum bin in [44..56] with zero or <= 2% crossing
  if (gutterDensity <= 0.02 && minBinIdx >= 44 && minBinIdx <= 56) {
    return {
      columns: 2,
      splitX: Number((minBinIdx / 100).toFixed(3)),
      leftItemRatio: Number(leftItemRatio.toFixed(3)),
      rightItemRatio: Number(rightItemRatio.toFixed(3)),
      gutterDensity: Number(gutterDensity.toFixed(3)),
    };
  }

  return {
    columns: 1,
    splitX: 0.5,
    leftItemRatio: Number(leftItemRatio.toFixed(3)),
    rightItemRatio: Number(rightItemRatio.toFixed(3)),
    gutterDensity: Number(gutterDensity.toFixed(3)),
  };
}

/**
 * Groups text items into sorted lines per column.
 */
export function groupItemsIntoLines(
  items: TextItemBox[],
  pageNumber: number,
  layout: ColumnLayoutResult,
): LineBox[] {
  const colBuckets: TextItemBox[][] = layout.columns === 2 ? [[], []] : [[]];

  for (const it of items) {
    if (!it.str.trim()) continue;
    if (layout.columns === 2) {
      // Wide header/footer banners spanning across the gutter are skipped in body column grouping unless needed
      const cx = it.x + it.width / 2;
      const isWideSpan = it.width > 0.55 && (it.y < 0.09 || it.y > 0.9);
      if (isWideSpan) {
        colBuckets[0].push(it);
        continue;
      }
      const col = cx < layout.splitX ? 0 : 1;
      colBuckets[col].push(it);
    } else {
      colBuckets[0].push(it);
    }
  }

  const allLines: LineBox[] = [];

  for (let col = 0; col < colBuckets.length; col += 1) {
    const sorted = [...colBuckets[col]].sort((a, b) => {
      const yDiff = a.y + a.height / 2 - (b.y + b.height / 2);
      if (Math.abs(yDiff) > Math.max(a.height, b.height) * 0.55) {
        return yDiff;
      }
      return a.x - b.x;
    });

    const lineGroups: TextItemBox[][] = [];
    for (const it of sorted) {
      const yMid = it.y + it.height / 2;
      const lastGroup = lineGroups[lineGroups.length - 1];
      if (!lastGroup) {
        lineGroups.push([it]);
        continue;
      }
      const ref = lastGroup[0];
      const refMid = ref.y + ref.height / 2;
      const tol = Math.max(ref.height, it.height) * 0.62;
      if (Math.abs(yMid - refMid) <= tol) {
        lastGroup.push(it);
      } else {
        lineGroups.push([it]);
      }
    }

    for (const group of lineGroups) {
      const ordered = group.sort((a, b) => a.x - b.x);
      let text = '';
      for (let i = 0; i < ordered.length; i += 1) {
        const cur = ordered[i];
        if (i > 0) {
          const prev = ordered[i - 1];
          const gap = cur.x - (prev.x + prev.width);
          if (gap > 0.004 && !text.endsWith(' ') && !cur.str.startsWith(' ')) {
            text += ' ';
          }
        }
        text += cur.str;
      }
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;

      const xStart = Math.min(...ordered.map((it) => it.x));
      const xEnd = Math.max(...ordered.map((it) => it.x + it.width));
      const yTop = Math.min(...ordered.map((it) => it.y));
      const yBottom = Math.max(...ordered.map((it) => it.y + it.height));

      allLines.push({
        text: cleaned,
        xStart,
        xEnd,
        yTop,
        yBottom,
        yMid: (yTop + yBottom) / 2,
        column: col,
        pageNumber,
        items: ordered,
      });
    }
  }

  return allLines.sort((a, b) => (a.column !== b.column ? a.column - b.column : a.yTop - b.yTop));
}

const NOISE_HEADER_FOOTER_RE =
  /^(?:page\s*\d+(?:\s*(?:of|\/)\s*\d+)?|\d+\s*(?:of|\/)\s*\d+|https?:\/\/\S+|www\.\S+|\d{1,3}|rough\s*work|space\s*for\s*rough\s*work)$/i;

/**
 * Finds lines in the top/bottom margins that look like page numbers, URLs, or repeated headers/footers.
 */
export function filterHeaderFooterLines(pagesLines: LineBox[][]): LineBox[][] {
  const freq = new Map<string, Set<number>>();

  for (let p = 0; p < pagesLines.length; p += 1) {
    for (const line of pagesLines[p]) {
      if (line.yMid < 0.075 || line.yMid > 0.925) {
        const key = line.text.toLowerCase().replace(/\d+/g, '#').trim();
        if (!freq.has(key)) freq.set(key, new Set());
        freq.get(key)!.add(p);
      }
    }
  }

  return pagesLines.map((lines) =>
    lines.filter((line) => {
      if (line.yMid >= 0.075 && line.yMid <= 0.925) return true;
      if (NOISE_HEADER_FOOTER_RE.test(line.text.trim())) return false;
      const key = line.text.toLowerCase().replace(/\d+/g, '#').trim();
      const pagesSeen = freq.get(key)?.size ?? 0;
      if (pagesLines.length >= 2 && pagesSeen >= 2 && line.text.length < 120) return false;
      return true;
    }),
  );
}

const SECTION_HEADING_RE =
  /^(?:(?:section|part)\s*[a-z\divx]+[\s:–—-]*)?(physics|chemistry|mathematics|maths|biology|botany|zoology|quantitative\s+aptitude|general\s+intelligence(?:\s*&?\s*reasoning)?|reasoning|english(?:\s+comprehension|\s+language)?|general\s+awareness|general\s+knowledge|general\s+aptitude|computer\s+science(?:\s*&?\s*it)?|verbal\s+ability|data\s+interpretation)\b/i;

export function detectSectionHeading(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length > 64 || trimmed.length < 4) return undefined;
  // Ignore lines that look like questions mentioning the subject
  if (/\?$/.test(trimmed)) return undefined;
  const m = trimmed.match(SECTION_HEADING_RE);
  if (m && trimmed.split(/\s+/).length <= 7) {
    return trimmed
      .replace(/^(?:section|part)\s*[a-z\divx]+[\s:–—-]+/i, '')
      .trim();
  }
  return undefined;
}

/**
 * Matches question start anchors including English & Hindi competitive exam formats:
 * Q.1, Q1., Q 1, Q-1, Question 1, Ques 1, प्र. 1, प्रश्न 1, 1., 1), (1), [1]
 */
export function matchQuestionAnchor(lineText: string): AnchorMatch | null {
  const trimmed = lineText.trim();
  if (!trimmed) return null;

  // Reject section instruction range headers like "Q.1 – Q.5 Carry ONE mark Each"
  if (/^Q\.?\s*\d{1,3}\s*[-–—to]+\s*Q\.?\s*\d{1,3}\b/i.test(trimmed)) {
    return null;
  }

  // High-confidence explicit prefixes (including NTA "Question Number : 3" and "Q. No. 3")
  const explicitMatch = trimmed.match(
    /^(?:Q(?:ues(?:tion)?)?(?:\s*(?:No\.?|Number))?|Pr|प्र|प्रश्न)\s*\.?\s*[:\-–—]?\s*(\d{1,3})(?:\s*[.):\-–—]|(?=\s|$))/i,
  );
  if (explicitMatch) {
    const num = Number(explicitMatch[1]);
    if (num >= 1 && num <= 300) {
      return { questionNumber: num, explicit: true, confidence: 0.98 };
    }
  }

  // Standard numbered anchor: "1. Text", "1) Text", "(1) Text", "[1] Text"
  const numMatch = trimmed.match(/^(?:(\(|\[)(\d{1,3})(\)|\])|(\d{1,3})([.)]))\s*(.*)$/);
  if (numMatch) {
    const numStr = numMatch[2] ?? numMatch[4];
    const rest = (numMatch[6] ?? '').trim();
    const num = Number(numStr);
    if (num < 1 || num > 300) return null;

    // Exclude decimals ("1.5 m/s") — already excluded by \s* check only if followed by digit immediately without space
    if (numMatch[5] === '.' && /^\d/.test(rest) && !trimmed.match(/^\d{1,3}\.\s+\d/)) {
      return null;
    }
    // Exclude options or tiny junk like "1. " followed by nothing? Wait: some PDFs put number on its own line!
    if (rest.length === 0) {
      return { questionNumber: num, explicit: false, confidence: 0.55 };
    }
    // Exclude things like "1. 2024" or percentages / units starting line right after number without text
    if (/^(?:km|cm|mm|kg|ms|Hz|sec|min|hrs|%|°)\b/i.test(rest)) return null;
    // Exclude list captions like "1.0" or dates "28.12.2026"
    if (/^\d{1,2}\.\d{2,4}/.test(rest)) return null;
    // Exclude "1) A" when it's clearly a lone short option? Usually options use (a)/(A), not (1) followed by single letter
    return {
      questionNumber: num,
      explicit: false,
      confidence: rest.length >= 6 ? 0.8 : 0.65,
    };
  }

  return null;
}

export interface ComputeCropsOptions {
  skipHeaderFooter?: boolean;
  /** Number of trailing pages to exclude (e.g., detected answer key pages) */
  excludeLastPages?: number;
  /** Padding around each crop in normalized [0..1] units */
  padTop?: number;
  padBottom?: number;
  padSide?: number;
}

export interface LayoutAnalysisSummary {
  crops: ComputedCrop[];
  dominantLayout: 1 | 2;
  pageLayouts: Record<number, ColumnLayoutResult>;
  scannedPages: number[];
}

/**
 * Core pure layout analyzer & column-aware question cropper.
 * Operates completely without DOM APIs so it can be thoroughly unit-tested in Node.
 */
export function computeQuestionCrops(
  pages: PageTextInput[],
  options: ComputeCropsOptions = {},
): LayoutAnalysisSummary {
  const {
    skipHeaderFooter = true,
    excludeLastPages = 0,
    padTop = 0.008,
    padBottom = 0.012,
    padSide = 0.012,
  } = options;

  const activePages = excludeLastPages > 0 ? pages.slice(0, Math.max(0, pages.length - excludeLastPages)) : pages;
  const pageLayouts: Record<number, ColumnLayoutResult> = {};
  const scannedPages: number[] = [];
  let twoColVotes = 0;

  const rawPagesLines: LineBox[][] = activePages.map((p) => {
    const totalChars = p.items.reduce((acc, it) => acc + it.str.trim().length, 0);
    if (totalChars < 18) {
      scannedPages.push(p.pageNumber);
    }
    const layout = detectColumnLayout(p.items);
    pageLayouts[p.pageNumber] = layout;
    if (layout.columns === 2) twoColVotes += 1;
    return groupItemsIntoLines(p.items, p.pageNumber, layout);
  });

  const filteredPagesLines = skipHeaderFooter ? filterHeaderFooterLines(rawPagesLines) : rawPagesLines;

  // Estimate column left X anchor per (page, col) to avoid splitting indented embedded numbered statements
  const crops: ComputedCrop[] = [];
  let currentSection: string | undefined;
  let lastQuestionNum = 0;
  let activeCrop: ComputedCrop | null = null;

  for (let pIdx = 0; pIdx < activePages.length; pIdx += 1) {
    const page = activePages[pIdx];
    const layout = pageLayouts[page.pageNumber];
    const lines = filteredPagesLines[pIdx];

    if (scannedPages.includes(page.pageNumber)) {
      // Emit whole-page scanned fallback card (pdfProcessor can optionally split white horizontal bands)
      if (activeCrop) {
        crops.push(activeCrop);
        activeCrop = null;
      }
      crops.push({
        questionNumber: lastQuestionNum + 1,
        detectedSection: currentSection,
        meta: {
          pageNumber: page.pageNumber,
          column: 0,
          xStart: 0.02,
          xEnd: 0.98,
          yStart: 0.03,
          yEnd: 0.97,
          pageWidth: page.pageWidth,
          pageHeight: page.pageHeight,
          isScannedFallback: true,
        },
        textPreview: `Scanned page ${page.pageNumber} (adjust or split in Quick Crop Review)`,
        isScannedFallback: true,
      });
      lastQuestionNum += 1;
      continue;
    }

    const colCount = layout.columns;
    for (let col = 0; col < colCount; col += 1) {
      const colLines = lines.filter((l) => l.column === col);
      if (colLines.length === 0) continue;

      const colLeftMin = Math.min(...colLines.map((l) => l.xStart));
      const colRightBound = layout.columns === 2 ? (col === 0 ? layout.splitX - 0.005 : 1 - padSide) : 1 - padSide;
      const colLeftBound = layout.columns === 2 ? (col === 0 ? Math.max(0, colLeftMin - padSide) : Math.max(layout.splitX + 0.005, colLeftMin - padSide)) : Math.max(0, colLeftMin - padSide);
      const safeXStart = Math.max(0, Math.min(colLeftBound, layout.columns === 2 && col === 1 ? layout.splitX : 0.05));
      const safeXEnd = Math.min(1, Math.max(colRightBound, safeXStart + 0.25));

      let sectionJustChanged = false;
      const anchorsInCol: Array<{ idx: number; anchor: AnchorMatch; section?: string }> = [];

      for (let i = 0; i < colLines.length; i += 1) {
        const line = colLines[i];
        const sec = detectSectionHeading(line.text);
        if (sec) {
          currentSection = sec;
          sectionJustChanged = true;
          continue;
        }

        const anchor = matchQuestionAnchor(line.text);
        if (!anchor) continue;

        // Require anchor to sit near the column's left margin (unless explicit "Q.1")
        const indentFromCol = line.xStart - colLeftMin;
        if (!anchor.explicit && indentFromCol > 0.14) continue;

        // Guard against embedded numbered statements inside a question:
        // e.g., after Q.12, seeing an implicit "1." and "2." indented slightly without a section reset
        const isMonotonicNext = lastQuestionNum === 0 || anchor.questionNumber >= lastQuestionNum + 1 && anchor.questionNumber <= lastQuestionNum + 10;
        const isSectionReset = sectionJustChanged && anchor.questionNumber === 1;
        const looksLikeFreshImplicit = anchor.explicit || isMonotonicNext || isSectionReset;

        if (!looksLikeFreshImplicit) {
          // Only accept out-of-order implicit number if it's strictly <= 2 higher? Actually allow jumps forward up to 300,
          // and reject small regressive numbers (1, 2, 3) when we're already past Q4 unless explicit or section reset!
          if (!anchor.explicit && anchor.questionNumber < lastQuestionNum && lastQuestionNum >= 4) {
            continue;
          }
        }

        anchorsInCol.push({ idx: i, anchor, section: currentSection });
        lastQuestionNum = anchor.questionNumber;
        sectionJustChanged = false;
      }

      if (anchorsInCol.length === 0) {
        // No new question starts in this column: attach as continuation to previous crop if one exists
        const yStart = Math.max(0, colLines[0].yTop - padTop);
        const yEnd = Math.min(1, colLines[colLines.length - 1].yBottom + padBottom);
        const slice: PdfCropMeta = {
          pageNumber: page.pageNumber,
          column: col,
          xStart: Number(safeXStart.toFixed(4)),
          xEnd: Number(safeXEnd.toFixed(4)),
          yStart: Number(yStart.toFixed(4)),
          yEnd: Number(yEnd.toFixed(4)),
          pageWidth: page.pageWidth,
          pageHeight: page.pageHeight,
        };
        if (activeCrop) {
          activeCrop.continuationSlices = [...(activeCrop.continuationSlices ?? []), slice];
        } else {
          activeCrop = {
            questionNumber: 1,
            detectedSection: currentSection,
            meta: slice,
            textPreview: colLines.slice(0, 2).map((l) => l.text).join(' ').slice(0, 120),
          };
        }
        continue;
      }

      // If column has leading lines BEFORE the first anchor, attach them to activeCrop (wrapping from prev col/page)
      const firstAnchorIdx = anchorsInCol[0].idx;
      if (firstAnchorIdx > 0 && activeCrop) {
        const leadStart = colLines[0].yTop;
        const leadEnd = colLines[firstAnchorIdx - 1].yBottom;
        const leadSlice: PdfCropMeta = {
          pageNumber: page.pageNumber,
          column: col,
          xStart: Number(safeXStart.toFixed(4)),
          xEnd: Number(safeXEnd.toFixed(4)),
          yStart: Number(Math.max(0, leadStart - padTop).toFixed(4)),
          yEnd: Number(Math.min(1, leadEnd + padBottom).toFixed(4)),
          pageWidth: page.pageWidth,
          pageHeight: page.pageHeight,
        };
        if (leadSlice.yEnd - leadSlice.yStart > 0.015) {
          activeCrop.continuationSlices = [...(activeCrop.continuationSlices ?? []), leadSlice];
        }
      }

      for (let a = 0; a < anchorsInCol.length; a += 1) {
        if (activeCrop) {
          crops.push(activeCrop);
        }
        const entry = anchorsInCol[a];
        const nextIdx = a + 1 < anchorsInCol.length ? anchorsInCol[a + 1].idx : colLines.length;
        const sliceLines = colLines.slice(entry.idx, nextIdx);

        // Extend top slightly above anchor line; extend bottom to either next anchor midpoint gap or last line + pad
        const rawTop = sliceLines[0].yTop - padTop;
        const rawBottom =
          a + 1 < anchorsInCol.length
            ? (sliceLines[sliceLines.length - 1].yBottom + colLines[nextIdx].yTop) / 2
            : sliceLines[sliceLines.length - 1].yBottom + padBottom;

        // Avoid cutting off blank space around embedded vector diagrams between two anchors!
        const nextAnchorTop = a + 1 < anchorsInCol.length ? colLines[nextIdx].yTop - 0.004 : rawBottom;
        const finalBottom = Math.min(1, Math.max(sliceLines[sliceLines.length - 1].yBottom + 0.005, Math.min(rawBottom, nextAnchorTop)));

        // Recompute x bounds tighter to this column's actual lines (plus side pad)
        const minX = Math.min(safeXStart, ...sliceLines.map((l) => l.xStart)) - padSide;
        const maxX = Math.max(safeXEnd, ...sliceLines.map((l) => l.xEnd)) + padSide;
        const clampedXStart =
          layout.columns === 2 && col === 1 ? Math.max(layout.splitX, minX) : Math.max(0, minX);
        const clampedXEnd =
          layout.columns === 2 && col === 0 ? Math.min(layout.splitX, maxX) : Math.min(1, maxX);

        activeCrop = {
          questionNumber: entry.anchor.questionNumber,
          detectedSection: entry.section,
          meta: {
            pageNumber: page.pageNumber,
            column: col,
            xStart: Number(clampedXStart.toFixed(4)),
            xEnd: Number(Math.max(clampedXStart + 0.15, clampedXEnd).toFixed(4)),
            yStart: Number(Math.max(0, rawTop).toFixed(4)),
            yEnd: Number(Math.min(1, Math.max(rawTop + 0.035, finalBottom)).toFixed(4)),
            pageWidth: page.pageWidth,
            pageHeight: page.pageHeight,
          },
          textPreview: sliceLines.slice(0, 2).map((l) => l.text).join(' ').slice(0, 140),
        };
      }
    }
  }

  if (activeCrop) {
    crops.push(activeCrop);
  }

  const dominantLayout: 1 | 2 = twoColVotes > activePages.length / 2 ? 2 : 1;
  return { crops, dominantLayout, pageLayouts, scannedPages };
}

/**
 * Adjusts top/bottom normalized crop coordinates with safe clamping.
 */
export function adjustCropBounds(meta: PdfCropMeta, deltaTop: number, deltaBottom: number): PdfCropMeta {
  const minHeight = 0.03;
  let yStart = Math.max(0, Math.min(1 - minHeight, meta.yStart + deltaTop));
  let yEnd = Math.max(minHeight, Math.min(1, meta.yEnd + deltaBottom));
  if (yEnd - yStart < minHeight) {
    if (deltaTop !== 0) yStart = Math.max(0, yEnd - minHeight);
    else yEnd = Math.min(1, yStart + minHeight);
  }
  return {
    ...meta,
    yStart: Number(yStart.toFixed(4)),
    yEnd: Number(yEnd.toFixed(4)),
  };
}

/**
 * Splits a crop region vertically at a normalized ratio (0.15 .. 0.85).
 */
export function splitCropMeta(meta: PdfCropMeta, ratio = 0.5): [PdfCropMeta, PdfCropMeta] {
  const clamped = Math.max(0.15, Math.min(0.85, ratio));
  const midY = meta.yStart + (meta.yEnd - meta.yStart) * clamped;
  return [
    { ...meta, yEnd: Number(midY.toFixed(4)) },
    { ...meta, yStart: Number(midY.toFixed(4)) },
  ];
}

/**
 * Merges two adjacent crop metadata objects (extends bounds when same page & column).
 */
export function mergeCropMeta(a: PdfCropMeta, b: PdfCropMeta): PdfCropMeta {
  if (a.pageNumber === b.pageNumber && a.column === b.column) {
    return {
      ...a,
      xStart: Math.min(a.xStart, b.xStart),
      xEnd: Math.max(a.xEnd, b.xEnd),
      yStart: Math.min(a.yStart, b.yStart),
      yEnd: Math.max(a.yEnd, b.yEnd),
    };
  }
  return a;
}
