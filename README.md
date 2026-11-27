# ObraFlow

**Field audio and photos → structured progress → human-in-the-loop review → progress certificate.**

ObraFlow is for construction companies that run sites in Argentina and bill clients with monthly progress certificates (*certificados de avance*). Site engineers and foremen already report progress in WhatsApp voice notes like *"la estructura de hormigón queda al setenta y ocho por ciento"*. ObraFlow transcribes those notes and maps them to budget items (*rubros*). It proposes a cumulative percentage, flags anything suspicious, and lets the project manager approve, edit or reject each proposal with a keystroke. Only approved numbers reach the certificate.

The public demo runs entirely in the browser with **zero keys and zero login**. Live transcription (Groq Whisper), extraction (OpenRouter or Gemini) and persistence (Supabase) switch on automatically when you add environment variables.

---

## The demo in 60 seconds

Project: **Edificio Mitre 1420 — Avellaneda** · contract USD 1,840,000 · 6 budget items · certificate N° 03 issued (36.0%), N° 04 in draft.

The field inbox opens with three pending notes:

| Note | What happens |
| --- | --- |
| **SUB-0141** · Columns poured on floors 3–4 | Clean voice note + photo, 94% confidence, concrete structure 65% → 78%. Press **A**. The board, certificate N° 04 and the audit log update immediately. |
| **SUB-0142** · Masonry + hollow-brick shortage | Mixes two budget items and a material shortage. Masonry % is hedged ("más o menos"), plumbing % is inferred. 72% confidence → **mandatory review**. Press **E** to adjust, ↵ to approve with edits; the shortage opens on the board. |
| **SUB-0143** · Electrical rework | Inspection rejected the wiring and the note implies electrical drops from 28% to 20%. **Negative delta + low confidence → mandatory review.** Press **R** to reject with a reason, or approve the deduction. |

Use the **quick capture** box under the inbox to type or upload a new field note (EN or ES). It runs through the same API and guardrails and lands in the inbox as a real item. Toggle **EN | ES** in the sidebar; the choice is saved in `localStorage` under `obraflow-locale`.

## Features

### 1. Field inbox (HITL review)
- Linear-style 3-column layout: sidebar, a dense list (pending first, search, All / Pending / Approved filters) and a split review pane.
- Audio player with waveform, transcript with the **exact evidence quotes** marked (hover a proposed change to spotlight its quote), and a photo attachment card.
- Proposed-changes table: budget item, previous %, editable proposed %, Δ, USD impact on certificate N° 04 and confidence. Guardrail flags show inline.
- Sticky action bar: **Approve (A)**, **Edit (E)**, **Reject (R)**, with ↑/↓ to move between notes. Shortcuts are ignored while typing or when a modifier key is held.
- Every decision appends an immutable audit row and calls `POST /api/submissions/[id]/decision` fire-and-forget, so the UI stays instant.

### 2. Project board
- Flat KPI strip: weighted progress, certified to date, open alerts and pending reviews, all live.
- Dense budget-item table: budget, weight, planned, certified N° 03, current, Δ period, Δ vs plan, a 4 px progress bar and a status dot.
- Shortages and deviations list with **Mark resolved**. Resolving an alert moves it to the resolved list and writes an audit row.

### 3. Progress certificate N° 04
- A Stripe-invoice-style A4 sheet on a gray document canvas. It shows contractor and client, the summary, and a per-item table: previous, this period, accumulated and amount. Below that come the totals, 5% retainage (*fondo de reparo*), the net amount due, the period's incidents and the supporting field notes.
- **Live**: every approve or edit recalculates the figures, and the SHA-256 audit seal is recomputed from the certificate contents plus the approved submission IDs.
- **Export PDF** calls `window.print()`. The `@media print` CSS hides the app chrome and prints only the sheet on A4 (`@page { size: A4; margin: 16mm }`).

### 4. Audit & AI ops
- Append-only activity log: monospace event and target IDs, actor, action, before → after diffs, model, latency (ms) and cost (USD).
- Model benchmark table comparing Groq Whisper + DeepSeek V4.1 Flash, Gemini 2.5 Flash-Lite, Qwen 3.8 Flash and Claude Sonnet. **These figures are illustrative until you run `npm run eval` with live keys.**

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser · zero-login demo mode"]
    UI["Field inbox · Board · Certificate · Audit"]
    Store[("In-memory store<br/>decisions · alerts · audit log")]
    UI <--> Store
  end

  UI -- "audio / photo / text" --> Process["POST /api/submissions/process"]
  UI -- "approve / edit / reject" --> Decision["POST /api/submissions/:id/decision"]

  subgraph Pipeline["src/lib/ai/pipeline.ts"]
    STT["Groq Whisper large-v3-turbo<br/>(fallback: Gemini audio)"]
    LLM["OpenRouter · deepseek/deepseek-v4.1-flash<br/>(fallback: Gemini 2.5 Flash-Lite)"]
    Local["Deterministic EN/ES parser<br/>mode: demo-simulated"]
    Guard["Guardrails<br/>valid IDs · 0–100 clamp · negative Δ ·<br/>confidence &lt; 0.75 · verbatim quotes"]
    STT --> LLM --> Guard
    Local --> Guard
  end

  Process --> STT
  Process -. "no keys or provider error" .-> Local
  Guard -- "Zod-validated JSON" --> Process
  Process -- "service role" --> DB[("Supabase<br/>Postgres + RLS · field-media bucket")]
  Decision -- "service role" --> DB
  Decision -. "no Supabase" .-> Ack["demo acknowledgement"]
```

| Layer | Demo mode (no env vars) | Live mode |
| --- | --- | --- |
| Transcription | Typed text is used as-is; an uploaded audio gets a clearly labelled **simulated** transcript | `GROQ_API_KEY` → Whisper large-v3-turbo, else `GEMINI_API_KEY` → Gemini audio |
| Extraction | `src/lib/ai/local-parser.ts`: keyword, regex and number-word heuristics in EN and ES | `OPENROUTER_API_KEY` → OpenRouter (`OPENROUTER_MODEL`), else `GEMINI_API_KEY` → Gemini (`GEMINI_MODEL`) |
| Guardrails | Same code path | Same code path |
| Persistence | Browser memory; **Reset demo** restores the seed | Supabase (`SUPABASE_SERVICE_ROLE_KEY` on the server) |

If a provider fails, the pipeline records a warning and falls back to the local parser. The API never returns a 500 because a key is missing.

## Guardrails

Every extraction, live or local, passes through `src/lib/ai/guardrails.ts`. The UI re-runs the same checks against the latest approved state and any in-progress edits.

| Guardrail | Effect |
| --- | --- |
| Unknown `budgetItemId` | Dropped and flagged; IDs are never invented |
| Proposed % outside 0–100 | Clamped, raw value kept and flagged |
| Proposed % < approved % (negative delta) | **Mandatory review** |
| Confidence < 0.75 (overall or per item) | **Mandatory review** |
| No explicit percentage in the note | **Mandatory review**; the approved value is kept until a human sets it |
| Evidence quote not found verbatim in the transcript | **Mandatory review** |
| Percentage for scope matching no budget item | **Mandatory review** |
| Material shortage | Info; opens an alert on the board when approved |

Model output and API payloads are validated with strict Zod schemas (`src/lib/ai/schema.ts`). The OpenRouter call requests strict JSON Schema output and retries once with plain JSON mode if the routed provider rejects it.

## Evals

`evals/dataset.json` holds 12 field notes in English and Rioplatense Spanish. They cover a clean single item, mixed items, a shortage, negative and inconsistent %, an out-of-range %, unknown scope, an ambiguous note, spelled-out numbers, progress plus shortage, and progress plus delay. Each case declares its expected budget items and guardrail flags.

```bash
npm run eval -- --dry-run      # local parser + guardrails, no network
npm run eval                   # live pipeline if OPENROUTER_API_KEY or GEMINI_API_KEY is set
npm run eval -- --dry-run --verbose   # print every extraction, alert and guardrail
npm run eval -- --json         # machine-readable results
```

The harness reports budget-item precision, recall and F1, exact-set matches, per-flag accuracy, latency and cost. It exits non-zero only on crashes or schema-invalid output; heuristic misses are reported as scores. `npm run eval` loads `.env.local` / `.env` automatically. Without keys it says so and runs the dry run.

> The dry run scores the deterministic baseline on the cases it was developed against, so treat it as a regression test, not an accuracy claim. The benchmark table in the Audit view is **illustrative** until you run the live eval with your own keys.

## Local setup

Requirements: Node.js 20.12+ (tested on 24) and npm.

```bash
npm install
npm run dev          # http://localhost:3000, demo mode, no keys needed
```

Quality gates:

```bash
npm run typecheck
npm run lint
npm run build
npm run eval -- --dry-run
```

## Optional: live providers and Supabase

1. Copy the env template: `cp .env.example .env.local`
2. **Transcription:** create a key at [console.groq.com](https://console.groq.com) and set `GROQ_API_KEY`.
3. **Extraction:** create a key at [openrouter.ai](https://openrouter.ai) and set `OPENROUTER_API_KEY` (the default model is `deepseek/deepseek-v4.1-flash`; override it with `OPENROUTER_MODEL`). Alternatively set `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com) (`GEMINI_MODEL` defaults to `gemini-2.5-flash-lite`). Gemini can also transcribe audio when no Groq key is present.
4. **Supabase (optional):** create a project, then apply the schema and the demo data:
   ```bash
   # with the Supabase CLI, from the repo root
   supabase link --project-ref <your-project-ref>
   supabase db push                        # runs supabase/migrations/001_init.sql
   psql "$SUPABASE_DB_URL" -f supabase/seed.sql
   # or paste both files into the SQL editor, migration first
   ```
   Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. With the service role key the API routes load budget items from Supabase, store submissions, proposed changes and audit rows, upload media to the private `field-media` bucket and persist decisions. Without it everything stays in demo mode.

### Database

`supabase/migrations/001_init.sql` creates `organizations`, `organization_members`, `projects`, `budget_items`, `submissions`, `proposed_changes`, `alerts`, `certificates` and `audit_logs`:

- Every tenant table carries `organization_id`. RLS is enabled everywhere, and policies are scoped through `organization_members`: members read, contributors write, admins delete.
- `audit_logs` is **append-only**: a trigger blocks UPDATE and DELETE.
- One org flagged `is_public_demo = true` is readable by `anon` so the portfolio demo can read seed data. The end of the migration explains how to lock this down for production.
- A private `field-media` storage bucket (audio and images, 25 MB) with policies keyed on the `{organization_id}/…` path prefix.

`supabase/seed.sql` mirrors the browser demo data and is idempotent.

## API

```bash
# Text note (JSON)
curl -X POST http://localhost:3000/api/submissions/process \
  -H 'Content-Type: application/json' \
  -d '{"text":"La estructura de hormigón quedó al 82%.","locale":"es"}'

# Audio note (multipart): audio = .mp3 .wav .m4a .ogg .webm (≤ 20 MB), optional photo + text
curl -X POST http://localhost:3000/api/submissions/process \
  -F audio=@nota.m4a -F photo=@IMG_2207.jpg -F locale=es

# Decision
curl -X POST http://localhost:3000/api/submissions/SUB-0141/decision \
  -H 'Content-Type: application/json' \
  -d '{"decision":"edit","changes":[{"budgetItemId":"concrete","previousPct":65,"proposedPct":78,"finalPct":76}],"note":"Ajuste por recorrida"}'
```

`/process` returns `{ ok: true, submission, persisted }`. The submission carries the transcript, proposed changes with verbatim evidence quotes, alerts, confidence, guardrails, `mandatoryReview`, `mode` (`live` | `demo-simulated`), model, latency and cost. Errors come back as `{ ok: false, error: { code, message } }` with 400, 413, 415 or 422.

## Deploying to Vercel

1. Import the repository in Vercel; the framework preset is Next.js and no build settings are needed.
2. The deployment works with **no env vars** (demo mode).
3. For live mode, add any of `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. Keep provider keys and the service role key server-side; only the two `NEXT_PUBLIC_` values reach the browser.
4. Audio uploads go through a route handler. For long voice notes, make sure the function's max duration covers transcription plus extraction (usually 3–8 s).

## Project structure

```
src/
  app/                     layout, page, print CSS, API route handlers
  components/
    inbox/                 list, quick capture, detail, audio player, transcript, changes table, action bar
    board/ certificate/ audit/
    providers/             i18n (localStorage locale) and the demo store (reducer + derived state)
    shell/ ui/             sidebar, toasts, buttons, kbd, dots, 4px bars
  lib/
    ai/                    schema (Zod), pipeline, providers, prompt, guardrails, local parser, pricing
    supabase/              browser + server helpers (null-safe without env vars)
    demo-data.ts           project, budget items, submissions, alerts, audit seed
    i18n.ts                complete EN / ES dictionary
    progress.ts            weighted progress, certificate lines, audit hash
supabase/                  migration + seed
evals/dataset.json         12 EN/ES cases
scripts/eval.ts            eval harness (tsx)
```

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript (strict) · Tailwind CSS 4 · Zod 4 · lucide-react · Supabase JS · tsx · ESLint 9 (flat config). Providers are called over plain `fetch`: Groq (OpenAI-compatible transcription), OpenRouter (OpenAI-compatible chat completions) and the Google Gemini REST API.

## Design notes

The UI follows a deliberately quiet B2B system in the spirit of Linear, Ramp and Stripe:
- 95% neutral gray with a single ink action color (`#111827`); amber, green and red appear only for real states.
- 13 px body text, tabular numbers for every %, currency, timestamp, latency and cost, and sentence case throughout.
- Hairlines instead of shadows, a flat KPI strip instead of cards, 4 px progress bars, and an invoice-style certificate sheet.

## Limitations

- Demo state lives in browser memory; a refresh restores the seed (the locale is kept).
- Seed notes ship without audio files, so their players animate the waveform only. Real uploads play back through `<audio>`.
- Authentication UI is out of scope: decisions are attributed to the demo reviewer, Juan Morales.
