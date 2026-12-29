# ExamHall CBT

A **100% client-side, zero-server, zero-login, zero-ad, offline-first** Computer-Based Test (CBT) exam simulator PWA for **JEE Main, NEET UG, SSC CGL / Banking / RRB, and GATE** aspirants.

MIT licensed and ready to host statically on Cloudflare Pages, GitHub Pages, Netlify, or offline directly from localhost.

## Key Features

### 1. Dual-Mode Home Screen
- **Official-Style Ready-to-Take Practice Papers (1-Click Start):**
  - **JEE Main (NTA Skin):** Physics, Chemistry & Mathematics; MCQ (`+4/-1`) and Numerical NAT (`+4/0`) with full step-by-step solutions.
  - **SSC CGL Tier-1 (TCS-iON Skin):** Quant, Reasoning, English & General Awareness (`+2/-0.5`).
  - **GATE CS (GATE Skin):** General Aptitude & Core CS; 1m/2m MCQ (`-1/3`, `-2/3`), MSQ (`0` negative), NAT (`0` negative) + working draggable **Virtual Scientific Calculator**.
  - Import custom papers via JSON (see [`docs/ADDING_PAPERS.md`](docs/ADDING_PAPERS.md) & [`public/samples/paper-schema.json`](public/samples/paper-schema.json)).
- **Drop Your Own PDF → Automatic Timed Mock Test (100% Private on Device):**
  - Sequential page-by-page rendering with `pdfjs-dist` (local bundled worker, no CDN) — immediately disposes canvases to prevent mobile OOM crashes.
  - Smart column-aware auto-cropper using `getTextContent()` coordinates: detects **1-column vs 2-column** layouts, locates anchors (`Q.1`, `Q1.`, `1.`, `Question 1`, Hindi `प्र. 1`, etc.), skips repeated headers/footers, and saves compressed WebP/PNG cards in IndexedDB.
  - Scanned/image-only PDF fallback with horizontal whitespace-band auto-slicing.
  - **Quick Crop Review Scrubber:** 1-click **Merge Next**, **Split** (interactive slider), **Top/Bottom Bound Nudges** (live re-crop from stored PDF bytes), **Delete Junk** (+ Undo), **Section Assignment**, and **Type/Marks edits**.
  - **Answer Key Parser + Quick-Paste Grid + OMR Tap-Grid:** Auto-detects trailing answer key pages (`1. A`, `1-B`, `1 (C)`), supports compact quick-paste (`1A 2C 3D...`, MSQ `4. A,C`, NAT `5. 12.5` or `10-12`), OMR bubble tap-grid, and entering/editing the key **after** finishing the mock.

### 2. Three Authentic Exam-Hall Simulator Skins
- **NTA Skin:** Dark navy header, countdown timer, section tabs, exact 5-shape NTA Question Palette, on-screen NAT keypad, `Save & Next`, `Clear Response`, `Save & Mark for Review`, `Mark for Review & Next`, Question Paper Overview modal, Instructions modal, Fullscreen toggle.
- **TCS-iON Skin:** Classic blue two-pane layout, section tabs, smooth zoom controls on cropped PDF question cards, instant IndexedDB auto-save (reloading mid-exam resumes seamlessly!).
- **GATE Skin:** Authentic GATE header + draggable floating **Virtual Scientific Calculator** (`+ − × ÷ %`, parentheses, `sin/cos/tan/asin/acos/atan/sinh/cosh/tanh` with Deg/Rad toggle, `log/ln/log₂/10ˣ/eˣ/2ˣ`, `xʸ/x²/x³/√x/∛x/1/x/n!/|x|`, `π/e`, `Exp`, `MC/MR/MS/M+/M-`).

### 3. Post-Exam Analytics & Mistake Book Export
- Accurate scoring for custom schemes (`+4/-1`, `+2/-0.5`, `+1/-0.25`, GATE `1m/2m` MCQ/MSQ/NAT).
- Score, Percentage, Accuracy %, Section-wise breakdown, clickable **Per-Question Time Spent** chart flagging **Slow & Wrong (Time Traps)** and **Fast & Wrong (Silly Mistakes)**, and filterable Review Mode.
- **1-Click Mistake Book Export:**
  - Printable HTML / Save-as-PDF (preserves Unicode Hindi/math + embedded PDF card images)
  - Direct client-side `.pdf` download (`pdf-lib`)
  - Anki-importable `.tsv` with tags
  - `.csv` spreadsheet export
- Local test history & full JSON backup/restore via IndexedDB.

## Run Locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

## Test, Sync & Build

```bash
npm test                 # Runs Vitest unit test suite (app + official sync pipeline)
npm run papers:sync      # Auto-discover & ingest official government PDFs locally
npm run papers:validate  # Validate official domain allowlist & public/papers/index.json
npm run build            # Type-checks (tsc -b) and builds static bundle to dist/
npm run preview          # Preview the production build locally
```

## Automated GitHub Official Paper Sync & Deploy (20-Year Archive)

- **Official Government PYQ Archive (Automated 2006–Present):** [`.github/workflows/sync-official-papers.yml`](.github/workflows/sync-official-papers.yml) crawls allowlisted official government multi-year portals (`*.gov.in`, `*.nic.in`, `*.ac.in` — GATE 2007+, JEE Advanced 2007+, UPSC 2011+, NTA Downloads) daily in wildcard mode, unpacks official `.zip` archive bundles, crops questions into lazy-loaded `public/papers/*.json` + WebP assets in safe batches (`max_papers=25` per run so up to 20 years backfill automatically without timeouts), parses official answer keys (including GATE Master Answer Key tables), runs `papers:validate`, `npm test`, and `npm run build`, and commits automatically.
- **Private Coaching / Tutorial PDFs:** Never committed to the repo—aspirants drop them locally into **Tab 2 ("Drop Your Own PDF")**, processed 100% on-device.
- **Static Hosting:** [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) deploys `dist/` automatically to **GitHub Pages** on every push to `main` (including after official papers auto-sync). Also ready for **Cloudflare Pages** (`npm run build` → `dist`).

## Privacy

- Zero servers, zero telemetry, zero analytics scripts, zero external API calls.
- PDFs, cropped question images, answer keys, responses, and test history live exclusively inside your browser's local **IndexedDB**.

## License

MIT © 2026 ExamHall CBT Contributors — see [`LICENSE`](LICENSE).
