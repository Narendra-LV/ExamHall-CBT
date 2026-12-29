/**
 * Shared pure logic for ExamHall CBT's automated 10-year PYQ sourcing pipeline.
 * - Rolling 10-year default window (2016–present)
 * - Supports Tier-1 official government portals (*.gov.in, *.nic.in, *.ac.in)
 *   AND Tier-2 open public-domain archives (GitHub, Archive.org, Hugging Face, etc.)
 * - Enforces 2-layer deduplication:
 *   1) Canonical exam-paper key (examType + year + normalized shift/paper/code)
 *      with priority merging (official beats mirror, keyed beats unkeyed)
 *   2) SHA-256 content hash deduplication
 */

export const DEFAULT_MIN_YEAR = 2016;
export const DEFAULT_MAX_YEAR = 2035;

export const OFFICIAL_DOMAIN_SUFFIXES = [
  '.gov.in',
  '.nic.in',
  '.ac.in',
  '.edu.in',
];

export const OFFICIAL_EXACT_HOSTS = [
  'nta.ac.in',
  'nta.gov.in',
  'upsc.gov.in',
  'ssc.gov.in',
  'ssc.nic.in',
  'jeeadv.ac.in',
  'ibps.in',
];

export const PUBLIC_ARCHIVE_HOSTS = [
  'github.com',
  'raw.githubusercontent.com',
  'gist.githubusercontent.com',
  'api.github.com',
  'archive.org',
  'huggingface.co',
  'cdn.jsdelivr.net',
  'wikimedia.org',
  'upload.wikimedia.org',
];

export const VALID_EXAM_TYPES = [
  'JEE_MAIN',
  'JEE_ADV',
  'NEET_UG',
  'SSC_CGL',
  'GATE',
  'UPSC',
  'STATE_CET',
  'STATE_PSC',
  'CUSTOM',
];

const LANGUAGE_PATTERNS = [
  { code: 'HI', label: 'Hindi', re: /\b(?:hindi|hin)\b|[\u0900-\u097F]/i },
  { code: 'KN', label: 'Kannada', re: /\b(?:kannada|kan)\b|[\u0C80-\u0CFF]/i },
  { code: 'TA', label: 'Tamil', re: /\b(?:tamil|tam)\b|[\u0B80-\u0BFF]/i },
  { code: 'TE', label: 'Telugu', re: /\b(?:telugu|tel)\b|[\u0C00-\u0C7F]/i },
  { code: 'MR', label: 'Marathi', re: /\b(?:marathi|mar)\b/i },
  { code: 'BN', label: 'Bengali', re: /\b(?:bengali|bangla|ben)\b|[\u0980-\u09FF]/i },
  { code: 'GU', label: 'Gujarati', re: /\b(?:gujarati|guj)\b|[\u0A80-\u0AFF]/i },
  { code: 'ML', label: 'Malayalam', re: /\b(?:malayalam|mal)\b|[\u0D00-\u0D7F]/i },
  { code: 'OR', label: 'Odia', re: /\b(?:odia|oriya|ori)\b/i },
  { code: 'PA', label: 'Punjabi', re: /\b(?:punjabi|panjabi|pun)\b/i },
  { code: 'AS', label: 'Assamese', re: /\b(?:assamese|asm)\b/i },
  { code: 'UR', label: 'Urdu', re: /\b(?:urdu|urd)\b/i },
];

export function detectLanguageFromText(text, fallback = 'English') {
  const normalized = String(text || '').replace(/[_/\\.-]+/g, ' ');
  if (/\bbilingual\b/i.test(normalized)) return { code: 'BI', label: 'Bilingual (EN/HI)' };
  for (const lang of LANGUAGE_PATTERNS) {
    if (lang.re.test(normalized)) return { code: lang.code, label: lang.label };
  }
  return { code: 'EN', label: fallback || 'English' };
}

const PRIVATE_IP_RE = /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?$)/;

export function isOfficialGovernmentUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host.includes('..') || host === 'localhost' || PRIVATE_IP_RE.test(host)) return false;
    if (OFFICIAL_EXACT_HOSTS.includes(host)) return true;
    return OFFICIAL_DOMAIN_SUFFIXES.some(
      (suffix) => host.endsWith(suffix) && host.length > suffix.length,
    );
  } catch {
    return false;
  }
}

export function isPublicArchiveUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host.includes('..') || host === 'localhost' || PRIVATE_IP_RE.test(host)) return false;
    return PUBLIC_ARCHIVE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

/**
 * Classifies a URL into 'official' | 'public_archive' | 'public_https' | 'rejected'.
 * Rejects non-HTTPS, localhost, private IPs, and invalid URLs.
 */
export function classifySourceUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return 'rejected';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return 'rejected';
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.') || host.includes('..') || host === 'localhost' || PRIVATE_IP_RE.test(host)) {
      return 'rejected';
    }
    if (isOfficialGovernmentUrl(rawUrl)) return 'official';
    if (isPublicArchiveUrl(rawUrl)) return 'public_archive';
    return 'public_https';
  } catch {
    return 'rejected';
  }
}

export function isAllowedPaperSourceUrl(rawUrl, allowPublicMirrors = true) {
  const tier = classifySourceUrl(rawUrl);
  if (tier === 'official') return true;
  if (allowPublicMirrors && (tier === 'public_archive' || tier === 'public_https')) return true;
  return false;
}

export function assertAllowedPaperSourceUrl(rawUrl, label = 'URL', allowPublicMirrors = true) {
  if (!isAllowedPaperSourceUrl(rawUrl, allowPublicMirrors)) {
    throw new Error(`Rejected invalid or unsafe ${label}: "${rawUrl}". Must be a valid public HTTPS URL.`);
  }
}

export function assertOfficialGovernmentUrl(rawUrl, label = 'URL') {
  if (!isOfficialGovernmentUrl(rawUrl)) {
    throw new Error(
      `Rejected non-official ${label}: "${rawUrl}". Only HTTPS official government / public academic domains (*.gov.in, *.nic.in, *.ac.in) are permitted.`,
    );
  }
}

function decodeURIComponentSafe(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 68);
}

/**
 * Infers 4-digit exam year (2000..2035) from URL pathname/filename/label FIRST
 * (ignoring hostname like "gate2026.iitg.ac.in" when the path itself says "/2024/" or "CS124S5").
 */
export function extractYearFromText(text, fallbackYear) {
  let str = String(text || '');
  // Strip scheme + hostname if it's a URL so "gate2026.iitg.ac.in/doc/2024/CS1.pdf" yields 2024, not 2026!
  let hostYear;
  try {
    const u = new URL(str.split(/\s+/)[0]);
    const hostMatches = [...u.hostname.matchAll(/(20[0-3][0-9])/g)].map((m) => Number(m[1]));
    if (hostMatches.length > 0) hostYear = String(Math.max(...hostMatches));
    str = `${u.pathname}${u.search} ${str.slice(str.split(/\s+/)[0].length)}`;
  } catch {
    // not a URL
  }

  const matches = [...str.matchAll(/(?:^|[^0-9])(20[0-3][0-9])(?:[^0-9]|$)/g)].map((m) =>
    Number(m[1]),
  );
  const valid = matches.filter((y) => y >= 2000 && y <= 2035);
  if (valid.length > 0) return String(Math.max(...valid));

  // Recognize 2-digit GATE session code filenames like "CS124S5.pdf" (24 -> 2024), "AE23S1.pdf" (23 -> 2023)
  const gateTwoDigit = str.match(/(?:^|[^A-Z0-9])[A-Z]{2}[12]?(1[6-9]|2[0-9])S\d/i);
  if (gateTwoDigit) return `20${gateTwoDigit[1]}`;

  if (fallbackYear) return String(fallbackYear);
  if (hostYear) return hostYear;
  return undefined;
}

/**
 * Classifies whether a discovered PDF link is an answer key, syllabus/brochure/appendix (skip),
 * or a question paper. Normalizes underscores/slashes/hyphens to spaces before matching!
 */
export function classifyOfficialPdfLink(url, label = '') {
  const combined = `${decodeURIComponentSafe(url)} ${label}`
    .replace(/[_/\\.-]+/g, ' ')
    .toLowerCase();

  if (
    /\b(syllabus|gatesyllabus|brochure|information\s*bulletin|appendix|annex|annexs|annexure|certificate|declaration|undertaking|format|admit\s*card|score\s*card|cut\s*off|merit\s*list|schedule|timetable|instruction|notice|corrigendum|faq|press\s*note|press\s*release|result|rank|topper|statistics|report|mock\s*link|guidelines|eligibility|fee|seat\s*matrix|organising|poster|flyer|sample|mock\s*test)\b/i.test(
      combined,
    )
  ) {
    return 'ignore';
  }

  if (
    /\b(answer\s*key|answer\s*keys|final\s*key|master\s*key|provisional\s*key|keys|ans)\b/i.test(combined) ||
    /\b(?:ak|key)\b/i.test(combined)
  ) {
    return 'answer_key';
  }

  return 'question_paper';
}

/**
 * Extracts a normalized matching key (year + exam paper/subject/shift token) so
 * Question Paper PDFs pair with Answer Keys AND deduplicate identically across portals & mirrors!
 */
export function extractPairingSignature(url, label = '', examType = 'CUSTOM', fallbackYear) {
  const fileName =
    decodeURIComponentSafe(url)
      .split('/')
      .pop()
      ?.replace(/\?.*$/, '')
      .replace(/\.pdf$/i, '') ?? '';
  const combined = `${fileName} ${label}`;
  const year = extractYearFromText(`${url} ${label}`, fallbackYear) ?? 'unknown';

  if (examType === 'GATE') {
    // Handle GATE 2024 session filenames like CS124S5, CE224S4, AE24S5, DA24S1
    const sessionCodeMatch = fileName.match(
      /^(AE|AG|AR|BM|BT|CE|CH|CS|CY|DA|EC|EE|ES|EY|GE|GG|IN|MA|ME|MN|MT|NM|PE|PH|PI|ST|TF|XE|XH|XL)([12])?(?:1[6-9]|2[0-9])S\d/i,
    );
    if (sessionCodeMatch) {
      const code = `${sessionCodeMatch[1].toUpperCase()}${sessionCodeMatch[2] ?? ''}`;
      return {
        year,
        code,
        shift: sessionCodeMatch[2] ? `Shift ${sessionCodeMatch[2]}` : undefined,
      };
    }

    const codeMatch = combined.match(
      /(?:^|[^A-Z0-9])(AE|AG|AR|BM|BT|CE|CH|CS|CY|DA|EC|EE|ES|EY|GE|GG|IN|MA|ME|MN|MT|NM|PE|PH|PI|ST|TF|XE|XH|XL)[\s_-]?([12])?(?:[^A-Z0-9]|$)/i,
    );
    const code = codeMatch
      ? `${codeMatch[1].toUpperCase()}${codeMatch[2] ?? ''}`
      : slugify(fileName.replace(/answer|key|keys|ans|question|paper|qp|master|final|gate|20\d\d/gi, '')).toUpperCase();
    return {
      year,
      code: code || 'GEN',
      shift: codeMatch?.[2] ? `Shift ${codeMatch[2]}` : undefined,
    };
  }

  if (examType === 'JEE_ADV') {
    const pMatch = combined.match(/(?:paper|p)[\s_-]*([12])/i);
    const isHindi = /\bhindi\b|_hin\b/i.test(combined);
    const paperNum = pMatch ? `P${pMatch[1]}` : 'P1';
    const code = isHindi ? `${paperNum}-HI` : paperNum;
    return {
      year,
      code,
      shift: `Paper ${pMatch?.[1] ?? '1'}${isHindi ? ' (Hindi)' : ''}`,
    };
  }

  if (examType === 'UPSC') {
    const isCsat = /\b(csat|paper[\s_-]*ii|paper[\s_-]*2|gs[\s_-]*ii|gs[\s_-]*2|aptitude)\b/i.test(combined);
    const isGs1 = /\b(gs[\s_-]*i\b|gs[\s_-]*1|paper[\s_-]*i\b|paper[\s_-]*1|general[\s_-]*studies)\b/i.test(combined);
    const examTag =
      /\b(cds|nda|capf|ese|cms|geologist|ifos)\b/i.exec(combined)?.[1]?.toUpperCase() ?? 'CSE';
    const code = `${examTag}-${isCsat ? 'CSAT' : isGs1 ? 'GS1' : slugify(fileName).slice(0, 16).toUpperCase()}`;
    return {
      year,
      code,
      shift: isCsat ? 'Paper II (CSAT)' : isGs1 ? 'Paper I (GS)' : undefined,
    };
  }

  if (examType === 'JEE_MAIN') {
    const dayFirst = combined.match(
      /\b(\d{1,2})(?:st|nd|rd|th)?[\s_-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i,
    );
    const monthFirst = combined.match(
      /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s_-]+(\d{1,2})(?:st|nd|rd|th)?\b/i,
    );
    const shiftMatch = combined.match(/(?:shift|s)[\s_-]*([12])\b/i);
    if (dayFirst || monthFirst) {
      const mCode = (dayFirst ? dayFirst[2] : monthFirst[1]).slice(0, 3).toUpperCase();
      const dayNum = Number(dayFirst ? dayFirst[1] : monthFirst[2]);
      const day = dayNum >= 1 && dayNum <= 31 ? String(dayNum).padStart(2, '0') : '';
      const sh = shiftMatch ? `-S${shiftMatch[1]}` : '';
      return {
        year,
        code: `${day}${mCode}${sh}`,
        shift: `${day ? `${day} ` : ''}${mCode}${shiftMatch ? ` Shift ${shiftMatch[1]}` : ''}`,
      };
    }
  }

  if (examType === 'NEET_UG') {
    const codeMatch = combined.match(/\b(?:code|set)[\s_-]*([A-Z]\d?)\b/i);
    const code = codeMatch ? `CODE-${codeMatch[1].toUpperCase()}` : 'MAIN';
    return { year, code, shift: codeMatch ? `Code ${codeMatch[1].toUpperCase()}` : undefined };
  }

  const cleanedFile = slugify(
    fileName
      .replace(/answer[\s_-]*key|final[\s_-]*key|question[\s_-]*paper|master|provisional|20\d\d/gi, '')
      .trim(),
  ).toUpperCase();

  // If CDN filename is just a numeric upload timestamp (e.g. NTA s3waas), derive code from anchor label
  const cleanedLabel = slugify(
    label
      .replace(/answer[\s_-]*key|final[\s_-]*key|question[\s_-]*paper|download|pdf|jee\s*main|neet\s*ug|20\d\d/gi, '')
      .trim(),
  )
    .toUpperCase()
    .slice(0, 32);

  const code =
    (/^\d{6,}$/.test(cleanedFile) || !cleanedFile) && cleanedLabel
      ? cleanedLabel
      : cleanedFile || 'PAPER';
  return { year, code, shift: undefined };
}

/**
 * Canonical deduplication key: uniquely identifies a real exam paper across ALL sources/mirrors.
 * Preserves distinct language editions (e.g. Hindi vs English) while deduplicating identical copies!
 */
export function buildCanonicalKey(examType, year, code, language = 'English') {
  const cleanExam = String(examType || 'CUSTOM').toUpperCase().replace(/[^A-Z0-9_]/g, '');
  const cleanYear = String(year || 'UNKNOWN').replace(/[^0-9A-Z]/g, '');
  const cleanCode = String(code || 'PAPER').toUpperCase().replace(/[^A-Z0-9-]+/g, '');
  const langInfo = detectLanguageFromText(language, 'English');
  const langSuffix = langInfo.code !== 'EN' && !cleanCode.endsWith(`-${langInfo.code}`) ? `::${langInfo.code}` : '';
  return `${cleanExam}::${cleanYear}::${cleanCode}${langSuffix}`;
}

/**
 * Deduplicates an array of discovered/registry paper sources by canonicalKey & URL.
 * Priority rules when the same exam paper is found on multiple sites:
 *  1) Official government domain (*.gov.in, *.nic.in, *.ac.in) beats public mirror
 *  2) If one source has an answerKeyUrl and the other doesn't, merge the answerKeyUrl!
 */
export function deduplicateSourceEntries(entries) {
  const byCanonical = new Map();
  const seenQuestionUrls = new Set();

  for (const entry of entries) {
    if (!entry || !entry.questionPaperUrl) continue;
    const normUrl = entry.questionPaperUrl.trim();
    const sig = extractPairingSignature(normUrl, entry.title ?? '', entry.examType, entry.year);
    const canonicalKey =
      entry.canonicalKey || buildCanonicalKey(entry.examType, entry.year ?? sig.year, sig.code);
    const tier =
      entry.sourceTier ||
      (isOfficialGovernmentUrl(normUrl) ? 'official' : 'public_archive');

    const normalized = {
      ...entry,
      sourceTier: tier,
      canonicalKey,
      id: entry.id || slugify(`pyq-${entry.examType}-${entry.year ?? sig.year}-${sig.code}`),
    };

    const existing = byCanonical.get(canonicalKey);
    if (!existing) {
      if (seenQuestionUrls.has(normUrl)) continue;
      seenQuestionUrls.add(normUrl);
      byCanonical.set(canonicalKey, normalized);
      continue;
    }

    // Merge: prefer official over public_archive; preserve whichever has answerKeyUrl!
    const existingIsOfficial = existing.sourceTier === 'official';
    const incomingIsOfficial = normalized.sourceTier === 'official';

    if (incomingIsOfficial && !existingIsOfficial) {
      byCanonical.set(canonicalKey, {
        ...normalized,
        answerKeyUrl: normalized.answerKeyUrl || existing.answerKeyUrl,
      });
    } else if (!existing.answerKeyUrl && normalized.answerKeyUrl) {
      byCanonical.set(canonicalKey, {
        ...existing,
        answerKeyUrl: normalized.answerKeyUrl,
      });
    }
  }

  return Array.from(byCanonical.values()).sort(
    (a, b) => Number(b.year ?? 0) - Number(a.year ?? 0) || a.id.localeCompare(b.id),
  );
}

/**
 * Extracts all allowed HTTPS links (.pdf, .zip, and same-origin archive subpages) from portal HTML.
 */
export function extractLinksFromPortalHtml(html, portalUrl, options = {}) {
  const { allowPublicMirrors = true } = options;
  assertAllowedPaperSourceUrl(portalUrl, 'portalUrl', allowPublicMirrors);
  const base = new URL(portalUrl);
  const linkRe = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  const pdfLinks = [];
  const zipLinks = [];
  const subpageLinks = [];
  const seen = new Set();

  let m;
  while ((m = linkRe.exec(String(html || ''))) !== null) {
    const rawHref = m[1].trim();
    const label = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:') || rawHref.startsWith('mailto:')) {
      continue;
    }

    let resolved;
    try {
      resolved = new URL(rawHref, base).toString();
    } catch {
      continue;
    }
    if (seen.has(resolved)) continue;
    seen.add(resolved);

    if (!isAllowedPaperSourceUrl(resolved, allowPublicMirrors)) continue;

    if (/\.pdf(?:\?.*)?$/i.test(resolved)) {
      pdfLinks.push({ url: resolved, label });
    } else if (/\.zip(?:\?.*)?$/i.test(resolved)) {
      zipLinks.push({ url: resolved, label });
    } else {
      const targetUrl = new URL(resolved);
      if (
        targetUrl.hostname === base.hostname &&
        /(archive|question|paper|previous|past|download|answer|key|20[1-3][0-9])/i.test(
          `${targetUrl.pathname}${targetUrl.search} ${label}`,
        )
      ) {
        subpageLinks.push({ url: resolved, label });
      }
    }
  }

  return { pdfLinks, zipLinks, subpageLinks };
}

/**
 * Multi-year wildcard discovery (default 10-year window: 2016–present).
 * Automatically pairs Question Paper PDFs with Answer Key PDFs and deduplicates by canonicalKey.
 */
export function discoverMultiYearPapersFromLinks(pdfLinks, portalConfig, options = {}) {
  const { minYear = DEFAULT_MIN_YEAR, maxYear = DEFAULT_MAX_YEAR } = options;
  const allowPublicMirrors =
    portalConfig.sourceTier === 'public_archive' || !isOfficialGovernmentUrl(portalConfig.portalUrl);
  assertAllowedPaperSourceUrl(portalConfig.portalUrl, 'portalUrl', allowPublicMirrors);

  const includeRe = portalConfig.includeUrlOrLabelPattern
    ? new RegExp(portalConfig.includeUrlOrLabelPattern, 'i')
    : null;
  const excludeRe = portalConfig.excludeUrlOrLabelPattern
    ? new RegExp(portalConfig.excludeUrlOrLabelPattern, 'i')
    : null;

  const questionEntries = [];
  const keyMap = new Map();

  for (const link of pdfLinks) {
    if (!isAllowedPaperSourceUrl(link.url, allowPublicMirrors)) continue;
    const combined = `${decodeURIComponentSafe(link.url)} ${link.label}`;
    if (includeRe && !includeRe.test(combined)) continue;
    if (excludeRe && excludeRe.test(combined)) continue;

    const kind = classifyOfficialPdfLink(link.url, link.label);
    if (kind === 'ignore') continue;

    const sig = extractPairingSignature(
      link.url,
      link.label,
      portalConfig.examType,
      portalConfig.defaultYear,
    );

    const numYear = Number(sig.year);
    if (Number.isFinite(numYear) && (numYear < minYear || numYear > maxYear)) {
      continue;
    }

    const langInfo = detectLanguageFromText(`${link.url} ${link.label}`, portalConfig.language || 'English');
    const canonicalKey = buildCanonicalKey(portalConfig.examType, sig.year, sig.code, langInfo.label);
    if (kind === 'answer_key') {
      if (!keyMap.has(canonicalKey)) keyMap.set(canonicalKey, link.url);
    } else {
      questionEntries.push({ link, sig, canonicalKey, language: langInfo.label });
    }
  }

  const results = questionEntries.map(({ link, sig, canonicalKey, language }) => {
    const answerKeyUrl = keyMap.get(canonicalKey);
    const titlePrefix = portalConfig.titlePrefix || portalConfig.examType.replace(/_/g, ' ');
    const langTag = language && language !== 'English' ? ` (${language})` : '';
    const title = `${titlePrefix} ${sig.year !== 'unknown' ? sig.year : ''} — ${sig.code}${langTag}`
      .replace(/\s+/g, ' ')
      .trim();
    const tier = isOfficialGovernmentUrl(link.url) ? 'official' : 'public_archive';

    return {
      id: slugify(`pyq-${portalConfig.examType}-${sig.year}-${sig.code}${language !== 'English' ? `-${language}` : ''}`),
      canonicalKey,
      sourceTier: tier,
      title,
      subtitle: `${tier === 'official' ? 'Official' : 'Public Archive'} ${portalConfig.authority} Paper${answerKeyUrl ? ' & Answer Key' : ''}`,
      examType: portalConfig.examType,
      defaultSkin: portalConfig.defaultSkin,
      durationMinutes: portalConfig.durationMinutes ?? 180,
      year: sig.year !== 'unknown' ? sig.year : undefined,
      shift: sig.shift,
      region: portalConfig.region || 'National',
      language,
      authority: portalConfig.authority,
      portalUrl: portalConfig.portalUrl,
      questionPaperUrl: link.url,
      ...(answerKeyUrl ? { answerKeyUrl } : {}),
      marking: portalConfig.marking,
      sections: portalConfig.sections,
    };
  });

  return deduplicateSourceEntries(results);
}

export function discoverPdfPairsFromPortalHtml(html, portalConfig, options = {}) {
  const allowPublicMirrors =
    portalConfig.sourceTier === 'public_archive' || !isOfficialGovernmentUrl(portalConfig.portalUrl);
  const { pdfLinks } = extractLinksFromPortalHtml(html, portalConfig.portalUrl, {
    allowPublicMirrors,
  });

  if (
    portalConfig.discoveryMode === 'wildcard' ||
    !Array.isArray(portalConfig.targets) ||
    portalConfig.targets.length === 0
  ) {
    return discoverMultiYearPapersFromLinks(pdfLinks, portalConfig, options);
  }

  const discovered = [];
  for (const target of portalConfig.targets) {
    const qPattern = new RegExp(target.questionUrlPattern, 'i');
    const kPattern = target.answerKeyUrlPattern ? new RegExp(target.answerKeyUrlPattern, 'i') : null;

    const qMatch = pdfLinks.find(
      (l) =>
        qPattern.test(l.url) ||
        (target.questionLabelPattern && new RegExp(target.questionLabelPattern, 'i').test(l.label)),
    );
    if (!qMatch) continue;

    const kMatch = kPattern
      ? pdfLinks.find(
          (l) =>
            l.url !== qMatch.url &&
            (kPattern.test(l.url) ||
              (target.answerKeyLabelPattern &&
                new RegExp(target.answerKeyLabelPattern, 'i').test(l.label))),
        )
      : undefined;

    discovered.push({
      id: target.id,
      title: target.title,
      subtitle: target.subtitle,
      examType: target.examType,
      defaultSkin: target.defaultSkin,
      durationMinutes: target.durationMinutes,
      year: target.year,
      shift: target.shift,
      authority: portalConfig.authority,
      portalUrl: portalConfig.portalUrl,
      sourceTier: isOfficialGovernmentUrl(qMatch.url) ? 'official' : 'public_archive',
      questionPaperUrl: qMatch.url,
      answerKeyUrl: kMatch?.url,
      marking: target.marking,
      sections: target.sections,
    });
  }

  return deduplicateSourceEntries(discovered);
}

/**
 * Parses official GATE Master Answer Key PDF extracted lines.
 * Supports BOTH 5-column ("Q.No Type Section Key Mark") and 6-column ("Q.No Session Type Section Key Mark").
 */
export function parseGateMasterKeyText(rawText) {
  const entries = [];
  const byNumber = {};
  const lines = String(rawText || '')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const rowRe = /^(\d{1,3})\s+(?:\d+\s+)?(MCQ|MSQ|NAT)\s+([A-Z]{2}(?:-[A-Z0-9]+)?)\s+(.+?)\s+(1|2)\s*$/i;

  for (const line of lines) {
    const m = line.match(rowRe);
    if (!m) continue;
    const qNo = Number(m[1]);
    const type = m[2].toUpperCase();
    const sectionCode = m[3].toUpperCase();
    const rawKey = m[4].trim();
    const marks = Number(m[5]);

    if (!Number.isInteger(qNo) || qNo < 1 || qNo > 200) continue;

    let answer = undefined;
    let marksToAll = false;

    if (/^MTA$/i.test(rawKey)) {
      marksToAll = true;
    } else if (type === 'MCQ') {
      const letter = rawKey.match(/[A-D]/i)?.[0]?.toUpperCase();
      if (letter) answer = letter;
    } else if (type === 'MSQ') {
      const letters = [...new Set(rawKey.toUpperCase().match(/[A-D]/g) ?? [])].sort();
      if (letters.length > 0) answer = letters;
    } else if (type === 'NAT') {
      const range = rawKey.match(/(-?\d+(?:\.\d+)?)\s*(?:to|–|—|-)\s*(-?\d+(?:\.\d+)?)/i);
      if (range) {
        const a = Number(range[1]);
        const b = Number(range[2]);
        if (Number.isFinite(a) && Number.isFinite(b)) {
          answer = { min: Math.min(a, b), max: Math.max(a, b) };
        }
      } else {
        const single = rawKey.match(/-?\d+(?:\.\d+)?/);
        if (single && Number.isFinite(Number(single[0]))) {
          answer = Number(single[0]);
        }
      }
    }

    const negativeMarks = type === 'MCQ' ? (marks === 2 ? 2 / 3 : 1 / 3) : 0;
    const entry = {
      questionNumber: qNo,
      type,
      sectionCode,
      answer,
      marks,
      negativeMarks,
      marksToAll,
    };
    entries.push(entry);
    byNumber[qNo] = entry;
  }

  entries.sort((a, b) => a.questionNumber - b.questionNumber);
  return { entries, byNumber };
}

/**
 * Validates an ingested paper JSON before GitHub Actions is allowed to commit it.
 */
export function validateOfficialPaper(paper, options = {}) {
  const { minQuestions = 10, requireOfficialSource = true, allowPublicMirrors = true } = options;
  const errors = [];
  const warnings = [];

  if (!paper || typeof paper !== 'object') {
    return { valid: false, errors: ['Paper must be a JSON object.'], warnings };
  }

  if (!paper.id || typeof paper.id !== 'string') errors.push('Missing string "id".');
  if (!paper.title || typeof paper.title !== 'string') errors.push('Missing string "title".');
  if (!VALID_EXAM_TYPES.includes(paper.examType)) {
    errors.push(`Invalid examType: "${paper.examType}".`);
  }
  if (!['nta', 'tcs-ion', 'gate'].includes(paper.defaultSkin)) {
    errors.push(`Invalid defaultSkin: "${paper.defaultSkin}".`);
  }
  if (typeof paper.durationMinutes !== 'number' || paper.durationMinutes < 5) {
    errors.push('durationMinutes must be a number >= 5.');
  }

  if (requireOfficialSource) {
    if (!paper.officialSource || typeof paper.officialSource !== 'object') {
      errors.push('Missing "officialSource" provenance metadata.');
    } else {
      if (!paper.officialSource.authority) errors.push('Missing officialSource.authority.');
      if (!isAllowedPaperSourceUrl(paper.officialSource.questionPaperUrl, allowPublicMirrors)) {
        errors.push(`Disallowed questionPaperUrl: ${paper.officialSource.questionPaperUrl}`);
      }
      if (
        paper.officialSource.answerKeyUrl &&
        !isAllowedPaperSourceUrl(paper.officialSource.answerKeyUrl, allowPublicMirrors)
      ) {
        errors.push(`Disallowed answerKeyUrl: ${paper.officialSource.answerKeyUrl}`);
      }
    }
  }

  if (!Array.isArray(paper.sections) || paper.sections.length === 0) {
    errors.push('Paper must have at least one section.');
  }
  const sectionIds = new Set((paper.sections ?? []).map((s) => s.id));

  if (!Array.isArray(paper.questions) || paper.questions.length < minQuestions) {
    errors.push(
      `Paper must contain at least ${minQuestions} questions (found ${paper.questions?.length ?? 0}).`,
    );
  } else {
    const seenIds = new Set();
    let keyedCount = 0;
    for (const q of paper.questions) {
      if (!q.id || seenIds.has(q.id)) {
        errors.push(`Duplicate or missing question id: ${q.id}`);
      }
      seenIds.add(q.id);
      if (!sectionIds.has(q.sectionId)) {
        errors.push(`Question ${q.id} references unknown sectionId "${q.sectionId}".`);
      }
      if (!['MCQ', 'MSQ', 'NAT'].includes(q.type)) {
        errors.push(`Question ${q.id} has invalid type "${q.type}".`);
      }
      if (!q.text && !q.imageDataUrl) {
        errors.push(`Question ${q.id} has neither text nor imageDataUrl.`);
      }
      if (typeof q.marks !== 'number' || q.marks <= 0) {
        errors.push(`Question ${q.id} must have positive marks.`);
      }
      if (q.correctAnswer !== undefined && q.correctAnswer !== null) {
        keyedCount += 1;
      }
    }
    if (keyedCount === 0) {
      warnings.push('Paper has 0 answer keys populated.');
    } else if (keyedCount < Math.floor(paper.questions.length * 0.5)) {
      warnings.push(
        `Only ${keyedCount}/${paper.questions.length} questions have answer keys mapped.`,
      );
    }

    // Reject administrative notices, registration FAQs, or guidelines accidentally parsed as numbered lists
    const sampleText = paper.questions
      .slice(0, 3)
      .map((q) => q.text || '')
      .join(' ');
    if (
      /authentication of mobile|these guidelines will apply|structure of examination|information bulletin/i.test(
        sampleText,
      )
    ) {
      errors.push('Content looks like an administrative FAQ/guideline/brochure rather than an exam paper.');
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Builds an OfficialCatalogEntry summary from a full ExamPaper JSON.
 */
export function buildCatalogEntry(paper, paperPath) {
  const totalMarks =
    paper.metadata?.totalMarks ??
    Math.round(paper.questions.reduce((s, q) => s + (q.marks || 0), 0) * 100) / 100;

  return {
    id: paper.id,
    title: paper.title,
    subtitle: paper.subtitle,
    examType: paper.examType,
    defaultSkin: paper.defaultSkin,
    durationMinutes: paper.durationMinutes,
    questionCount: paper.questions.length,
    totalMarks,
    sections: paper.sections.map((s) => s.name),
    year: paper.metadata?.year,
    shift: paper.metadata?.shift,
    region: paper.metadata?.region ?? 'National',
    language: paper.metadata?.language ?? 'English',
    paperPath,
    officialSource: paper.officialSource,
  };
}
