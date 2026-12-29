import { describe, expect, it } from 'vitest';
import {
  adjustCropBounds,
  computeQuestionCrops,
  detectColumnLayout,
  filterHeaderFooterLines,
  groupItemsIntoLines,
  matchQuestionAnchor,
  mergeCropMeta,
  normalizePdfJsItems,
  splitCropMeta,
  type TextItemBox,
} from '../pdfCropper';

function makeItem(str: string, x: number, y: number, width = 0.3, height = 0.018): TextItemBox {
  return { str, x, y, width, height };
}

describe('pdfCropper — layout detection & question cropping', () => {
  it('detects 1-column layout when lines span across the center gutter', () => {
    const items: TextItemBox[] = [
      makeItem('Q.1 A body starts from rest and moves with uniform acceleration', 0.08, 0.12, 0.82),
      makeItem('(A) 5 m/s (B) 10 m/s (C) 15 m/s (D) 20 m/s', 0.08, 0.16, 0.72),
      makeItem('Q.2 Compute the force acting on a 2 kg block accelerating at 3 m/s²', 0.08, 0.25, 0.8),
      makeItem('(A) 3 N (B) 4 N (C) 6 N (D) 8 N', 0.08, 0.29, 0.65),
      makeItem('Q.3 Which of the following laws describes conservation of momentum?', 0.08, 0.38, 0.82),
      makeItem('(A) First law (B) Second law (C) Third law (D) None', 0.08, 0.42, 0.72),
      makeItem('Q.4 Find the kinetic energy of a particle of mass 4 kg at 2 m/s', 0.08, 0.51, 0.81),
      makeItem('(A) 4 J (B) 8 J (C) 12 J (D) 16 J', 0.08, 0.55, 0.68),
      makeItem('Q.5 What is the SI unit of electrical resistance in a closed circuit?', 0.08, 0.64, 0.78),
    ];

    const layout = detectColumnLayout(items);
    expect(layout.columns).toBe(1);
  });

  it('detects 2-column layout with a clean vertical whitespace gutter', () => {
    const items: TextItemBox[] = [
      // Left column [0.05..0.45]
      makeItem('Q.1 Left question line one', 0.05, 0.12, 0.38),
      makeItem('(A) 1 (B) 2 (C) 3 (D) 4', 0.05, 0.16, 0.34),
      makeItem('Q.2 Second left question', 0.05, 0.28, 0.36),
      makeItem('(A) 5 (B) 6 (C) 7 (D) 8', 0.05, 0.32, 0.34),
      makeItem('Q.3 Third left question', 0.05, 0.44, 0.35),
      makeItem('(A) 9 (B) 10 (C) 11 (D) 12', 0.05, 0.48, 0.36),
      // Right column [0.54..0.94]
      makeItem('Q.4 First right question', 0.54, 0.12, 0.38),
      makeItem('(A) a (B) b (C) c (D) d', 0.54, 0.16, 0.34),
      makeItem('Q.5 Second right question', 0.54, 0.28, 0.36),
      makeItem('(A) e (B) f (C) g (D) h', 0.54, 0.32, 0.34),
      makeItem('Q.6 Third right question', 0.54, 0.44, 0.35),
      makeItem('(A) x (B) y (C) z (D) w', 0.54, 0.48, 0.34),
    ];

    const layout = detectColumnLayout(items);
    expect(layout.columns).toBe(2);
    expect(layout.splitX).toBeGreaterThan(0.45);
    expect(layout.splitX).toBeLessThan(0.55);
  });

  it('orders cropped questions left column top-to-bottom, then right column top-to-bottom', () => {
    const items: TextItemBox[] = [
      makeItem('Q.1 First left question text', 0.05, 0.12, 0.38),
      makeItem('(A) 1 (B) 2 (C) 3 (D) 4', 0.05, 0.17, 0.35),
      makeItem('Q.2 Second left question text', 0.05, 0.35, 0.38),
      makeItem('(A) 5 (B) 6 (C) 7 (D) 8', 0.05, 0.40, 0.35),
      makeItem('Q.3 First right question text', 0.54, 0.12, 0.38),
      makeItem('(A) P (B) Q (C) R (D) S', 0.54, 0.17, 0.35),
      makeItem('Q.4 Second right question text', 0.54, 0.35, 0.38),
      makeItem('(A) T (B) U (C) V (D) W', 0.54, 0.40, 0.35),
      makeItem('Extra line on right col', 0.54, 0.45, 0.32),
      makeItem('Extra line on left col', 0.05, 0.45, 0.32),
    ];

    const summary = computeQuestionCrops([
      { pageNumber: 1, pageWidth: 600, pageHeight: 800, items },
    ]);

    expect(summary.dominantLayout).toBe(2);
    expect(summary.crops.map((c) => c.questionNumber)).toEqual([1, 2, 3, 4]);
    expect(summary.crops[0].meta.column).toBe(0);
    expect(summary.crops[1].meta.column).toBe(0);
    expect(summary.crops[2].meta.column).toBe(1);
    expect(summary.crops[3].meta.column).toBe(1);
    expect(summary.crops[0].meta.yStart).toBeLessThan(summary.crops[1].meta.yStart);
    expect(summary.crops[2].meta.yStart).toBeLessThan(summary.crops[3].meta.yStart);
  });

  it('recognizes diverse English and Hindi question anchors while ignoring false positives', () => {
    expect(matchQuestionAnchor('Q.1 Find the value of x')).toMatchObject({ questionNumber: 1, explicit: true });
    expect(matchQuestionAnchor('Q12. What is entropy?')).toMatchObject({ questionNumber: 12, explicit: true });
    expect(matchQuestionAnchor('Question 45: Choose the synonym')).toMatchObject({ questionNumber: 45, explicit: true });
    expect(matchQuestionAnchor('प्र. 7 किसी वस्तु का वेग ज्ञात कीजिए')).toMatchObject({ questionNumber: 7, explicit: true });
    expect(matchQuestionAnchor('प्रश्न 18: सही विकल्प चुनें')).toMatchObject({ questionNumber: 18, explicit: true });
    expect(matchQuestionAnchor('3. Two particles collide elastically')).toMatchObject({ questionNumber: 3, explicit: false });
    expect(matchQuestionAnchor('4) Evaluate the integral')).toMatchObject({ questionNumber: 4, explicit: false });

    // False positives rejected
    expect(matchQuestionAnchor('1.5 m/s is the initial speed')).toBeNull();
    expect(matchQuestionAnchor('2024. Official paper')).toBeNull();
    expect(matchQuestionAnchor('12. km/h speed limit')).toBeNull();
    expect(matchQuestionAnchor('28.12.2026 examination date')).toBeNull();
  });

  it('filters repeated headers/footers and page numbers across multi-page PDFs', () => {
    const p1Items = [
      makeItem('MOCK PAPER SERIES - OFFICIAL ARCHIVE', 0.25, 0.02, 0.5),
      makeItem('Q.1 Body question one', 0.08, 0.15, 0.7),
      makeItem('Page 1 of 2', 0.44, 0.95, 0.12),
    ];
    const p2Items = [
      makeItem('MOCK PAPER SERIES - OFFICIAL ARCHIVE', 0.25, 0.02, 0.5),
      makeItem('Q.2 Body question two', 0.08, 0.15, 0.7),
      makeItem('Page 2 of 2', 0.44, 0.95, 0.12),
    ];

    const l1 = groupItemsIntoLines(p1Items, 1, { columns: 1, splitX: 0.5, leftItemRatio: 0, rightItemRatio: 0, gutterDensity: 1 });
    const l2 = groupItemsIntoLines(p2Items, 2, { columns: 1, splitX: 0.5, leftItemRatio: 0, rightItemRatio: 0, gutterDensity: 1 });
    const filtered = filterHeaderFooterLines([l1, l2]);

    expect(filtered[0].map((l) => l.text)).toEqual(['Q.1 Body question one']);
    expect(filtered[1].map((l) => l.text)).toEqual(['Q.2 Body question two']);
  });

  it('flags image-only / scanned pages as scanned fallback', () => {
    const summary = computeQuestionCrops([
      { pageNumber: 1, pageWidth: 600, pageHeight: 800, items: [] },
    ]);
    expect(summary.scannedPages).toEqual([1]);
    expect(summary.crops).toHaveLength(1);
    expect(summary.crops[0].isScannedFallback).toBe(true);
  });

  it('attaches continuation lines at top of next column to previous question crop', () => {
    const items: TextItemBox[] = [
      makeItem('Q.1 Question wraps into next column', 0.05, 0.15, 0.38),
      makeItem('(A) First option in col 1', 0.05, 0.25, 0.35),
      makeItem('(B) Second option in col 1', 0.05, 0.35, 0.35),
      makeItem('(C) Third option continues col 2', 0.54, 0.12, 0.35),
      makeItem('(D) Fourth option continues col 2', 0.54, 0.17, 0.35),
      makeItem('Q.2 Next question in right column', 0.54, 0.30, 0.38),
      makeItem('(A) Opt A (B) Opt B (C) Opt C (D) Opt D', 0.54, 0.36, 0.36),
      makeItem('Additional body text in left col', 0.05, 0.45, 0.35),
    ];

    const summary = computeQuestionCrops([
      { pageNumber: 1, pageWidth: 600, pageHeight: 800, items },
    ]);

    expect(summary.crops).toHaveLength(2);
    expect(summary.crops[0].continuationSlices?.length).toBe(1);
    expect(summary.crops[0].continuationSlices?.[0].column).toBe(1);
  });

  it('converts bottom-up pdfjs transforms to top-down normalized coordinates', () => {
    const boxes = normalizePdfJsItems(
      [{ str: 'Q.1 Hello', transform: [12, 0, 0, 12, 60, 700], width: 120, height: 12 }],
      600,
      800,
    );
    expect(boxes).toHaveLength(1);
    expect(boxes[0].x).toBeCloseTo(0.1, 3);
    expect(boxes[0].y).toBeCloseTo(1 - 712 / 800, 3);
  });

  it('supports crop review bound adjustment, split, and merge helpers', () => {
    const base = {
      pageNumber: 1,
      column: 0,
      xStart: 0.05,
      xEnd: 0.48,
      yStart: 0.2,
      yEnd: 0.5,
      pageWidth: 600,
      pageHeight: 800,
    };

    const expanded = adjustCropBounds(base, -0.05, 0.1);
    expect(expanded.yStart).toBeCloseTo(0.15, 3);
    expect(expanded.yEnd).toBeCloseTo(0.6, 3);

    const [top, bottom] = splitCropMeta(base, 0.4);
    expect(top.yEnd).toBeCloseTo(0.32, 3);
    expect(bottom.yStart).toBeCloseTo(0.32, 3);

    const merged = mergeCropMeta(top, bottom);
    expect(merged.yStart).toBeCloseTo(0.2, 3);
    expect(merged.yEnd).toBeCloseTo(0.5, 3);
  });
});
