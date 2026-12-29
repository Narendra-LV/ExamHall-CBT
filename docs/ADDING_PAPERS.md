# Adding Practice Papers to ExamHall CBT

Thank you for helping make open, distraction-free competitive exam practice accessible to every aspirant!

## Copyright & Sourcing Policy (Strict)

Only contribute or share papers from:
1. **100% original questions** written by you or contributors under MIT-compatible terms.
2. **Official public government previous-year question papers & final answer keys** published directly by official exam conducting bodies (e.g. NTA, SSC, IITs/IISc GATE, UPSC, IBPS public archives), clearly citing the exam, year, shift, and official source URL.

**Never** commit or submit:
- Coaching institute test series, mock papers, or proprietary solutions.
- Paid textbook scans, commercial question banks, or watermarked PDFs.

Students who already own private PDFs can always drop them directly into **Tab 2 ("Drop Your Own PDF")**, which processes files 100% locally in their own browser without uploading anything.

---

## JSON Paper Schema

The canonical JSON Schema is located at [`public/samples/paper-schema.json`](../public/samples/paper-schema.json).

### Minimal Example

```json
{
  "id": "jee-main-original-sample",
  "title": "Sample Practice Set — Mechanics",
  "subtitle": "Original questions • +4 / -1",
  "examType": "JEE_MAIN",
  "defaultSkin": "nta",
  "durationMinutes": 15,
  "source": "imported",
  "createdAt": 1735344000000,
  "metadata": {
    "year": "Original Practice",
    "language": "English",
    "totalMarks": 12
  },
  "sections": [
    { "id": "phy", "name": "Physics", "defaultMarks": 4, "defaultNegative": 1 }
  ],
  "questions": [
    {
      "id": "q-1",
      "number": 1,
      "sectionId": "phy",
      "type": "MCQ",
      "topic": "Kinematics",
      "text": "A body starts from rest with uniform acceleration 2 m/s². What is its velocity after 5 s?",
      "options": [
        { "id": "A", "text": "5 m/s" },
        { "id": "B", "text": "10 m/s" },
        { "id": "C", "text": "15 m/s" },
        { "id": "D", "text": "25 m/s" }
      ],
      "correctAnswer": "B",
      "marks": 4,
      "negativeMarks": 1,
      "explanation": "v = u + at = 0 + 2 × 5 = 10 m/s."
    },
    {
      "id": "q-2",
      "number": 2,
      "sectionId": "phy",
      "type": "MSQ",
      "text": "Select ALL vector quantities:",
      "options": [
        { "id": "A", "text": "Velocity" },
        { "id": "B", "text": "Speed" },
        { "id": "C", "text": "Acceleration" },
        { "id": "D", "text": "Mass" }
      ],
      "correctAnswer": ["A", "C"],
      "marks": 4,
      "negativeMarks": 0
    },
    {
      "id": "q-3",
      "number": 3,
      "sectionId": "phy",
      "type": "NAT",
      "text": "Compute the kinetic energy (in J) of a 2 kg mass moving at 3 m/s.",
      "correctAnswer": { "min": 8.99, "max": 9.01 },
      "marks": 4,
      "negativeMarks": 0,
      "explanation": "KE = 1/2 m v² = 0.5 × 2 × 9 = 9 J."
    }
  ]
}
```

### Question Types & Marking Rules

| `type` | `correctAnswer` Format | Negative Marking |
| --- | --- | --- |
| `"MCQ"` | Single letter string, e.g. `"B"` | `-negativeMarks` on wrong |
| `"MSQ"` | Array of uppercase letters, e.g. `["A", "C"]` | Always `0` (all-or-nothing) |
| `"NAT"` | Number (`9`) or range (`{ "min": 8.9, "max": 9.1 }`) | Always `0` (±0.01 tolerance for single numbers) |

### Supported `defaultSkin` Values
- `"nta"` — JEE Main / NEET UG NTA CBT interface
- `"tcs-ion"` — SSC CGL / Banking / RRB TCS-iON interface
- `"gate"` — GATE interface with draggable Virtual Scientific Calculator

---

## Automated GitHub Official Paper Sourcing

ExamHall CBT includes a fully automated GitHub Actions pipeline ([`.github/workflows/sync-official-papers.yml`](../.github/workflows/sync-official-papers.yml)) that discovers, downloads, crops, parses official answer keys, validates, and publishes official public government papers into `public/papers/` automatically:

- **Strict Government Domain Allowlist:** Enforced in [`scripts/lib/pipelineCore.mjs`](../scripts/lib/pipelineCore.mjs) and [`scripts/validate-papers.mjs`](../scripts/validate-papers.mjs). Only HTTPS links under `*.gov.in`, `*.nic.in`, `*.ac.in`, and `*.edu.in` are accepted—non-official/coaching domains fail validation automatically.
- **Daily 20-Year Wildcard Backfill & Auto-Sync:** Scans allowlisted official multi-year portals in [`scripts/official-portals.json`](../scripts/official-portals.json) (GATE 2007+, JEE Advanced 2007+, UPSC, NTA Downloads) daily at 03:00 UTC, follows same-origin year subpages, unpacks official `.zip` bundles, pairs Question Papers with Answer Keys automatically, and ingests in safe batches (`--max-papers=25`, `--min-year=2006`) until all 20 years are archived—then silently checks for newly released papers.
- **1-Click Manual Dispatch:** In GitHub → **Actions → Sync Official Government Papers → Run workflow**, paste any official `.gov.in`/`.nic.in`/`.ac.in` Question Paper PDF URL and Answer Key PDF URL. The workflow renders compressed WebP question cards (`poppler-utils` + `imagemagick`), maps official MCQ/MSQ/NAT keys (including official GATE Master Answer Key tables), runs `npm run papers:validate && npm test && npm run build`, and commits directly to `main` (or opens a PR if `commit_mode=pr`), triggering an automatic site redeploy via [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml).
- **Local Sync Command:**
  ```bash
  npm run papers:sync      # Scan official portals & ingest any new papers
  npm run papers:validate  # Enforce domain allowlist + schema integrity
  ```

---

## Importing Locally vs Contributing Built-In Papers

- **Local import (no code required):** Click **Import Paper JSON** on the Home Screen (Tab 1) to load any valid JSON file directly into your browser's IndexedDB.
- **Contributing a built-in paper:**
  1. Add a TypeScript module under `src/data/papers/<slug>.ts` exporting an `ExamPaper`.
  2. Register it in `src/data/papers/index.ts`.
  3. Double-check every numerical solution and answer key.
  4. Run `npm test && npm run build` — the test suite automatically validates built-in paper IDs, section references, and full-score consistency!
