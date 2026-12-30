#!/usr/bin/env node
/**
 * Build-time SEO Generator for ExamHall CBT (https://examhall.kencha.pro)
 * 1) Injects real semantic, Googlebot-crawlable HTML inside #root of dist/index.html
 *    (cleanly replaced on React mount in browsers, 100% readable by crawlers & LLMs).
 * 2) Pre-renders static exam hub landing pages under dist/exams/<slug>/index.html
 *    and dist/pdf-to-mock/index.html listing synced official papers & direct launch links.
 * 3) Generates valid XML sitemap at both public/sitemap.xml and dist/sitemap.xml.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');
const SITE_URL = 'https://examhall.kencha.pro';
const GA4_ID = 'G-PHTP72YZYK';
const OG_IMAGE = `${SITE_URL}/og-card.png`;

const EXAM_HUBS = [
  {
    slug: 'gate',
    examType: 'GATE',
    path: '/exams/gate/',
    title: 'GATE Previous Year Papers (2021–2026) — Free Online CBT Simulator | ExamHall CBT',
    heading: 'GATE Official Previous Year Papers & CBT Simulator',
    description:
      'Practice 160+ real official GATE previous-year question papers (CS, DA, EC, EE, ME, CE & more) with official MCQ/MSQ/NAT answer keys and a draggable GATE Virtual Scientific Calculator—100% free and offline.',
    skin: 'GATE CBT Skin + Virtual Scientific Calculator',
    marking: '1-mark MCQ (+1 / -1/3), 2-mark MCQ (+2 / -2/3), MSQ & NAT (0 negative)',
    priority: '0.9',
  },
  {
    slug: 'jee-advanced',
    examType: 'JEE_ADV',
    path: '/exams/jee-advanced/',
    title: 'JEE Advanced Previous Year Papers (English & Hindi) — Free CBT Simulator | ExamHall CBT',
    heading: 'JEE Advanced Official Previous Year Papers (English & Hindi)',
    description:
      'Solve official IIT JEE Advanced Paper 1 & Paper 2 previous-year question papers in English and Hindi on an authentic NTA CBT interface with timer, question palette, and Mistake Book export.',
    skin: 'NTA CBT Skin (5-shape Question Palette + NAT Keypad)',
    marking: 'Physics, Chemistry & Mathematics — Official IIT Paper 1 & Paper 2 format',
    priority: '0.9',
  },
  {
    slug: 'jee-main',
    examType: 'JEE_MAIN',
    path: '/exams/jee-main/',
    title: 'JEE Main Free Mock Test & NTA CBT Simulator (Offline PWA) | ExamHall CBT',
    heading: 'JEE Main NTA CBT Simulator & PDF-to-Mock Practice',
    description:
      'Practice JEE Main Physics, Chemistry & Mathematics with an authentic NTA CBT skin (+4/-1 MCQ, +4/0 NAT), on-screen numerical keypad, time-trap analytics, or drop any JEE Main PDF privately.',
    skin: 'NTA CBT Skin (Exact 5-Shape Palette + Numerical Keypad)',
    marking: '+4 for correct MCQ/NAT, -1 for wrong MCQ, 0 negative for NAT',
    priority: '0.8',
  },
  {
    slug: 'neet-ug',
    examType: 'NEET_UG',
    path: '/exams/neet-ug/',
    title: 'NEET UG Free Offline Practice & PDF-to-CBT Simulator | ExamHall CBT',
    heading: 'NEET UG Practice Simulator & Private PDF-to-Mock Converter',
    description:
      'Convert any NEET UG Physics, Chemistry & Biology PDF into a timed NTA CBT mock test privately in your browser—supports English, Hindi & regional languages, OMR answer keys, and Mistake Book PDF export.',
    skin: 'NTA CBT Skin (+4 / -1 Marking)',
    marking: '+4 correct, -1 wrong across Physics, Chemistry & Biology',
    priority: '0.8',
  },
  {
    slug: 'ssc-cgl',
    examType: 'SSC_CGL',
    path: '/exams/ssc-cgl/',
    title: 'SSC CGL, Banking & RRB TCS-iON CBT Simulator (Free & Offline) | ExamHall CBT',
    heading: 'SSC CGL, Banking & RRB TCS-iON CBT Simulator',
    description:
      'Practice SSC CGL Tier-1, CHSL, Banking & RRB exams on an authentic blue TCS-iON two-pane interface with +2/-0.5 marking, smooth PDF zoom, instant auto-save, and Mistake Book export.',
    skin: 'TCS-iON CBT Skin (Two-Pane Layout + Instant Reload Resume)',
    marking: 'SSC CGL (+2 / -0.5) and Banking / RRB (+1 / -0.25)',
    priority: '0.8',
  },
  {
    slug: 'upsc',
    examType: 'UPSC',
    path: '/exams/upsc/',
    title: 'UPSC CSE Prelims & State PSC Free CBT Practice Simulator | ExamHall CBT',
    heading: 'UPSC CSE Prelims & State PSC Practice Simulator',
    description:
      'Turn UPSC GS Paper 1, CSAT, or State PSC Prelims PDFs into timed CBT mock tests locally in your browser with +2/-0.67 marking, time-per-question analytics, and printable Mistake Books.',
    skin: 'TCS-iON / NTA CBT Skin (+2 / -0.67 Marking)',
    marking: '+2 correct, -1/3 (-0.67) negative marking',
    priority: '0.7',
  },
];

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ga4Snippet() {
  return `<!-- Google tag (gtag.js) -->
    <script async src="https://www.googletagmanager.com/gtag/js?id=${GA4_ID}"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', '${GA4_ID}');
    </script>`;
}

function buildStaticPageHtml({ canonicalUrl, title, description, schemaJson, bodyHtml }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#1e3a8a" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${canonicalUrl}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2" />
    <link rel="apple-touch-icon" sizes="192x192" href="/icons/icon-192.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="ExamHall CBT — Kencha's Lab" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:image" content="${OG_IMAGE}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${OG_IMAGE}" />
    <script type="application/ld+json">${JSON.stringify(schemaJson)}</script>
    ${ga4Snippet()}
    <style>
      body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f8fafc;color:#0f172a;line-height:1.6}
      header{background:#0f172a;color:#fff;padding:16px 20px;border-bottom:1px solid #1e293b}
      header a{color:#93c5fd;text-decoration:none;font-weight:700}
      main{max-width:1040px;margin:0 auto;padding:28px 20px 56px}
      .hero{background:linear-gradient(135deg,#10233d,#1a3a63);color:#fff;border-radius:16px;padding:28px;margin-bottom:24px}
      .hero h1{margin:0 0 10px;font-size:28px;line-height:1.25}
      .hero p{margin:0 0 16px;color:#cbd5e1;font-size:15px}
      .cta{display:inline-block;background:#16a34a;color:#fff;padding:11px 20px;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px}
      .cta-alt{display:inline-block;background:#fff;color:#0f172a;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:700;font-size:14px;margin-left:10px}
      .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;margin-top:16px}
      .card{background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:8px}
      .card h3{margin:0;font-size:15px;color:#0f172a}
      .meta{font-size:12px;color:#475569}
      .badge{display:inline-block;font-size:11px;font-weight:700;background:#e0e7ff;color:#3730a3;padding:2px 8px;border-radius:999px;margin-right:6px}
      .btn-sm{display:inline-block;text-align:center;background:#1e3a8a;color:#fff;padding:8px 12px;border-radius:8px;text-decoration:none;font-size:12px;font-weight:700}
      footer{border-top:1px solid #cbd5e1;background:#fff;padding:20px;text-align:center;font-size:13px;color:#475569}
      footer a{color:#1d4ed8;text-decoration:none;font-weight:600}
      nav.crumbs{font-size:13px;margin-bottom:14px;color:#475569}
      nav.crumbs a{color:#1d4ed8;text-decoration:none}
    </style>
  </head>
  <body>
    <header>
      <div style="max-width:1040px;margin:0 auto;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <a href="/" style="color:#fff;font-size:18px;display:inline-flex;align-items:center;gap:10px">
          <img src="/favicon.svg?v=2" alt="" width="30" height="30" style="border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:#f8fafc;display:block;object-fit:contain" />
          <span>ExamHall CBT</span>
        </a>
        <div style="display:flex;gap:16px;font-size:13px;flex-wrap:wrap">
          <a href="/exams/gate/">GATE</a>
          <a href="/exams/jee-advanced/">JEE Advanced</a>
          <a href="/exams/jee-main/">JEE Main</a>
          <a href="/exams/neet-ug/">NEET UG</a>
          <a href="/exams/ssc-cgl/">SSC CGL</a>
          <a href="/pdf-to-mock/">PDF → Mock</a>
          <a href="https://kencha.pro/" rel="noopener">Kencha's Lab</a>
        </div>
      </div>
    </header>
    <main>${bodyHtml}</main>
    <footer>
      <div style="display:inline-flex;align-items:center;gap:8px;margin-bottom:8px">
        <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#94a3b8">Part of</span>
        <a href="https://kencha.pro/" rel="noopener" aria-label="Kencha's Lab (kencha.pro)" style="display:inline-flex;align-items:center">
          <img src="/icons/kencha-lockup-light.svg" alt="Kencha's Lab" style="height:26px;width:auto;display:block" />
        </a>
      </div>
      <p style="margin:0">
        <strong>ExamHall CBT</strong> — 100% Client-Side, Zero-Login, Offline-First Exam Simulator (MIT License) •
        <a href="https://kencha.pro/" rel="noopener">kencha.pro</a> •
        <a href="https://github.com/Narendra-LV/ExamHall-CBT" rel="noopener">GitHub</a>
      </p>
    </footer>
  </body>
</html>`;
}

async function main() {
  const indexJsonPath = path.join(PUBLIC_DIR, 'papers', 'index.json');
  const catalog = JSON.parse(await fs.readFile(indexJsonPath, 'utf8'));
  const papers = Array.isArray(catalog.papers) ? catalog.papers : [];
  const today = new Date().toISOString().slice(0, 10);

  // 1. Pre-render exam hub static pages under dist/exams/<slug>/index.html
  for (const hub of EXAM_HUBS) {
    const hubPapers = papers.filter((p) => p.examType === hub.examType);
    const years = [...new Set(hubPapers.map((p) => p.year).filter(Boolean))].sort((a, b) => Number(b) - Number(a));
    const languages = [...new Set(hubPapers.map((p) => p.language || 'English'))];

    const cardsHtml =
      hubPapers.length > 0
        ? `<section>
            <h2>Available Official ${escapeHtml(hub.examType.replace(/_/g, ' '))} Papers (${hubPapers.length})</h2>
            <p class="meta">Years: ${escapeHtml(years.join(', '))} • Languages: ${escapeHtml(languages.join(', '))}</p>
            <div class="grid">
              ${hubPapers
                .map(
                  (p) => `<article class="card">
                <div>
                  <span class="badge">${escapeHtml(p.year || '')}</span>
                  <span class="badge" style="background:#fef3c7;color:#92400e">${escapeHtml(p.language || 'English')}</span>
                  <h3 style="margin-top:8px">${escapeHtml(p.title)}</h3>
                  <p class="meta">${p.questionCount} Questions • ${p.totalMarks} Marks • ${p.durationMinutes} min</p>
                  <p class="meta">Source: ${escapeHtml(p.officialSource?.authority || 'Official Archive')}</p>
                </div>
                <a class="btn-sm" href="/?paper=${encodeURIComponent(p.id)}">Start Timed CBT Mock →</a>
              </article>`,
                )
                .join('\n')}
            </div>
          </section>`
        : `<section>
            <h2>Start Practicing ${escapeHtml(hub.examType.replace(/_/g, ' '))} Right Now</h2>
            <p>Launch our built-in practice mock on the ${escapeHtml(hub.skin)}, or drop any official or coaching ${escapeHtml(hub.examType.replace(/_/g, ' '))} PDF privately in your browser to convert it into a timed CBT exam with automatic question cropping and Mistake Book export.</p>
          </section>`;

    const bodyHtml = `
      <nav class="crumbs"><a href="/">Home</a> › <span>${escapeHtml(hub.heading)}</span></nav>
      <div class="hero">
        <h1>${escapeHtml(hub.heading)}</h1>
        <p>${escapeHtml(hub.description)}</p>
        <p style="font-size:13px;color:#bae6fd"><strong>Interface:</strong> ${escapeHtml(hub.skin)} • <strong>Marking:</strong> ${escapeHtml(hub.marking)}</p>
        <a class="cta" href="/?exam=${encodeURIComponent(hub.examType)}">Open Interactive CBT Simulator</a>
        <a class="cta-alt" href="/?tab=pdf">Drop Your Own PDF → Mock</a>
      </div>
      ${cardsHtml}
    `;

    const schemaJson = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: hub.heading,
      description: hub.description,
      url: `${SITE_URL}${hub.path}`,
      isPartOf: {
        '@type': 'WebSite',
        name: 'ExamHall CBT',
        url: `${SITE_URL}/`,
      },
      numberOfItems: hubPapers.length,
    };

    const html = buildStaticPageHtml({
      canonicalUrl: `${SITE_URL}${hub.path}`,
      title: hub.title,
      description: hub.description,
      schemaJson,
      bodyHtml,
    });

    const outDir = path.join(DIST_DIR, 'exams', hub.slug);
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'index.html'), html);
  }

  // 2. Pre-render /pdf-to-mock/ landing page
  const pdfLandingHtml = buildStaticPageHtml({
    canonicalUrl: `${SITE_URL}/pdf-to-mock/`,
    title: 'Convert Any Question Paper PDF to a Timed CBT Mock Test (100% Private) | ExamHall CBT',
    description:
      'Turn any JEE Main, NEET UG, SSC CGL, GATE, UPSC, or State CET PDF into an interactive timed CBT mock test locally in your browser—1-column & 2-column auto-cropping, scanned PDF fallback, OMR answer key parser, and Mistake Book export.',
    schemaJson: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'ExamHall CBT PDF-to-Mock Converter',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Any (Web PWA)',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      url: `${SITE_URL}/pdf-to-mock/`,
    },
    bodyHtml: `
      <nav class="crumbs"><a href="/">Home</a> › <span>PDF to CBT Mock Converter</span></nav>
      <div class="hero">
        <h1>Convert Any Question Paper PDF into a Timed CBT Mock Test</h1>
        <p>Drop any coaching test series or official previous-year PDF. ExamHall CBT renders pages sequentially inside your browser (never uploaded to any server), detects 1-column and 2-column layouts, preserves math formulas, diagrams, and Hindi/English text, and lets you take the test on authentic NTA, TCS-iON, or GATE skins.</p>
        <a class="cta" href="/?tab=pdf">Launch Private PDF Converter →</a>
      </div>
      <section class="grid">
        <div class="card"><h3>Smart Column-Aware Cropper</h3><p class="meta">Auto-detects 1-column &amp; 2-column exam layouts, locates Q.1 / 1. / Question Number / प्र. 1 anchors, and supports scanned PDFs.</p></div>
        <div class="card"><h3>Quick Crop Review Scrubber</h3><p class="meta">1-click Merge, Split slider, live Top/Bottom bound nudges, Delete + Undo, and section assignment before starting.</p></div>
        <div class="card"><h3>Universal Answer Key Parser</h3><p class="meta">Auto-detects trailing answer key pages, quick-paste (1A 2C 3D), or OMR tap-grid—even after finishing the exam.</p></div>
        <div class="card"><h3>Mistake Book &amp; Anki Export</h3><p class="meta">Export wrong &amp; unattempted questions (with embedded PDF images) to printable PDF, direct .pdf, Anki .tsv, or .csv.</p></div>
      </section>
    `,
  });
  await fs.mkdir(path.join(DIST_DIR, 'pdf-to-mock'), { recursive: true });
  await fs.writeFile(path.join(DIST_DIR, 'pdf-to-mock', 'index.html'), pdfLandingHtml);

  // 3. Inject real Googlebot-crawlable semantic HTML inside <div id="root"> of dist/index.html
  const distIndexPath = path.join(DIST_DIR, 'index.html');
  let distIndexHtml = await fs.readFile(distIndexPath, 'utf8');

  const featuredPapers = papers
    .filter((p) => ['2026', '2025', '2024'].includes(p.year) && /cs1|cs2|da|ec|ee|p1|p2/i.test(p.id))
    .slice(0, 18);

  const crawlableRootFallback = `<div id="root">
      <div style="max-width:1040px;margin:0 auto;padding:24px 16px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#0f172a">
        <header style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:14px;margin-bottom:24px">
          <span style="display:inline-flex;align-items:center;gap:10px">
            <img src="/icons/icon.svg?v=2" alt="ExamHall CBT" width="32" height="32" style="border-radius:8px;border:1px solid #e2e8f0;background:#f8fafc" />
            <strong>ExamHall CBT</strong>
          </span>
          <nav aria-label="Exam categories" style="display:flex;gap:14px;flex-wrap:wrap;font-size:14px">
            <a href="/exams/gate/">GATE PYQs</a>
            <a href="/exams/jee-advanced/">JEE Advanced PYQs</a>
            <a href="/exams/jee-main/">JEE Main</a>
            <a href="/exams/neet-ug/">NEET UG</a>
            <a href="/exams/ssc-cgl/">SSC CGL</a>
            <a href="/exams/upsc/">UPSC</a>
            <a href="/pdf-to-mock/">PDF to Mock</a>
            <a href="https://kencha.pro/" rel="noopener">Kencha's Lab</a>
          </nav>
        </header>
        <main>
          <h1>ExamHall CBT — Free Offline Competitive Exam Simulator &amp; 10-Year PYQ Archive</h1>
          <p>
            Practice JEE Main, JEE Advanced, NEET UG, GATE, SSC CGL, Banking, UPSC, and State CET/PSC exams
            in authentic <strong>NTA</strong>, <strong>TCS-iON</strong>, and <strong>GATE</strong> CBT interfaces—100% client-side,
            zero login, zero ads, and offline-ready with IndexedDB persistence.
          </p>
          <section>
            <h2>Explore Official Previous-Year Exam Archives (${papers.length} Real Papers)</h2>
            <ul>
              ${EXAM_HUBS.map(
                (h) =>
                  `<li><a href="${h.path}"><strong>${escapeHtml(h.heading)}</strong></a> — ${escapeHtml(h.description)}</li>`,
              ).join('\n              ')}
              <li><a href="/pdf-to-mock/"><strong>Private PDF-to-CBT Mock Converter</strong></a> — Drop any question paper PDF locally on your device.</li>
            </ul>
          </section>
          <section>
            <h2>Featured Recent Official Papers</h2>
            <ul>
              ${featuredPapers
                .map(
                  (p) =>
                    `<li><a href="/?paper=${encodeURIComponent(p.id)}">${escapeHtml(p.title)} (${escapeHtml(p.language || 'English')}, ${p.questionCount} Qs)</a></li>`,
                )
                .join('\n              ')}
            </ul>
          </section>
        </main>
        <footer style="margin-top:32px;border-top:1px solid #e2e8f0;padding-top:16px;font-size:13px;color:#475569;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <span>Part of</span>
          <a href="https://kencha.pro/" rel="noopener" aria-label="Kencha's Lab (kencha.pro)">
            <img src="/icons/kencha-lockup-light.svg" alt="Kencha's Lab" style="height:26px;width:auto;vertical-align:middle" />
          </a>
          <span>• Open-Source MIT License</span>
        </footer>
      </div>
    </div>`;

  if (distIndexHtml.includes('<div id="root"></div>')) {
    distIndexHtml = distIndexHtml.replace('<div id="root"></div>', crawlableRootFallback);
    await fs.writeFile(distIndexPath, distIndexHtml);
  }

  // 4. Generate sitemap.xml in both public/ and dist/
  const urls = [
    { loc: `${SITE_URL}/`, priority: '1.0', changefreq: 'daily' },
    ...EXAM_HUBS.map((h) => ({ loc: `${SITE_URL}${h.path}`, priority: h.priority, changefreq: 'weekly' })),
    { loc: `${SITE_URL}/pdf-to-mock/`, priority: '0.8', changefreq: 'monthly' },
  ];

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>
`;

  await fs.writeFile(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml);
  await fs.writeFile(path.join(DIST_DIR, 'sitemap.xml'), sitemapXml);

  console.log(
    `✓ Generated crawlable root HTML, ${EXAM_HUBS.length + 1} static exam landing pages, and sitemap.xml (${urls.length} URLs).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
