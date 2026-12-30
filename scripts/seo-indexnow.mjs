#!/usr/bin/env node
/**
 * Submits all URLs in sitemap.xml for examhall.kencha.pro to IndexNow.
 * Usage:
 *   node scripts/seo-indexnow.mjs [--dry-run]
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');
const HOST = 'examhall.kencha.pro';
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

async function findIndexNowKey() {
  const files = await fs.readdir(PUBLIC_DIR);
  const keyFile = files.find((f) => /^[a-f0-9]{32}\.txt$/i.test(f));
  if (!keyFile) {
    throw new Error('No 32-hex IndexNow key file (<32-hex>.txt) found in public/.');
  }
  const expectedKey = keyFile.replace(/\.txt$/i, '');
  const content = (await fs.readFile(path.join(PUBLIC_DIR, keyFile), 'utf8')).trim();
  if (content !== expectedKey) {
    throw new Error(`IndexNow key mismatch: ${keyFile} contains "${content}" instead of "${expectedKey}".`);
  }
  return { key: expectedKey, keyFile };
}

async function readSitemapUrls() {
  const candidates = [path.join(DIST_DIR, 'sitemap.xml'), path.join(PUBLIC_DIR, 'sitemap.xml')];
  let xml = '';
  for (const p of candidates) {
    try {
      xml = await fs.readFile(p, 'utf8');
      break;
    } catch {
      // try next
    }
  }
  if (!xml) {
    throw new Error('Could not find sitemap.xml in dist/ or public/. Run npm run build first.');
  }
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const { key, keyFile } = await findIndexNowKey();
  const urlList = await readSitemapUrls();

  if (urlList.length === 0) {
    throw new Error('No URLs found in sitemap.xml.');
  }

  const payload = {
    host: HOST,
    key,
    keyLocation: `https://${HOST}/${keyFile}`,
    urlList,
  };

  if (dryRun) {
    console.log('IndexNow dry-run payload:', JSON.stringify(payload, null, 2));
    return;
  }

  const res = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });

  const bodyText = await res.text().catch(() => '');
  console.log(`IndexNow response: HTTP ${res.status} (${urlList.length} URLs submitted)`);
  if (bodyText) console.log(bodyText);

  if (res.status !== 200 && res.status !== 202) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
