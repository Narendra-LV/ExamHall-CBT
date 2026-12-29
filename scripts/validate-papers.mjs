#!/usr/bin/env node
/**
 * Validates scripts/official-portals.json, scripts/sources.json, public/papers/index.json,
 * and every ingested paper JSON under public/papers/.
 * Enforces HTTPS public source URLs, schema integrity, and ZERO duplicates
 * (by id, canonicalKey, and SHA-256 contentHash).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { isAllowedPaperSourceUrl, validateOfficialPaper } from './lib/pipelineCore.mjs';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const PORTALS_PATH = path.join(ROOT, 'scripts', 'official-portals.json');
const SOURCES_PATH = path.join(ROOT, 'scripts', 'sources.json');
const PUBLIC_PAPERS_DIR = path.join(ROOT, 'public', 'papers');
const INDEX_PATH = path.join(PUBLIC_PAPERS_DIR, 'index.json');

async function main() {
  const errors = [];

  // 1. Validate portals config
  const portals = JSON.parse(await fs.readFile(PORTALS_PATH, 'utf8'));
  for (const portal of portals.portals ?? []) {
    if (!isAllowedPaperSourceUrl(portal.portalUrl, true)) {
      errors.push(`official-portals.json: invalid portalUrl "${portal.portalUrl}"`);
    }
    for (const extraUrl of portal.extraUrls ?? []) {
      if (!isAllowedPaperSourceUrl(extraUrl, true)) {
        errors.push(`official-portals.json: invalid extraUrl "${extraUrl}"`);
      }
    }
  }

  // 2. Validate sources registry & ensure zero duplicate canonical keys
  const sources = JSON.parse(await fs.readFile(SOURCES_PATH, 'utf8'));
  const sourceKeys = new Set();
  for (const s of sources.papers ?? []) {
    if (!isAllowedPaperSourceUrl(s.questionPaperUrl, true)) {
      errors.push(`sources.json (${s.id}): invalid questionPaperUrl "${s.questionPaperUrl}"`);
    }
    if (s.answerKeyUrl && !isAllowedPaperSourceUrl(s.answerKeyUrl, true)) {
      errors.push(`sources.json (${s.id}): invalid answerKeyUrl "${s.answerKeyUrl}"`);
    }
    if (s.canonicalKey) {
      if (sourceKeys.has(s.canonicalKey)) {
        errors.push(`sources.json: duplicate canonicalKey "${s.canonicalKey}"`);
      }
      sourceKeys.add(s.canonicalKey);
    }
  }

  // 3. Validate index.json & all paper JSONs under public/papers/ (zero duplicates!)
  const index = JSON.parse(await fs.readFile(INDEX_PATH, 'utf8'));
  if (!Array.isArray(index.papers)) {
    errors.push('public/papers/index.json: "papers" must be an array.');
  }

  const diskFiles = (await fs.readdir(PUBLIC_PAPERS_DIR)).filter(
    (f) => f.endsWith('.json') && f !== 'index.json',
  );

  const seenIds = new Set();
  const seenCanonicalKeys = new Set();
  const seenContentHashes = new Set();

  for (const file of diskFiles) {
    const paper = JSON.parse(await fs.readFile(path.join(PUBLIC_PAPERS_DIR, file), 'utf8'));
    const res = validateOfficialPaper(paper, {
      minQuestions: 5,
      requireOfficialSource: true,
      allowPublicMirrors: true,
    });
    if (!res.valid) {
      errors.push(`public/papers/${file}: ${res.errors.join('; ')}`);
    }

    if (seenIds.has(paper.id)) {
      errors.push(`public/papers/${file}: duplicate paper id "${paper.id}"`);
    }
    seenIds.add(paper.id);

    const cKey = paper.officialSource?.canonicalKey;
    if (cKey) {
      if (seenCanonicalKeys.has(cKey)) {
        errors.push(`public/papers/${file}: duplicate canonicalKey "${cKey}"`);
      }
      seenCanonicalKeys.add(cKey);
    }

    const cHash = paper.officialSource?.contentHash;
    if (cHash) {
      if (seenContentHashes.has(cHash)) {
        errors.push(`public/papers/${file}: duplicate PDF contentHash "${cHash.slice(0, 12)}"`);
      }
      seenContentHashes.add(cHash);
    }

    const indexed = (index.papers ?? []).some((e) => e.id === paper.id);
    if (!indexed) {
      errors.push(`public/papers/${file}: missing entry in public/papers/index.json`);
    }
  }

  for (const entry of index.papers ?? []) {
    const expectedFile = path.basename(entry.paperPath || '');
    if (!diskFiles.includes(expectedFile)) {
      errors.push(`public/papers/index.json: references missing file "${entry.paperPath}"`);
    }
    if (!entry.officialSource || !isAllowedPaperSourceUrl(entry.officialSource.questionPaperUrl, true)) {
      errors.push(`public/papers/index.json (${entry.id}): missing or invalid source URL`);
    }
  }

  if (errors.length > 0) {
    console.error('PYQ catalog validation FAILED:');
    for (const err of errors) console.error(`  ✗ ${err}`);
    process.exit(1);
  }

  console.log(
    `✓ Validated ${(portals.portals ?? []).length} portal(s), ${(sources.papers ?? []).length} source(s), and ${diskFiles.length} unique paper(s) (0 duplicates).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
