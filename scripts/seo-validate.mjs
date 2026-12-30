#!/usr/bin/env node
/**
 * Validates built SEO artifacts in dist/ before deployment or IndexNow ping.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const DIST_DIR = path.join(ROOT, 'dist');
const SITE_URL = 'https://examhall.kencha.pro';

async function mustExist(relPath) {
  const full = path.join(DIST_DIR, relPath);
  await fs.access(full);
  return full;
}

async function main() {
  const errors = [];

  // 1. robots.txt
  try {
    const robots = await fs.readFile(await mustExist('robots.txt'), 'utf8');
    if (!robots.includes('Allow: /')) errors.push('robots.txt missing Allow: /');
    if (!robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`)) {
      errors.push('robots.txt missing canonical Sitemap URL');
    }
  } catch {
    errors.push('Missing dist/robots.txt');
  }

  // 2. sitemap.xml
  let sitemapUrls = [];
  try {
    const xml = await fs.readFile(await mustExist('sitemap.xml'), 'utf8');
    sitemapUrls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
    if (!sitemapUrls.includes(`${SITE_URL}/`)) errors.push('sitemap.xml missing homepage URL');
    if (sitemapUrls.length < 7) errors.push(`sitemap.xml expected >= 7 URLs, found ${sitemapUrls.length}`);
  } catch {
    errors.push('Missing dist/sitemap.xml');
  }

  // 3. llms.txt & favicon.svg & _headers
  try {
    const llms = await fs.readFile(await mustExist('llms.txt'), 'utf8');
    if (!llms.includes('ExamHall CBT') || !llms.includes('kencha.pro')) {
      errors.push('llms.txt missing ExamHall CBT or kencha.pro summary');
    }
  } catch {
    errors.push('Missing dist/llms.txt');
  }

  try {
    await mustExist('favicon.svg');
  } catch {
    errors.push('Missing dist/favicon.svg');
  }

  try {
    const headers = await fs.readFile(await mustExist('_headers'), 'utf8');
    if (!headers.includes('googletagmanager.com') || !headers.includes('google-analytics.com')) {
      errors.push('dist/_headers CSP must allow Google Analytics & GTM');
    }
  } catch {
    errors.push('Missing dist/_headers');
  }

  // 4. og-card.png (verify PNG magic bytes + 1200x630 IHDR dimensions!)
  try {
    const ogBuf = await fs.readFile(await mustExist('og-card.png'));
    const isPng =
      ogBuf.length > 24 &&
      ogBuf[0] === 0x89 &&
      ogBuf[1] === 0x50 &&
      ogBuf[2] === 0x4e &&
      ogBuf[3] === 0x47;
    if (!isPng) {
      errors.push('dist/og-card.png is not a valid PNG file');
    } else {
      const width = ogBuf.readUInt32BE(16);
      const height = ogBuf.readUInt32BE(20);
      if (width !== 1200 || height !== 630) {
        errors.push(`dist/og-card.png dimensions must be 1200x630 (got ${width}x${height})`);
      }
    }
  } catch {
    errors.push('Missing dist/og-card.png');
  }

  // 5. IndexNow 32-hex key file
  const distFiles = await fs.readdir(DIST_DIR);
  const keyFile = distFiles.find((f) => /^[a-f0-9]{32}\.txt$/i.test(f));
  if (!keyFile) {
    errors.push('Missing IndexNow <32-hex>.txt file in dist/');
  } else {
    const keyBody = (await fs.readFile(path.join(DIST_DIR, keyFile), 'utf8')).trim();
    if (keyBody !== keyFile.replace(/\.txt$/i, '')) {
      errors.push(`IndexNow file ${keyFile} content does not match filename`);
    }
  }

  // 6. dist/index.html checks (meta, canonical, JSON-LD, OG/Twitter, GA4, kencha.pro, crawlable H1)
  try {
    const html = await fs.readFile(await mustExist('index.html'), 'utf8');
    const checks = [
      ['<title>', /<title>[^<]+<\/title>/i],
      ['meta description', /<meta\s+name="description"\s+content="[^"]+"/i],
      ['canonical link', new RegExp(`<link\\s+rel="canonical"\\s+href="${SITE_URL}/"`, 'i')],
      ['favicon.svg?v=2', /href="\/favicon\.svg\?v=2"/i],
      ['JSON-LD WebApplication', /application\/ld\+json/i],
      ['og:image', new RegExp(`${SITE_URL}/og-card\\.png`, 'i')],
      ['twitter:card', /name="twitter:card"/i],
      ['GA4 G-PHTP72YZYK', /G-PHTP72YZYK/],
      ['kencha.pro backlink', /https:\/\/kencha\.pro/i],
      ['crawlable H1 inside #root', /<h1>ExamHall CBT/i],
    ];
    for (const [label, re] of checks) {
      if (!re.test(html)) errors.push(`dist/index.html missing ${label}`);
    }
  } catch {
    errors.push('Missing dist/index.html');
  }

  // 7. Verify every sitemap subpage exists in dist/
  for (const url of sitemapUrls) {
    const rel = new URL(url).pathname;
    if (rel === '/') continue;
    const expected = path.join(rel.replace(/^\/+/, ''), 'index.html');
    try {
      const subHtml = await fs.readFile(await mustExist(expected), 'utf8');
      if (!subHtml.includes('<h1')) errors.push(`dist/${expected} missing <h1>`);
      if (!subHtml.includes('G-PHTP72YZYK')) errors.push(`dist/${expected} missing GA4 tag`);
    } catch {
      errors.push(`Sitemap URL ${url} missing pre-rendered file dist/${expected}`);
    }
  }

  if (errors.length > 0) {
    console.error('SEO validation FAILED:');
    for (const e of errors) console.error(`  ✗ ${e}`);
    process.exit(1);
  }

  console.log(
    `✓ SEO validation passed (${sitemapUrls.length} sitemap URLs, 1200x630 og-card.png, IndexNow key ${keyFile}, GA4 + CSP + crawlable HTML verified).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
