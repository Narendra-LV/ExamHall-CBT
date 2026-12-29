import { describe, expect, it } from 'vitest';
import {
  assertOfficialGovernmentUrl,
  buildCanonicalKey,
  buildCatalogEntry,
  classifyOfficialPdfLink,
  deduplicateSourceEntries,
  detectLanguageFromText,
  discoverMultiYearPapersFromLinks,
  discoverPdfPairsFromPortalHtml,
  extractLinksFromPortalHtml,
  extractYearFromText,
  isOfficialGovernmentUrl,
  parseGateMasterKeyText,
  validateOfficialPaper,
} from '../pipelineCore.mjs';

describe('officialPipeline — GitHub automated official paper sourcing', () => {
  it('enforces strict official government/academic HTTPS domain allowlist', () => {
    expect(isOfficialGovernmentUrl('https://gate2025.iitr.ac.in/doc/CS1.pdf')).toBe(true);
    expect(isOfficialGovernmentUrl('https://gate2024.iisc.ac.in/?page_id=2472')).toBe(true);
    expect(isOfficialGovernmentUrl('https://jeemain.nta.nic.in/paper.pdf')).toBe(true);
    expect(isOfficialGovernmentUrl('https://www.upsc.gov.in/sites/default/files/QP-CSP-24.pdf')).toBe(true);
    expect(isOfficialGovernmentUrl('https://ssc.gov.in/papers/cgl.pdf')).toBe(true);

    // Reject HTTP, coaching sites, third-party mirrors, localhost
    expect(isOfficialGovernmentUrl('http://gate2025.iitr.ac.in/doc/CS1.pdf')).toBe(false);
    expect(isOfficialGovernmentUrl('https://allen.ac.in.fake-coaching.com/jee.pdf')).toBe(false);
    expect(isOfficialGovernmentUrl('https://coaching-institute.com/mock.pdf')).toBe(false);
    expect(isOfficialGovernmentUrl('https://localhost/paper.pdf')).toBe(false);
    expect(() => assertOfficialGovernmentUrl('https://testbook.com/mock.pdf')).toThrow(/Rejected non-official/);
  });

  it('parses both 5-column and live 6-column GATE Master Answer Key PDF tables (with Session column)', () => {
    const rawKey = `
      GATE 2026 Master Answer Key - CS1
      Q. No. Session Question Type Section Key/Range Marks
      1 3 MCQ GA B 1
      6 3 MCQ GA D 2
      11 3 MCQ CS-1 C 1
      28 3 MSQ CS-1 A;B;D 2
      45 3 NAT CS-1 1.80 to 1.83 2
      52 1 NAT CS 28 to 28 1
      60 3 MCQ CS-1 MTA 2
    `;
    const parsed = parseGateMasterKeyText(rawKey);
    expect(parsed.entries).toHaveLength(7);
    expect(parsed.byNumber[1]).toMatchObject({ type: 'MCQ', sectionCode: 'GA', answer: 'B', marks: 1 });
    expect(parsed.byNumber[1].negativeMarks).toBeCloseTo(1 / 3, 4);
    expect(parsed.byNumber[6].negativeMarks).toBeCloseTo(2 / 3, 4);
    expect(parsed.byNumber[28]).toMatchObject({ type: 'MSQ', answer: ['A', 'B', 'D'], marks: 2, negativeMarks: 0 });
    expect(parsed.byNumber[45]).toMatchObject({ type: 'NAT', answer: { min: 1.8, max: 1.83 }, marks: 2, negativeMarks: 0 });
    expect(parsed.byNumber[52]).toMatchObject({ type: 'NAT', answer: { min: 28, max: 28 }, marks: 1, negativeMarks: 0 });
    expect(parsed.byNumber[60]).toMatchObject({ marksToAll: true, answer: undefined });
  });

  it('discovers and pairs question paper + answer key PDFs from official portal HTML while ignoring external links', () => {
    const html = `
      <html><body>
        <a href="/doc/2025/CS1_Master_QP.pdf">CS1 Question Paper</a>
        <a href="/doc/2025/CS1_Answer_Key.pdf">CS1 Final Answer Key</a>
        <a href="https://random-blog.com/CS2_QP.pdf">Untrusted Mirror</a>
      </body></html>
    `;
    const portal = {
      authority: 'IIT Roorkee (GATE 2025)',
      portalUrl: 'https://gate2025.iitr.ac.in/question-papers-and-answer-keys.html',
      targets: [
        {
          id: 'official-gate-2025-cs1',
          title: 'GATE 2025 CS1',
          examType: 'GATE',
          defaultSkin: 'gate',
          durationMinutes: 180,
          year: '2025',
          questionUrlPattern: 'CS1.*\\.pdf$',
          answerKeyUrlPattern: 'CS1.*Key.*\\.pdf$',
        },
        {
          id: 'official-gate-2025-cs2',
          title: 'GATE 2025 CS2',
          examType: 'GATE',
          defaultSkin: 'gate',
          durationMinutes: 180,
          year: '2025',
          questionUrlPattern: 'CS2.*\\.pdf$',
        },
      ],
    };

    const pairs = discoverPdfPairsFromPortalHtml(html, portal);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({
      id: 'official-gate-2025-cs1',
      questionPaperUrl: 'https://gate2025.iitr.ac.in/doc/2025/CS1_Master_QP.pdf',
      answerKeyUrl: 'https://gate2025.iitr.ac.in/doc/2025/CS1_Answer_Key.pdf',
    });
  });

  it('validates official papers and rejects missing provenance or unsafe URLs', () => {
    const validPaper = {
      id: 'official-gate-2025-cs1',
      title: 'GATE 2025 CS1',
      examType: 'GATE',
      defaultSkin: 'gate',
      durationMinutes: 180,
      source: 'official',
      sections: [{ id: 'ga', name: 'General Aptitude' }],
      officialSource: {
        authority: 'IIT Roorkee',
        questionPaperUrl: 'https://gate2025.iitr.ac.in/doc/CS1.pdf',
        answerKeyUrl: 'https://gate2025.iitr.ac.in/doc/CS1-key.pdf',
        syncedAt: '2026-01-01T00:00:00.000Z',
      },
      questions: Array.from({ length: 5 }, (_, i) => ({
        id: `q-${i + 1}`,
        number: i + 1,
        sectionId: 'ga',
        type: 'MCQ',
        text: `Question ${i + 1}`,
        marks: 1,
        negativeMarks: 1 / 3,
        correctAnswer: 'A',
      })),
    };

    expect(validateOfficialPaper(validPaper, { minQuestions: 5 }).valid).toBe(true);
    const catalogEntry = buildCatalogEntry(validPaper, './papers/official-gate-2025-cs1.json');
    expect(catalogEntry).toMatchObject({
      id: 'official-gate-2025-cs1',
      questionCount: 5,
      totalMarks: 5,
      paperPath: './papers/official-gate-2025-cs1.json',
    });

    const badPaper = {
      ...validPaper,
      officialSource: {
        ...validPaper.officialSource,
        questionPaperUrl: 'http://insecure.example.com/leaked.pdf',
      },
    };
    const res = validateOfficialPaper(badPaper, { minQuestions: 5 });
    expect(res.valid).toBe(false);
    expect(res.errors.join(' ')).toContain('Disallowed');
  });

  it('auto-discovers papers within 10-year window, ignores syllabi/appendices, and prefers path year over host year', () => {
    expect(extractYearFromText('https://gate2026.iitg.ac.in/doc/download/2024/CS124S5.pdf')).toBe('2024');
    expect(classifyOfficialPdfLink('https://gate2026.iitg.ac.in/doc/GATE2026_Syllabus/AE_2026_Syllabus.pdf')).toBe('ignore');
    expect(classifyOfficialPdfLink('https://gate.iitkgp.ac.in/documents/gatesyllabus/ce_2022.pdf')).toBe('ignore');
    expect(classifyOfficialPdfLink('https://gate2026.iitg.ac.in/doc/Annexs/Appendix-B.pdf')).toBe('ignore');
    expect(classifyOfficialPdfLink('https://gate2026.iitg.ac.in/doc/download/2026/Keys/CS1_Keys.pdf')).toBe('answer_key');
    expect(classifyOfficialPdfLink('https://gate2026.iitg.ac.in/doc/download/2026/QPs/CS1.pdf')).toBe('question_paper');

    const links = [
      { url: 'https://gate.iitkgp.ac.in/archive/2018/CS_2018.pdf', label: 'CS 2018 Paper' },
      { url: 'https://gate.iitkgp.ac.in/archive/2018/CS_2018_Answer_Key.pdf', label: 'CS 2018 Key' },
      { url: 'https://gate.iitkgp.ac.in/archive/2022/EC_2022.pdf', label: 'EC 2022 Paper' },
      { url: 'https://gate2026.iitg.ac.in/doc/download/2026/QPs/CS1.pdf', label: 'CS1 2026 Paper' },
      { url: 'https://gate2026.iitg.ac.in/doc/download/2026/Keys/CS1_Keys.pdf', label: 'CS1 2026 Key' },
      { url: 'https://gate2026.iitg.ac.in/doc/GATE2026_Syllabus/CS_2026_Syllabus.pdf', label: 'Syllabus' },
      { url: 'https://gate.iitkgp.ac.in/archive/2012/CS_2012.pdf', label: 'Older than 10 years' },
    ];

    const portal = {
      authority: 'IIT Guwahati',
      portalUrl: 'https://gate2026.iitg.ac.in',
      discoveryMode: 'wildcard',
      examType: 'GATE',
      defaultSkin: 'gate',
      titlePrefix: 'GATE',
      durationMinutes: 180,
    };

    const papers = discoverMultiYearPapersFromLinks(links, portal, { minYear: 2016 });
    expect(papers).toHaveLength(3);
    expect(papers.map((p) => p.year)).toEqual(['2026', '2022', '2018']);
    expect(papers[0].answerKeyUrl).toBe('https://gate2026.iitg.ac.in/doc/download/2026/Keys/CS1_Keys.pdf');
    expect(papers[2].answerKeyUrl).toBe('https://gate.iitkgp.ac.in/archive/2018/CS_2018_Answer_Key.pdf');
  });

  it('deduplicates same exam paper across official portals and public mirrors (preferring official + merging answer key)', () => {
    const deduped = deduplicateSourceEntries([
      {
        id: 'mirror-gate-2024-cs1',
        title: 'GATE 2024 CS1 (GitHub Mirror)',
        examType: 'GATE',
        year: '2024',
        sourceTier: 'public_archive',
        questionPaperUrl: 'https://raw.githubusercontent.com/community/gate/main/2024/CS1.pdf',
        answerKeyUrl: 'https://raw.githubusercontent.com/community/gate/main/2024/CS1_key.pdf',
      },
      {
        id: 'pyq-gate-2024-cs1',
        title: 'GATE 2024 CS1 (Official IITG)',
        examType: 'GATE',
        year: '2024',
        sourceTier: 'official',
        questionPaperUrl: 'https://gate2026.iitg.ac.in/doc/download/2024/CS124S5.pdf',
      },
    ]);

    expect(deduped).toHaveLength(1);
    expect(deduped[0].sourceTier).toBe('official');
    expect(deduped[0].questionPaperUrl).toBe('https://gate2026.iitg.ac.in/doc/download/2024/CS124S5.pdf');
    expect(deduped[0].answerKeyUrl).toBe('https://raw.githubusercontent.com/community/gate/main/2024/CS1_key.pdf');
  });

  it('extracts PDFs, official ZIP bundles, and same-origin archive subpages while rejecting non-HTTPS links', () => {
    const html = `
      <a href="/archive/2018.html">2018 Papers</a>
      <a href="/downloads/GATE_2016_2025.zip">Bulk 2016-2025 ZIP</a>
      <a href="/papers/2024/Paper1.pdf">Paper 1</a>
      <a href="http://insecure.example.com/Paper1.pdf">Insecure HTTP</a>
    `;
    const extracted = extractLinksFromPortalHtml(html, 'https://jeeadv.ac.in/archive.php');
    expect(extracted.pdfLinks).toHaveLength(1);
    expect(extracted.zipLinks).toHaveLength(1);
    expect(extracted.subpageLinks).toHaveLength(1);
    expect(extracted.subpageLinks[0].url).toBe('https://jeeadv.ac.in/archive/2018.html');
  });

  it('detects regional Indian languages and keeps English vs Hindi editions as distinct canonical papers', () => {
    expect(detectLanguageFromText('2025_1_Hindi.pdf')).toMatchObject({ code: 'HI', label: 'Hindi' });
    expect(detectLanguageFromText('KCET_2024_Kannada.pdf')).toMatchObject({ code: 'KN', label: 'Kannada' });
    expect(detectLanguageFromText('TNPSC_2024_Tamil.pdf')).toMatchObject({ code: 'TA', label: 'Tamil' });
    expect(detectLanguageFromText('UPSC_2024_Bilingual.pdf')).toMatchObject({ code: 'BI', label: 'Bilingual (EN/HI)' });

    const enKey = buildCanonicalKey('JEE_ADV', '2025', 'P1', 'English');
    const hiKey = buildCanonicalKey('JEE_ADV', '2025', 'P1', 'Hindi');
    expect(enKey).toBe('JEE_ADV::2025::P1');
    expect(hiKey).toBe('JEE_ADV::2025::P1::HI');
    expect(enKey).not.toBe(hiKey);
  });
});
