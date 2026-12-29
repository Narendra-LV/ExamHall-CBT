#!/usr/bin/env node
/**
 * Automated 10-Year PYQ Ingestion CLI (Official Government + Public-Domain Mirrors + 2-Layer Deduplication)
 *
 * Usage:
 *   node scripts/sync-official-papers.mjs [--discover] [--min-year=2016] [--max-papers=25] [--exam=ALL] [--mode=auto|image|text] [--force] [--dry-run]
 *   node scripts/sync-official-papers.mjs --add-url --question-url=https://... [--key-url=https://...] --title=... --exam=GATE --year=2025 --authority="IIT Roorkee"
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  DEFAULT_MIN_YEAR,
  assertAllowedPaperSourceUrl,
  buildCanonicalKey,
  buildCatalogEntry,
  classifyOfficialPdfLink,
  deduplicateSourceEntries,
  discoverMultiYearPapersFromLinks,
  discoverPdfPairsFromPortalHtml,
  extractLinksFromPortalHtml,
  extractPairingSignature,
  isAllowedPaperSourceUrl,
  isOfficialGovernmentUrl,
  parseGateMasterKeyText,
  slugify,
  validateOfficialPaper,
} from './lib/pipelineCore.mjs';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const PORTALS_PATH = path.join(ROOT, 'scripts', 'official-portals.json');
const SOURCES_PATH = path.join(ROOT, 'scripts', 'sources.json');
const PUBLIC_PAPERS_DIR = path.join(ROOT, 'public', 'papers');
const PUBLIC_IMAGES_DIR = path.join(PUBLIC_PAPERS_DIR, 'images');
const INDEX_PATH = path.join(PUBLIC_PAPERS_DIR, 'index.json');

function parseCliArgs(argv) {
  const args = { flags: new Set(), values: {} };
  for (const token of argv) {
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq !== -1) {
        args.values[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        args.flags.add(token.slice(2));
      }
    }
  }
  return args;
}

async function hasBinary(cmd) {
  try {
    await execFileAsync('which', [cmd]);
    return true;
  } catch {
    return false;
  }
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function fetchPublicBuffer(url, label, timeoutMs = 30000) {
  assertAllowedPaperSourceUrl(url, label, true);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/pdf,application/json,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${label}: ${url}`);
    }
    if (res.url && !isAllowedPaperSourceUrl(res.url, true)) {
      throw new Error(`Redirected to disallowed URL: ${res.url}`);
    }
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

function isPdfBuffer(buf) {
  return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
}

function isZipBuffer(buf) {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
}

function parseGenericAnswerKeyText(rawText) {
  const map = {};
  const cleaned = String(rawText || '').replace(/\r/g, '\n');
  const pairRe =
    /(?:^|[\s,;|])(?:Q(?:ues(?:tion)?)?\.?\s*-?\s*)?(\d{1,3})(?:\s*(?:[.):\-=])\s*|\s*\(\s*)((?:[A-D](?:\s*,\s*[A-D])+|[A-D]{1,4}|-?\d+(?:\.\d+)?\s*(?:to|–|—|-)\s*-?\d+(?:\.\d+)?|-?\d+(?:\.\d+)?))\)?(?=$|[\s,;|])/gi;
  let m;
  while ((m = pairRe.exec(cleaned)) !== null) {
    const qNo = Number(m[1]);
    const val = m[2].trim();
    if (!Number.isInteger(qNo) || qNo < 1 || qNo > 300) continue;
    if (/^[A-D]$/i.test(val)) map[qNo] = val.toUpperCase();
    else if (/^[A-D](?:\s*,\s*[A-D])+$/i.test(val)) {
      map[qNo] = [...new Set(val.split(',').map((s) => s.trim().toUpperCase()))].sort();
    } else if (/^-?\d+(?:\.\d+)?\s*(?:to|–|—|-)\s*-?\d+(?:\.\d+)?$/i.test(val)) {
      const rm = val.match(/(-?\d+(?:\.\d+)?)\s*(?:to|–|—|-)\s*(-?\d+(?:\.\d+)?)/i);
      if (rm) map[qNo] = { min: Math.min(Number(rm[1]), Number(rm[2])), max: Math.max(Number(rm[1]), Number(rm[2])) };
    } else if (/^-?\d+(?:\.\d+)?$/.test(val)) {
      map[qNo] = Number(val);
    }
  }
  return map;
}

async function extractPdfPages(pdfBuffer) {
  const doc = await pdfjsLib.getDocument({
    data: new Uint8Array(pdfBuffer),
    useSystemFonts: true,
    isEvalSupported: false,
  }).promise;

  const pages = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = [];
    for (const it of content.items) {
      const str = (it.str ?? '').replace(/\s+/g, ' ');
      if (!str.trim() || !Array.isArray(it.transform) || it.transform.length < 6) continue;
      const tx = it.transform[4];
      const ty = it.transform[5];
      const hPx = it.height > 0 ? it.height : Math.hypot(it.transform[2], it.transform[3]) || 10;
      const wPx = it.width > 0 ? it.width : Math.max(4, str.length * hPx * 0.45);
      const x = Math.max(0, Math.min(1, tx / vp.width));
      const width = Math.max(0.001, Math.min(1 - x, wPx / vp.width));
      const height = Math.max(0.004, Math.min(0.15, hPx / vp.height));
      const yBottom = 1 - ty / vp.height;
      const y = Math.max(0, Math.min(1 - height, yBottom - height));
      items.push({ str, x, y, width, height });
    }
    pages.push({ pageNumber: p, pageWidth: vp.width, pageHeight: vp.height, items });
    page.cleanup();
  }
  await doc.destroy();
  return pages;
}

function detectColumns(items) {
  const body = items.filter((it) => it.y + it.height / 2 >= 0.07 && it.y + it.height / 2 <= 0.93 && it.width <= 0.65);
  if (body.length < 8) return { columns: 1, splitX: 0.5 };
  const bins = new Array(100).fill(0);
  let left = 0;
  let right = 0;
  for (const it of body) {
    const s = Math.max(0, Math.floor(it.x * 100));
    const e = Math.min(99, Math.ceil((it.x + it.width) * 100) - 1);
    for (let b = s; b <= e; b += 1) bins[b] += 1;
    const cx = it.x + it.width / 2;
    if (cx < 0.48) left += 1;
    else if (cx > 0.52) right += 1;
  }
  if (left / body.length < 0.16 || right / body.length < 0.16) return { columns: 1, splitX: 0.5 };
  const thresh = Math.max(1, Math.floor(body.length * 0.03));
  let bestS = -1;
  let bestL = 0;
  let curS = -1;
  let curL = 0;
  for (let b = 38; b <= 62; b += 1) {
    if (bins[b] <= thresh) {
      if (curS === -1) curS = b;
      curL += 1;
      if (curL > bestL) {
        bestL = curL;
        bestS = curS;
      }
    } else {
      curS = -1;
      curL = 0;
    }
  }
  if (bestL >= 2 && bestS !== -1) {
    return { columns: 2, splitX: Number(((bestS + bestL / 2) / 100).toFixed(3)) };
  }
  return { columns: 1, splitX: 0.5 };
}

function groupLines(items, pageNumber, layout) {
  const buckets = layout.columns === 2 ? [[], []] : [[]];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const col = layout.columns === 2 && it.x + it.width / 2 >= layout.splitX ? 1 : 0;
    buckets[col].push(it);
  }
  const lines = [];
  for (let col = 0; col < buckets.length; col += 1) {
    const sorted = buckets[col].sort((a, b) => {
      const yd = a.y + a.height / 2 - (b.y + b.height / 2);
      return Math.abs(yd) > Math.max(a.height, b.height) * 0.55 ? yd : a.x - b.x;
    });
    const groups = [];
    for (const it of sorted) {
      const last = groups[groups.length - 1];
      if (!last) {
        groups.push([it]);
        continue;
      }
      const ref = last[0];
      const tol = Math.max(ref.height, it.height) * 0.62;
      if (Math.abs(it.y + it.height / 2 - (ref.y + ref.height / 2)) <= tol) last.push(it);
      else groups.push([it]);
    }
    for (const g of groups) {
      g.sort((a, b) => a.x - b.x);
      const text = g.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      lines.push({
        text,
        xStart: Math.min(...g.map((i) => i.x)),
        xEnd: Math.max(...g.map((i) => i.x + i.width)),
        yTop: Math.min(...g.map((i) => i.y)),
        yBottom: Math.max(...g.map((i) => i.y + i.height)),
        column: col,
        pageNumber,
      });
    }
  }
  return lines.sort((a, b) => (a.column !== b.column ? a.column - b.column : a.yTop - b.yTop));
}

function matchAnchor(text) {
  const t = text.trim();
  // Reject section range headers like "Q.1 – Q.5 Carry ONE mark Each" or "Q.11 - Q.35 Carry TWO marks"
  if (/^Q\.?\s*\d{1,3}\s*[-–—to]+\s*Q\.?\s*\d{1,3}\b/i.test(t)) return null;
  const explicit = t.match(
    /^(?:Q(?:ues(?:tion)?)?(?:\s*(?:No\.?|Number))?|Pr|प्र|प्रश्न)\s*\.?\s*[:\-–—]?\s*(\d{1,3})(?:\s*[.):\-–—]|(?=\s|$))/i,
  );
  if (explicit) {
    const n = Number(explicit[1]);
    if (n >= 1 && n <= 300) return { number: n, explicit: true };
  }
  const implicit = t.match(/^(?:(\(|\[)(\d{1,3})(\)|\])|(\d{1,3})([.)]))\s*(.*)$/);
  if (implicit) {
    const n = Number(implicit[2] ?? implicit[4]);
    const rest = (implicit[6] ?? '').trim();
    if (n >= 1 && n <= 300 && !/^\d/.test(rest) && !/^(?:km|cm|mm|kg|ms|Hz|%)\b/i.test(rest)) {
      return { number: n, explicit: false };
    }
  }
  return null;
}

/**
 * Extracts inline (A) ... (B) ... (C) ... (D) ... options cleanly from text-mode questions.
 */
function parseStemAndOptions(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^Q\.?\s*\d{1,3}\s*[.):\-–—]?\s*/i, '')
    .trim();
  const optRe = /(?:^|\n)\s*\(([A-D])\)\s+([\s\S]*?)(?=(?:\n\s*\([A-D]\)\s+)|$)/g;
  const found = [];
  let firstIdx = -1;
  let m;
  while ((m = optRe.exec(cleaned)) !== null) {
    if (firstIdx === -1) firstIdx = m.index;
    found.push({ id: m[1].toUpperCase(), text: m[2].replace(/\s+/g, ' ').trim() });
  }
  if (found.length === 4 && new Set(found.map((f) => f.id)).size === 4 && firstIdx > 0) {
    return {
      stem: cleaned.slice(0, firstIdx).trim(),
      options: found,
    };
  }
  return {
    stem: cleaned,
    options: [
      { id: 'A', text: 'Option A' },
      { id: 'B', text: 'Option B' },
      { id: 'C', text: 'Option C' },
      { id: 'D', text: 'Option D' },
    ],
  };
}

function buildQuestionSlices(pages) {
  const crops = [];
  let lastNum = 0;

  for (const page of pages) {
    const layout = detectColumns(page.items);
    const lines = groupLines(page.items, page.pageNumber, layout).filter(
      (l) => l.yTop >= 0.05 && l.yBottom <= 0.95,
    );
    for (let col = 0; col < layout.columns; col += 1) {
      const colLines = lines.filter((l) => l.column === col);
      if (colLines.length === 0) continue;
      const colLeftMin = Math.min(...colLines.map((l) => l.xStart));
      const anchors = [];

      for (let i = 0; i < colLines.length; i += 1) {
        const a = matchAnchor(colLines[i].text);
        if (!a) continue;
        if (!a.explicit && colLines[i].xStart - colLeftMin > 0.14) continue;
        if (!a.explicit && a.number < lastNum && lastNum >= 4) continue;
        anchors.push({ idx: i, number: a.number });
        lastNum = a.number;
      }

      for (let k = 0; k < anchors.length; k += 1) {
        const start = anchors[k].idx;
        const end = k + 1 < anchors.length ? anchors[k + 1].idx : colLines.length;
        const sliceLines = colLines.slice(start, end);
        const yStart = Math.max(0, sliceLines[0].yTop - 0.008);
        const yEnd = Math.min(
          1,
          k + 1 < anchors.length
            ? (sliceLines[sliceLines.length - 1].yBottom + colLines[end].yTop) / 2
            : sliceLines[sliceLines.length - 1].yBottom + 0.012,
        );
        const xStart = layout.columns === 2 && col === 1 ? layout.splitX : 0.02;
        const xEnd = layout.columns === 2 && col === 0 ? layout.splitX : 0.98;
        crops.push({
          number: anchors[k].number,
          text: sliceLines.map((l) => l.text).join('\n'),
          meta: {
            pageNumber: page.pageNumber,
            column: col,
            xStart: Number(xStart.toFixed(4)),
            xEnd: Number(xEnd.toFixed(4)),
            yStart: Number(yStart.toFixed(4)),
            yEnd: Number(Math.max(yStart + 0.035, yEnd).toFixed(4)),
            pageWidth: page.pageWidth,
            pageHeight: page.pageHeight,
          },
        });
      }
    }
  }
  return crops;
}

async function renderCropsToWebpImages(pdfBuffer, paperId, crops) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'examhall-pdf-'));
  const pdfPath = path.join(tmpDir, 'source.pdf');
  const outImgDir = path.join(PUBLIC_IMAGES_DIR, paperId);
  await fs.mkdir(outImgDir, { recursive: true });
  await fs.writeFile(pdfPath, pdfBuffer);

  const imageMap = new Map();
  try {
    const pagesNeeded = [...new Set(crops.map((c) => c.meta.pageNumber))].sort((a, b) => a - b);
    for (const pNum of pagesNeeded) {
      const pagePrefix = path.join(tmpDir, `page-${pNum}`);
      await execFileAsync('pdftoppm', ['-png', '-r', '135', '-f', String(pNum), '-l', String(pNum), pdfPath, pagePrefix]);
      const files = (await fs.readdir(tmpDir)).filter((f) => f.startsWith(`page-${pNum}-`) && f.endsWith('.png'));
      if (files.length === 0) continue;
      const pagePng = path.join(tmpDir, files[0]);

      const { stdout: dims } = await execFileAsync('identify', ['-format', '%w %h', pagePng]);
      const [imgW, imgH] = dims.trim().split(/\s+/).map(Number);

      for (const crop of crops.filter((c) => c.meta.pageNumber === pNum)) {
        const sx = Math.max(0, Math.floor(crop.meta.xStart * imgW));
        const sy = Math.max(0, Math.floor(crop.meta.yStart * imgH));
        const sw = Math.max(20, Math.min(imgW - sx, Math.ceil((crop.meta.xEnd - crop.meta.xStart) * imgW)));
        const sh = Math.max(20, Math.min(imgH - sy, Math.ceil((crop.meta.yEnd - crop.meta.yStart) * imgH)));

        const fileName = `q-${String(crop.number).padStart(3, '0')}.webp`;
        const destFile = path.join(outImgDir, fileName);
        await execFileAsync('convert', [
          pagePng,
          '-crop',
          `${sw}x${sh}+${sx}+${sy}`,
          '+repage',
          '-quality',
          '76',
          destFile,
        ]);
        imageMap.set(crop.number, `./papers/images/${paperId}/${fileName}`);
      }
      await fs.unlink(pagePng).catch(() => {});
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
  return imageMap;
}

async function ingestFromBuffers(entry, qBuf, kBuf, seenHashes, { mode, canRasterize, dryRun }) {
  if (!isPdfBuffer(qBuf)) {
    throw new Error(`Question paper for ${entry.id} is not a valid PDF.`);
  }

  // Layer-2 Deduplication: SHA-256 content hash check
  const contentHash = sha256Hex(qBuf);
  if (seenHashes.has(contentHash)) {
    console.log(`  ≡ Skipped duplicate PDF content (${entry.id} matches hash ${contentHash.slice(0, 10)})`);
    return null;
  }

  const pages = await extractPdfPages(qBuf);
  const crops = buildQuestionSlices(pages);
  if (crops.length === 0) {
    throw new Error(`No question anchors detected in ${entry.id}.`);
  }

  let gateKeyData = null;
  let genericKeyMap = {};

  if (kBuf && isPdfBuffer(kBuf)) {
    const kPages = await extractPdfPages(kBuf);
    const fullKeyText = kPages
      .map((p) => groupLines(p.items, p.pageNumber, { columns: 1, splitX: 0.5 }).map((l) => l.text).join('\n'))
      .join('\n');
    if (entry.examType === 'GATE') {
      gateKeyData = parseGateMasterKeyText(fullKeyText);
    }
    if (!gateKeyData || gateKeyData.entries.length === 0) {
      genericKeyMap = parseGenericAnswerKeyText(fullKeyText);
    }
  }

  const useImages = !dryRun && (mode === 'image' || (mode === 'auto' && canRasterize));
  const imageMap = useImages ? await renderCropsToWebpImages(qBuf, entry.id, crops) : new Map();

  const sections =
    Array.isArray(entry.sections) && entry.sections.length > 0
      ? entry.sections
      : [{ id: 'sec-1', name: 'General', defaultMarks: entry.marking?.positive ?? 2, defaultNegative: entry.marking?.negative ?? 0.5 }];

  const defaultPos = entry.marking?.positive ?? sections[0].defaultMarks ?? 2;
  const defaultNeg = entry.marking?.negative ?? sections[0].defaultNegative ?? 0.5;

  const seenQ = new Set();
  let sequential = false;
  for (const c of crops) {
    if (c.number <= 0 || seenQ.has(c.number)) {
      sequential = true;
      break;
    }
    seenQ.add(c.number);
  }

  const questions = crops.map((crop, idx) => {
    const qNo = sequential ? idx + 1 : crop.number;
    const gEntry = gateKeyData?.byNumber?.[qNo];
    const genericAns = genericKeyMap[qNo];

    let type = gEntry?.type ?? 'MCQ';
    let correctAnswer = gEntry ? gEntry.answer : genericAns;
    if (!gEntry && genericAns !== undefined) {
      if (Array.isArray(genericAns)) type = 'MSQ';
      else if (typeof genericAns === 'number' || typeof genericAns === 'object') type = 'NAT';
    }

    let sectionId = sections[0].id;
    if (gEntry?.sectionCode) {
      sectionId = gEntry.sectionCode === 'GA' ? sections[0].id : (sections[1]?.id ?? sections[0].id);
    }

    const marks = gEntry?.marks ?? defaultPos;
    const negativeMarks = gEntry ? gEntry.negativeMarks : type === 'MCQ' ? defaultNeg : 0;
    const imageUrl = imageMap.get(crop.number);
    const parsedText = imageUrl ? null : parseStemAndOptions(crop.text);

    return {
      id: `${entry.id}-q${qNo}`,
      number: qNo,
      sectionId,
      type,
      ...(imageUrl ? { imageDataUrl: imageUrl } : { text: parsedText.stem }),
      pdfMeta: crop.meta,
      ...(type !== 'NAT'
        ? {
            options: imageUrl
              ? [
                  { id: 'A', text: 'Option A' },
                  { id: 'B', text: 'Option B' },
                  { id: 'C', text: 'Option C' },
                  { id: 'D', text: 'Option D' },
                ]
              : parsedText.options,
          }
        : {}),
      ...(correctAnswer !== undefined ? { correctAnswer } : {}),
      marks,
      negativeMarks,
    };
  });

  const nowIso = new Date().toISOString();
  const sig = extractPairingSignature(entry.questionPaperUrl, entry.title, entry.examType, entry.year);
  const canonicalKey = entry.canonicalKey || buildCanonicalKey(entry.examType, entry.year ?? sig.year, sig.code);
  const sourceTier = entry.sourceTier || (isOfficialGovernmentUrl(entry.questionPaperUrl) ? 'official' : 'public_archive');

  const paper = {
    id: entry.id,
    title: entry.title,
    subtitle: entry.subtitle ?? `${sourceTier === 'official' ? 'Official' : 'Public Archive'} ${entry.authority} Paper`,
    examType: entry.examType,
    defaultSkin: entry.defaultSkin,
    durationMinutes: entry.durationMinutes,
    source: 'official',
    createdAt: Date.now(),
    sections,
    questions,
    officialSource: {
      authority: entry.authority,
      sourceTier,
      canonicalKey,
      contentHash,
      questionPaperUrl: entry.questionPaperUrl,
      ...(entry.answerKeyUrl ? { answerKeyUrl: entry.answerKeyUrl } : {}),
      ...(entry.portalUrl ? { portalUrl: entry.portalUrl } : {}),
      syncedAt: nowIso,
    },
    metadata: {
      year: entry.year,
      shift: entry.shift,
      region: entry.region ?? 'National',
      language: entry.language ?? 'English',
      totalMarks: Math.round(questions.reduce((s, q) => s + q.marks, 0) * 100) / 100,
    },
  };

  const check = validateOfficialPaper(paper, { minQuestions: 5, requireOfficialSource: true, allowPublicMirrors: true });
  if (!check.valid) {
    throw new Error(`Validation failed for ${entry.id}: ${check.errors.join('; ')}`);
  }

  seenHashes.add(contentHash);
  if (!dryRun) {
    await fs.mkdir(PUBLIC_PAPERS_DIR, { recursive: true });
    await fs.writeFile(path.join(PUBLIC_PAPERS_DIR, `${entry.id}.json`), JSON.stringify(paper, null, 2) + '\n');
  }
  console.log(`  ✓ ${entry.id}: ${paper.questions.length} Qs (${useImages ? 'WebP crops' : 'text'}, key: ${questions.filter((q) => q.correctAnswer !== undefined).length}/${questions.length}).`);
  return paper;
}

async function crawlGitHubRepoPortal(portal, { minYear, maxYear }) {
  const repo = portal.githubRepo; // e.g. "owner/repo"
  const branch = portal.githubBranch || 'HEAD';
  const apiUrl = `https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`;
  const buf = await fetchPublicBuffer(apiUrl, `githubRepo:${repo}`, 25000);
  const data = JSON.parse(buf.toString('utf8'));
  const pdfLinks = [];
  for (const node of data.tree ?? []) {
    if (node.type !== 'blob' || !/\.pdf$/i.test(node.path)) continue;
    const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${node.path.split('/').map(encodeURIComponent).join('/')}`;
    pdfLinks.push({ url: rawUrl, label: node.path });
  }
  const papers = discoverMultiYearPapersFromLinks(pdfLinks, portal, { minYear, maxYear });
  return { papers, zipLinks: [] };
}

async function crawlPortal(portal, { minYear, maxYear }) {
  if (portal.type === 'github_repo' && portal.githubRepo) {
    return crawlGitHubRepoPortal(portal, { minYear, maxYear });
  }

  const pagesToVisit = [portal.portalUrl, ...(portal.extraUrls ?? [])];
  const visited = new Set();
  const allPdfLinks = [];
  const allZipLinks = [];
  const seenPdfUrls = new Set();
  const seenZipUrls = new Set();
  const maxSubpages = portal.maxSubpages ?? 20;
  let subpagesFetched = 0;

  while (pagesToVisit.length > 0) {
    const url = pagesToVisit.shift();
    if (!url || visited.has(url)) continue;
    visited.add(url);

    try {
      const buf = await fetchPublicBuffer(url, 'portalPage', 25000);
      const html = buf.toString('utf8');
      const { pdfLinks, zipLinks, subpageLinks } = extractLinksFromPortalHtml(html, url, {
        allowPublicMirrors: true,
      });

      for (const l of pdfLinks) {
        if (!seenPdfUrls.has(l.url)) {
          seenPdfUrls.add(l.url);
          allPdfLinks.push(l);
        }
      }
      for (const z of zipLinks) {
        if (!seenZipUrls.has(z.url)) {
          seenZipUrls.add(z.url);
          allZipLinks.push(z);
        }
      }

      if (portal.crawlSubpages && subpagesFetched < maxSubpages) {
        for (const sub of subpageLinks) {
          if (!visited.has(sub.url) && subpagesFetched < maxSubpages) {
            pagesToVisit.push(sub.url);
            subpagesFetched += 1;
          }
        }
      }
    } catch (err) {
      console.warn(`  ! Skipped ${url}: ${err.message}`);
    }
  }

  const papers =
    portal.discoveryMode === 'wildcard' || !Array.isArray(portal.targets) || portal.targets.length === 0
      ? discoverMultiYearPapersFromLinks(allPdfLinks, portal, { minYear, maxYear })
      : discoverPdfPairsFromPortalHtml(
          allPdfLinks.map((l) => `<a href="${l.url}">${l.label}</a>`).join('\n'),
          portal,
          { minYear, maxYear },
        );

  return { papers, zipLinks: allZipLinks };
}

async function listFilesRecursive(dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFilesRecursive(full)));
    else out.push(full);
  }
  return out;
}

async function ingestZipArchive(
  zipLink,
  portal,
  existingCanonicalKeys,
  seenHashes,
  { minYear, maxYear, remainingBudget, mode, canRasterize, dryRun },
) {
  if (remainingBudget <= 0) return 0;
  let count = 0;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'examhall-zip-'));
  try {
    const buf = await fetchPublicBuffer(zipLink.url, 'officialZip', 60000);
    if (!isZipBuffer(buf)) return 0;
    const zipPath = path.join(tmpDir, 'archive.zip');
    const extractDir = path.join(tmpDir, 'extracted');
    await fs.writeFile(zipPath, buf);
    await fs.mkdir(extractDir, { recursive: true });
    await execFileAsync('unzip', ['-qq', '-o', zipPath, '-d', extractDir]);

    const files = (await listFilesRecursive(extractDir)).filter((f) => /\.pdf$/i.test(f));
    const keyByCanonical = new Map();
    const qFiles = [];

    for (const f of files) {
      const rel = path.relative(extractDir, f);
      const kind = classifyOfficialPdfLink(rel, rel);
      if (kind === 'ignore') continue;
      const sig = extractPairingSignature(rel, rel, portal.examType, portal.defaultYear);
      const yNum = Number(sig.year);
      if (Number.isFinite(yNum) && (yNum < minYear || yNum > maxYear)) continue;
      const canonicalKey = buildCanonicalKey(portal.examType, sig.year, sig.code);
      if (kind === 'answer_key') keyByCanonical.set(canonicalKey, f);
      else qFiles.push({ file: f, sig, canonicalKey });
    }

    for (const item of qFiles) {
      if (count >= remainingBudget) break;
      if (existingCanonicalKeys.has(item.canonicalKey)) continue;

      const id = slugify(`pyq-${portal.examType}-${item.sig.year}-${item.sig.code}`);
      const entry = {
        id,
        canonicalKey: item.canonicalKey,
        sourceTier: isOfficialGovernmentUrl(zipLink.url) ? 'official' : 'public_archive',
        title: `${portal.titlePrefix || portal.examType} ${item.sig.year} — ${item.sig.code}`,
        subtitle: `Official ${portal.authority} Archive`,
        examType: portal.examType,
        defaultSkin: portal.defaultSkin,
        durationMinutes: portal.durationMinutes ?? 180,
        year: item.sig.year !== 'unknown' ? item.sig.year : undefined,
        shift: item.sig.shift,
        authority: portal.authority,
        portalUrl: portal.portalUrl,
        questionPaperUrl: zipLink.url,
        marking: portal.marking,
        sections: portal.sections,
      };

      try {
        const qBuf = await fs.readFile(item.file);
        const kFile = keyByCanonical.get(item.canonicalKey);
        const kBuf = kFile ? await fs.readFile(kFile) : null;
        const result = await ingestFromBuffers(entry, qBuf, kBuf, seenHashes, {
          mode,
          canRasterize,
          dryRun,
        });
        if (result) {
          existingCanonicalKeys.add(item.canonicalKey);
          count += 1;
        }
      } catch (err) {
        console.warn(`  ! ZIP item skipped (${id}): ${err.message}`);
      }
    }
  } catch (err) {
    console.warn(`  ! ZIP archive skipped (${zipLink.url}): ${err.message}`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
  return count;
}

async function rebuildIndex() {
  await fs.mkdir(PUBLIC_PAPERS_DIR, { recursive: true });
  const files = (await fs.readdir(PUBLIC_PAPERS_DIR)).filter((f) => f.endsWith('.json') && f !== 'index.json');
  const entries = [];
  for (const file of files) {
    const raw = await fs.readFile(path.join(PUBLIC_PAPERS_DIR, file), 'utf8');
    const paper = JSON.parse(raw);
    entries.push(buildCatalogEntry(paper, `./papers/${file}`));
  }
  entries.sort((a, b) => Number(b.year ?? 0) - Number(a.year ?? 0) || a.title.localeCompare(b.title));
  const index = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    papers: entries,
  };
  await fs.writeFile(INDEX_PATH, JSON.stringify(index, null, 2) + '\n');
  console.log(`\n✓ Updated public/papers/index.json (${entries.length} unique paper(s)).`);
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const dryRun = args.flags.has('dry-run');
  const force = args.flags.has('force');
  const discover = args.flags.has('discover');
  const mode = args.values.mode ?? 'auto';
  const minYear = Number(args.values['min-year'] ?? DEFAULT_MIN_YEAR);
  const maxYear = Number(args.values['max-year'] ?? 2035);
  const maxPapersRaw = Number(args.values['max-papers'] ?? 25);
  const maxPapers = Number.isFinite(maxPapersRaw) && maxPapersRaw > 0 ? maxPapersRaw : Infinity;
  const concurrencyRaw = Number(args.values.concurrency ?? 6);
  const concurrency = Math.max(1, Math.min(12, Number.isFinite(concurrencyRaw) ? concurrencyRaw : 6));
  const examFilter = (args.values.exam || 'ALL').toUpperCase();

  const canRasterize = (await hasBinary('pdftoppm')) && (await hasBinary('convert')) && (await hasBinary('identify'));
  const canUnzip = await hasBinary('unzip');

  const sourcesJson = JSON.parse(await fs.readFile(SOURCES_PATH, 'utf8'));
  let candidatePool = Array.isArray(sourcesJson.papers) ? [...sourcesJson.papers] : [];
  let registryModified = false;

  // Load existing papers from disk for 2-layer deduplication (canonicalKey + contentHash)
  await fs.mkdir(PUBLIC_PAPERS_DIR, { recursive: true });
  const diskIds = new Set();
  const existingCanonicalKeys = new Set();
  const seenHashes = new Set();

  for (const file of (await fs.readdir(PUBLIC_PAPERS_DIR)).filter((f) => f.endsWith('.json') && f !== 'index.json')) {
    try {
      const p = JSON.parse(await fs.readFile(path.join(PUBLIC_PAPERS_DIR, file), 'utf8'));
      diskIds.add(p.id);
      if (p.officialSource?.canonicalKey) existingCanonicalKeys.add(p.officialSource.canonicalKey);
      if (p.officialSource?.contentHash) seenHashes.add(p.officialSource.contentHash);
    } catch {
      // ignore corrupted file
    }
  }

  // 1) Optional direct CLI addition
  if (args.flags.has('add-url') || args.values['question-url']) {
    const qUrl = args.values['question-url'];
    const kUrl = args.values['key-url'] || undefined;
    assertAllowedPaperSourceUrl(qUrl, 'question-url', true);
    if (kUrl) assertAllowedPaperSourceUrl(kUrl, 'key-url', true);

    const examType = (args.values['add-exam'] || (examFilter !== 'ALL' ? examFilter : 'GATE')).toUpperCase();
    const defaultSkin =
      args.values.skin ||
      (examType === 'GATE' ? 'gate' : examType === 'SSC_CGL' || examType === 'UPSC' ? 'tcs-ion' : 'nta');
    const year = args.values.year || String(new Date().getFullYear());
    const sig = extractPairingSignature(qUrl, args.values.title || '', examType, year);
    const canonicalKey = buildCanonicalKey(examType, year, sig.code);
    const id = args.values.id || slugify(`pyq-${examType}-${year}-${sig.code}`);

    candidatePool.push({
      id,
      canonicalKey,
      sourceTier: isOfficialGovernmentUrl(qUrl) ? 'official' : 'public_archive',
      title: args.values.title || `${examType} ${year} — ${sig.code}`,
      subtitle: `${isOfficialGovernmentUrl(qUrl) ? 'Official' : 'Public Archive'} ${args.values.authority || 'Previous Year Paper'}`,
      examType,
      defaultSkin,
      durationMinutes: Number(args.values.duration || 180),
      year,
      shift: args.values.shift || sig.shift,
      authority: args.values.authority || 'Public Archive',
      questionPaperUrl: qUrl,
      ...(kUrl ? { answerKeyUrl: kUrl } : {}),
    });
    registryModified = true;
  }

  // 2) Multi-portal 10-year discovery
  const discoveredZips = [];
  if (discover) {
    const portalsJson = JSON.parse(await fs.readFile(PORTALS_PATH, 'utf8'));
    for (const portal of portalsJson.portals) {
      if (!portal.enabled) continue;
      if (examFilter !== 'ALL' && portal.examType !== examFilter) continue;

      console.log(`Scanning portal (${portal.sourceTier || 'official'}): ${portal.authority} (${portal.portalUrl})`);
      const { papers, zipLinks } = await crawlPortal(portal, { minYear, maxYear });
      if (papers.length > 0) {
        candidatePool.push(...papers);
        registryModified = true;
      }
      for (const z of zipLinks) discoveredZips.push({ zipLink: z, portal });
      console.log(`  → Discovered ${papers.length} paper(s), ${zipLinks.length} zip archive(s).`);
    }
  }

  // Layer-1 Deduplication across ALL portals & mirrors (official > public_archive, keyed > unkeyed)
  const dedupedSources = deduplicateSourceEntries(candidatePool);
  if (registryModified && !dryRun) {
    sourcesJson.papers = dedupedSources;
    await fs.writeFile(SOURCES_PATH, JSON.stringify(sourcesJson, null, 2) + '\n');
  }

  // 3) Batched incremental ingestion (last 10 years, newest first)
  let syncedCount = 0;
  let skippedDupes = 0;
  let failedCount = 0;
  let remainingPending = 0;

  const activeSources = dedupedSources
    .filter((entry) => examFilter === 'ALL' || entry.examType === examFilter)
    .filter((entry) => {
      const y = Number(entry.year);
      return !Number.isFinite(y) || (y >= minYear && y <= maxYear);
    });

  const toProcess = [];
  for (const entry of activeSources) {
    const alreadyExists = diskIds.has(entry.id) || (entry.canonicalKey && existingCanonicalKeys.has(entry.canonicalKey));
    if (alreadyExists && !force) continue;
    if (toProcess.length >= maxPapers) {
      remainingPending += 1;
      continue;
    }
    toProcess.push(entry);
  }

  let cursor = 0;
  const runWorker = async () => {
    while (cursor < toProcess.length) {
      const idx = cursor;
      cursor += 1;
      const entry = toProcess[idx];
      try {
        const qBuf = await fetchPublicBuffer(entry.questionPaperUrl, 'questionPaperUrl', 45000);
        const kBuf = entry.answerKeyUrl
          ? await fetchPublicBuffer(entry.answerKeyUrl, 'answerKeyUrl', 30000).catch(() => null)
          : null;
        const result = await ingestFromBuffers(entry, qBuf, kBuf, seenHashes, {
          mode,
          canRasterize,
          dryRun,
        });
        if (result) {
          diskIds.add(entry.id);
          if (entry.canonicalKey) existingCanonicalKeys.add(entry.canonicalKey);
          syncedCount += 1;
        } else {
          skippedDupes += 1;
        }
      } catch (err) {
        failedCount += 1;
        console.error(`  ✗ Failed ${entry.id}: ${err.message}`);
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, toProcess.length)) }, () => runWorker()),
  );

  // 4) Unpack & ingest .zip archives if budget remains
  if (canUnzip && syncedCount < maxPapers && discoveredZips.length > 0) {
    for (const { zipLink, portal } of discoveredZips) {
      if (syncedCount >= maxPapers) break;
      const addedFromZip = await ingestZipArchive(
        zipLink,
        portal,
        existingCanonicalKeys,
        seenHashes,
        {
          minYear,
          maxYear,
          remainingBudget: maxPapers - syncedCount,
          mode,
          canRasterize,
          dryRun,
        },
      );
      syncedCount += addedFromZip;
    }
  }

  if (!dryRun) {
    await rebuildIndex();
  }

  console.log(
    `\nSummary (${minYear}–present): ${syncedCount} synced, ${skippedDupes} duplicate(s) skipped, ${failedCount} failed, ${remainingPending} queued for next run.`,
  );
  if (failedCount > 0 && syncedCount === 0 && (args.flags.has('add-url') || args.values['question-url'])) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
