/**
 * ObraFlow eval harness.
 *
 *   npm run eval -- --dry-run     deterministic local parser + guardrails (no network)
 *   npm run eval                  live pipeline when OPENROUTER_API_KEY or GEMINI_API_KEY is set
 *
 * Flags: --verbose prints every extraction, --json prints machine-readable results.
 * Exits 1 only on crashes or schema-invalid outputs; heuristic mismatches are
 * reported as scores, not failures.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { DEMO_BUDGET_ITEMS, DEMO_SUBMISSIONS } from "../src/lib/demo-data";
import { deriveCurrentPcts, toPipelineBudgetItems } from "../src/lib/progress";
import {
  hasLiveExtractionKeys,
  processSubmission,
  readPipelineEnv,
} from "../src/lib/ai/pipeline";
import { CONFIDENCE_THRESHOLD, ProcessedSubmissionSchema, type ProcessedSubmission } from "../src/lib/ai/schema";

const FLAG_NAMES = ["negative_delta", "low_confidence", "material_shortage", "valid_ids", "out_of_range"] as const;
type FlagName = (typeof FLAG_NAMES)[number];

const EvalCaseSchema = z
  .object({
    id: z.string(),
    locale: z.enum(["en", "es"]),
    category: z.string(),
    text: z.string().min(1),
    expectedBudgetItemIds: z.array(z.string()).optional(),
    expectedFlags: z
      .object({
        negative_delta: z.boolean().optional(),
        low_confidence: z.boolean().optional(),
        material_shortage: z.boolean().optional(),
        valid_ids: z.boolean().optional(),
        out_of_range: z.boolean().optional(),
      })
      .strict(),
    notes: z.string(),
  })
  .strict();

const DatasetSchema = z.object({
  version: z.number(),
  description: z.string(),
  cases: z.array(EvalCaseSchema).min(1),
});

type EvalCase = z.infer<typeof EvalCaseSchema>;

interface CaseResult {
  id: string;
  locale: string;
  ok: boolean;
  error: string | null;
  idsExpected: string[] | null;
  idsActual: string[];
  idsMatch: boolean | null;
  flagHits: number;
  flagTotal: number;
  flagMisses: string[];
  confidence: number | null;
  mandatoryReview: boolean | null;
  mode: string;
  model: string;
  latencyMs: number;
  costUsd: number;
}

function loadEnvFiles(): void {
  for (const file of [".env.local", ".env"]) {
    const path = resolve(process.cwd(), file);
    if (existsSync(path) && typeof process.loadEnvFile === "function") {
      try {
        process.loadEnvFile(path);
      } catch {
        // Ignore malformed env files; the harness falls back to dry-run.
      }
    }
  }
}

function computeFlags(sub: ProcessedSubmission, validIds: Set<string>): Record<FlagName, boolean> {
  const codes = new Set(sub.guardrails.map((g) => g.code));
  return {
    negative_delta: codes.has("negative_delta"),
    low_confidence: sub.confidence < CONFIDENCE_THRESHOLD,
    material_shortage: sub.alerts.some((a) => a.type === "material_shortage"),
    valid_ids: !codes.has("unknown_budget_item") && sub.changes.every((c) => validIds.has(c.budgetItemId)),
    out_of_range: codes.has("out_of_range"),
  };
}

function pad(value: string, width: number): string {
  return value.length >= width ? value.slice(0, width) : value + " ".repeat(width - value.length);
}

function pct(n: number, d: number): string {
  return d === 0 ? "—" : `${((n / d) * 100).toFixed(1)}%`;
}

async function runCase(
  c: EvalCase,
  forceLocal: boolean,
  validIds: Set<string>,
): Promise<{ result: CaseResult; submission: ProcessedSubmission | null }> {
  const budgetItems = toPipelineBudgetItems(DEMO_BUDGET_ITEMS, deriveCurrentPcts(DEMO_BUDGET_ITEMS, DEMO_SUBMISSIONS));
  const base: CaseResult = {
    id: c.id,
    locale: c.locale,
    ok: false,
    error: null,
    idsExpected: c.expectedBudgetItemIds ?? null,
    idsActual: [],
    idsMatch: null,
    flagHits: 0,
    flagTotal: 0,
    flagMisses: [],
    confidence: null,
    mandatoryReview: null,
    mode: "—",
    model: "—",
    latencyMs: 0,
    costUsd: 0,
  };
  try {
    const submission = await processSubmission({
      text: c.text,
      locale: c.locale,
      budgetItems,
      submissionId: `EVAL-${c.id}`,
      submitterName: "eval",
      forceLocal,
    });
    // Belt and braces: the pipeline already parses, re-validate the public contract.
    const parsed = ProcessedSubmissionSchema.safeParse(submission);
    if (!parsed.success) {
      return { result: { ...base, error: `schema: ${parsed.error.issues[0]?.message ?? "invalid"}` }, submission: null };
    }
    const flags = computeFlags(submission, validIds);
    const expected = FLAG_NAMES.flatMap((name) => {
      const value = c.expectedFlags[name];
      return value === undefined ? [] : [[name, value] as const];
    });
    const misses = expected.filter(([name, value]) => flags[name] !== value).map(([name, value]) => `${name}=${value ? "T" : "F"}`);
    const idsActual = Array.from(new Set(submission.changes.map((ch) => ch.budgetItemId))).sort();
    const idsExpected = c.expectedBudgetItemIds ? [...c.expectedBudgetItemIds].sort() : null;
    return {
      result: {
        ...base,
        ok: true,
        idsActual,
        idsMatch: idsExpected ? JSON.stringify(idsExpected) === JSON.stringify(idsActual) : null,
        flagHits: expected.length - misses.length,
        flagTotal: expected.length,
        flagMisses: misses,
        confidence: submission.confidence,
        mandatoryReview: submission.mandatoryReview,
        mode: submission.mode,
        model: submission.model,
        latencyMs: submission.latencyMs,
        costUsd: submission.costUsd,
      },
      submission,
    };
  } catch (err) {
    return { result: { ...base, error: err instanceof Error ? err.message : String(err) }, submission: null };
  }
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const verbose = args.has("--verbose");
  const asJson = args.has("--json");
  let dryRun = args.has("--dry-run");

  loadEnvFiles();
  const env = readPipelineEnv();
  if (!dryRun && !hasLiveExtractionKeys(env)) {
    console.log(
      "No OPENROUTER_API_KEY or GEMINI_API_KEY found (checked process env, .env.local, .env).\n" +
        "Running the deterministic dry-run instead. Add a key to measure a live model.\n",
    );
    dryRun = true;
  }

  const datasetPath = resolve(process.cwd(), "evals/dataset.json");
  const raw: unknown = JSON.parse(readFileSync(datasetPath, "utf8"));
  const dataset = DatasetSchema.parse(raw);
  const validIds = new Set(DEMO_BUDGET_ITEMS.map((b) => b.id));

  const modeLabel = dryRun ? "dry-run (local parser + guardrails)" : "live pipeline";
  if (!asJson) {
    console.log(`ObraFlow evals · ${dataset.cases.length} cases · ${modeLabel}\n`);
  }

  const results: CaseResult[] = [];
  const outputs: { id: string; submission: ProcessedSubmission | null }[] = [];
  for (const c of dataset.cases) {
    const { result, submission } = await runCase(c, dryRun, validIds);
    results.push(result);
    outputs.push({ id: c.id, submission });
  }

  // Micro-averaged budget item precision / recall / F1.
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const r of results) {
    if (!r.ok || !r.idsExpected) continue;
    const expected = new Set(r.idsExpected);
    const actual = new Set(r.idsActual);
    for (const id of actual) {
      if (expected.has(id)) tp++;
      else fp++;
    }
    for (const id of expected) if (!actual.has(id)) fn++;
  }
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const flagHits = results.reduce((s, r) => s + r.flagHits, 0);
  const flagTotal = results.reduce((s, r) => s + r.flagTotal, 0);
  const idCases = results.filter((r) => r.idsMatch !== null);
  const idExact = idCases.filter((r) => r.idsMatch).length;
  const crashes = results.filter((r) => !r.ok);
  const avgLatency = results.reduce((s, r) => s + r.latencyMs, 0) / Math.max(1, results.length);
  const totalCost = results.reduce((s, r) => s + r.costUsd, 0);

  const flagAccuracy = Object.fromEntries(
    FLAG_NAMES.map((name) => {
      let hits = 0;
      let total = 0;
      dataset.cases.forEach((c, i) => {
        const expected = c.expectedFlags[name];
        const r = results[i];
        if (expected === undefined || !r.ok) return;
        total++;
        if (!r.flagMisses.some((m) => m.startsWith(`${name}=`))) hits++;
      });
      return [name, { hits, total }];
    }),
  ) as Record<FlagName, { hits: number; total: number }>;

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          mode: dryRun ? "dry-run" : "live",
          summary: { precision, recall, f1, flagHits, flagTotal, idExact, idCases: idCases.length, crashes: crashes.length, avgLatencyMs: avgLatency, totalCostUsd: totalCost },
          flagAccuracy,
          results,
        },
        null,
        2,
      ),
    );
  } else {
    const header =
      pad("case", 30) + pad("loc", 4) + pad("ids", 5) + pad("flags", 7) + pad("conf", 6) + pad("review", 7) + pad("mode", 16) + pad("ms", 7) + "notes";
    console.log(header);
    console.log("-".repeat(header.length + 20));
    for (const r of results) {
      const ids = r.idsMatch === null ? "—" : r.idsMatch ? "ok" : "miss";
      const notes = r.error
        ? `ERROR ${r.error}`
        : [
            r.idsMatch === false ? `ids got [${r.idsActual.join(",")}] want [${(r.idsExpected ?? []).join(",")}]` : "",
            r.flagMisses.length ? `flag mismatch ${r.flagMisses.join(" ")}` : "",
          ]
            .filter(Boolean)
            .join(" · ");
      console.log(
        pad(r.id, 30) +
          pad(r.locale, 4) +
          pad(ids, 5) +
          pad(`${r.flagHits}/${r.flagTotal}`, 7) +
          pad(r.confidence === null ? "—" : r.confidence.toFixed(2), 6) +
          pad(r.mandatoryReview === null ? "—" : r.mandatoryReview ? "yes" : "no", 7) +
          pad(r.mode, 16) +
          pad(String(r.latencyMs), 7) +
          notes,
      );
    }
    console.log("");
    console.log(`Budget item F1        ${f1.toFixed(3)}  (precision ${precision.toFixed(3)}, recall ${recall.toFixed(3)})`);
    console.log(`Exact budget item set ${idExact}/${idCases.length} (${pct(idExact, idCases.length)})`);
    console.log(`Guardrail flags       ${flagHits}/${flagTotal} (${pct(flagHits, flagTotal)})`);
    for (const name of FLAG_NAMES) {
      const { hits, total } = flagAccuracy[name];
      if (total > 0) console.log(`  ${pad(name, 20)} ${hits}/${total}`);
    }
    console.log(`Avg latency           ${avgLatency.toFixed(1)} ms`);
    console.log(`Total cost            USD ${totalCost.toFixed(6)}`);
    console.log(`Schema-valid outputs  ${results.length - crashes.length}/${results.length}`);

    if (verbose) {
      console.log("\nExtractions:");
      for (const o of outputs) {
        if (!o.submission) continue;
        const s = o.submission;
        console.log(`\n# ${o.id} — ${s.title}`);
        for (const ch of s.changes) {
          console.log(`  change ${ch.budgetItemId}: ${ch.previousPct}% → ${ch.proposedPct}% (reported ${ch.reportedPct ?? "—"}, conf ${ch.confidence}) “${ch.evidenceQuote}”`);
        }
        for (const a of s.alerts) console.log(`  alert  ${a.type}/${a.severity}: ${a.message}`);
        for (const g of s.guardrails) console.log(`  guard  ${g.severity} ${g.code}: ${g.message}`);
      }
    }
  }

  if (crashes.length > 0) {
    console.error(`\n${crashes.length} case(s) crashed or produced schema-invalid output.`);
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error("Eval harness crashed:", err);
  process.exitCode = 1;
});
