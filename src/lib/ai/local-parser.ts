import type { AlertType, Locale, PipelineBudgetItem, Severity } from "../types";
import type { ModelAlert, ModelExtraction, ModelProgressUpdate } from "./schema";

/**
 * Deterministic EN/ES heuristic parser. It is the demo-mode fallback when no
 * API keys are configured (or a provider fails) and the baseline for the eval
 * harness. It never throws and always returns a schema-compliant extraction.
 */

export const LOCAL_PARSER_MODEL = "local-heuristic-v1";

/* -------------------------------------------------------------------------- */
/* Normalization                                                              */
/* -------------------------------------------------------------------------- */

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export function normalize(value: string): string {
  return stripAccents(value.toLowerCase())
    .replace(/[°º]/g, " ")
    .replace(/[’‘]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/\bpor\s?ciento\b/g, "%")
    .replace(/\s+/g, " ");
}

const UNIT_WORDS: Record<string, number> = {
  cero: 0, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16,
  diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21,
  veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS_WORDS: Record<string, number> = {
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const HUNDRED_WORDS: Record<string, number> = {
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600,
  seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800,
  novecientos: 900, novecientas: 900,
};

type NumKind = "unit" | "tens" | "hundreds" | "hundred" | "thousand";

function numKind(word: string): NumKind | null {
  if (word in UNIT_WORDS) return "unit";
  if (word in TENS_WORDS) return "tens";
  if (word in HUNDRED_WORDS) return "hundreds";
  if (word === "hundred") return "hundred";
  if (word === "mil" || word === "thousand") return "thousand";
  return null;
}

function canFollow(prev: NumKind, prevWord: string, next: NumKind, nextWord: string): boolean {
  switch (prev) {
    case "unit":
      return (next === "hundred" || next === "thousand") && UNIT_WORDS[prevWord] < 10;
    case "tens":
      return (next === "unit" && UNIT_WORDS[nextWord] < 10) || next === "thousand";
    case "hundreds":
    case "hundred":
      return next === "unit" || next === "tens" || next === "thousand";
    case "thousand":
      return next === "unit" || next === "tens" || next === "hundreds";
  }
}

function sequenceValue(words: string[]): number {
  let total = 0;
  let current = 0;
  for (const w of words) {
    const kind = numKind(w);
    if (kind === "unit") current += UNIT_WORDS[w];
    else if (kind === "tens") current += TENS_WORDS[w];
    else if (kind === "hundreds") current += HUNDRED_WORDS[w];
    else if (kind === "hundred") current = (current || 1) * 100;
    else if (kind === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
    }
  }
  return total + current;
}

/** Replace spelled-out numbers ("setenta y ocho", "forty-six") with digits. */
export function wordsToDigits(text: string): string {
  const tokens = text.match(/[a-z]+|[^a-z]+/g) ?? [];
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    const kind = numKind(tok);
    if (!kind) {
      out.push(tok);
      i += 1;
      continue;
    }
    const words = [tok];
    let prevKind: NumKind = kind;
    let prevWord = tok;
    let j = i + 1;
    while (j + 1 < tokens.length) {
      const sep = tokens[j];
      let nextIdx = j + 1;
      if (/^\s+$/.test(sep) && (tokens[nextIdx] === "y" || tokens[nextIdx] === "and")) {
        // "cuarenta y seis" / "one hundred and twenty"
        if (!/^\s+$/.test(tokens[nextIdx + 1] ?? "")) break;
        nextIdx += 2;
      } else if (!/^(\s+|-)$/.test(sep)) {
        break;
      }
      const nextWord = tokens[nextIdx];
      const nextKind = nextWord ? numKind(nextWord) : null;
      if (!nextKind || !canFollow(prevKind, prevWord, nextKind, nextWord)) break;
      words.push(nextWord);
      prevKind = nextKind;
      prevWord = nextWord;
      j = nextIdx + 1;
    }
    out.push(String(sequenceValue(words)));
    i = j;
  }
  return out.join("");
}

/* -------------------------------------------------------------------------- */
/* Lexicons                                                                   */
/* -------------------------------------------------------------------------- */

const BUDGET_KEYWORDS: Record<string, string[]> = {
  excavation: [
    "excavacion", "excavar", "fundacion", "pilote", "zapata", "platea", "movimiento de suelo",
    "tosca", "excavation", "foundation", "footing", "pile", "earthwork",
  ],
  concrete: [
    "estructura de hormigon", "hormigon", "hormigonar", "hormigonado", "losa", "columna", "viga",
    "encofr", "desencofr", "armadura", "concrete", "slab", "column", "beam", "formwork", "rebar",
  ],
  masonry: [
    "mamposteria", "ladrillo", "albanil", "tabique", "muro", "pared", "asentado", "masonry",
    "brick", "blockwork", "partition wall", "wall",
  ],
  plumbing: [
    "instalaciones sanitarias", "sanitari", "cloaca", "plomer", "bajada", "desague", "termofusion",
    "plumbing", "plumber", "sewer", "drain", "riser", "water supply", "pvc", "pipe",
  ],
  electrical: [
    "instalaciones electricas", "electric", "cablead", "cable", "recablear", "corrugado",
    "electrical", "wiring", "rewire", "conduit", "breaker", "circuit",
  ],
  finishes: [
    "terminacion", "revoque", "pintura", "contrapiso", "carpeta", "ceramic", "porcelanato", "yeso",
    "durlock", "enduido", "finishes", "finish", "plaster", "paint", "screed", "tiling", "tile",
    "drywall",
  ],
};

const STOPWORDS = new Set([
  "instalaciones", "installations", "estructura", "structure", "terminaciones", "general",
]);

function keywordsFor(item: PipelineBudgetItem): string[] {
  const fromNames = [item.nameEn, item.nameEs].flatMap((name) => {
    const n = normalize(name).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    const words = n.split(" ").filter((w) => w.length >= 6 && !STOPWORDS.has(w));
    return [n, ...words];
  });
  return Array.from(new Set([...(BUDGET_KEYWORDS[item.id] ?? []), ...fromNames])).filter(Boolean);
}

interface MaterialDef {
  re: RegExp;
  en: string;
  es: string;
  item: string | null;
  /** Materials in the same group are reported once per sentence. */
  group: string;
}

const MATERIALS: MaterialDef[] = [
  { re: /ladrillos? huecos?|hollow bricks?/, en: "hollow bricks", es: "ladrillos huecos", item: "masonry", group: "brick" },
  { re: /ladrillos?|bricks?/, en: "bricks", es: "ladrillos", item: "masonry", group: "brick" },
  { re: /bloques?|blocks?\b/, en: "blocks", es: "bloques", item: "masonry", group: "block" },
  { re: /cemento( portland)?|portland|cement\b/, en: "Portland cement", es: "cemento Portland", item: "masonry", group: "cement" },
  { re: /\bcal\b|hydrated lime|\blime\b/, en: "hydrated lime", es: "cal", item: "masonry", group: "lime" },
  { re: /hormigon elaborado|ready-?mix|mixer/, en: "ready-mix concrete", es: "hormigón elaborado", item: "concrete", group: "readymix" },
  { re: /hierros?|barras de acero|rebar|steel bars?/, en: "rebar", es: "hierro", item: "concrete", group: "rebar" },
  { re: /\barena\b|\bsand\b/, en: "sand", es: "arena", item: null, group: "sand" },
  { re: /\bpvc\b/, en: "PVC pipe", es: "caños de PVC", item: "plumbing", group: "pipe" },
  { re: /canos?\b|pipes?\b/, en: "pipe", es: "caños", item: "plumbing", group: "pipe" },
  { re: /cables?\b|\bwire\b/, en: "cable", es: "cable", item: "electrical", group: "cable" },
  { re: /ceramic\w*|porcelanato|tiles?\b/, en: "tiles", es: "cerámicos", item: "finishes", group: "tile" },
  { re: /pintura|\bpaint\b/, en: "paint", es: "pintura", item: "finishes", group: "paint" },
  { re: /\byeso\b|placas? de yeso|plasterboard/, en: "plasterboard", es: "placas de yeso", item: "finishes", group: "plaster" },
];

const QTY_UNITS: Record<string, { en: string; es: string }> = {
  bolsas: { en: "bags", es: "bolsas" },
  bolsa: { en: "bag", es: "bolsa" },
  bags: { en: "bags", es: "bolsas" },
  bag: { en: "bag", es: "bolsa" },
  unidades: { en: "units", es: "unidades" },
  units: { en: "units", es: "unidades" },
  m2: { en: "m²", es: "m²" },
  m3: { en: "m³", es: "m³" },
  toneladas: { en: "t", es: "t" },
  tons: { en: "t", es: "t" },
  tn: { en: "t", es: "t" },
  t: { en: "t", es: "t" },
  kg: { en: "kg", es: "kg" },
  barras: { en: "bars", es: "barras" },
  bars: { en: "bars", es: "barras" },
  lengths: { en: "lengths", es: "tiras" },
  tiras: { en: "lengths", es: "tiras" },
  rollos: { en: "rolls", es: "rollos" },
  rolls: { en: "rolls", es: "rollos" },
  pallets: { en: "pallets", es: "pallets" },
  metros: { en: "m", es: "m" },
  meters: { en: "m", es: "m" },
};

const SHORTAGE_RE =
  /\b(?:faltan?(?!\s+(?:poco|nada|muy|terminar|un poco))|faltante|faltaron|no hay|no llego|no llegaron|no vino|no vinieron|sin stock|nos quedamos sin|quedamos sin|se acabo|se acabaron|shortage|short (?:on|of)\b|(?:we're|were|we are) short|short \d|ran out|run out|running out|out of stock|missing|didn'?t arrive|did not arrive|haven'?t arrived|no delivery|backorder)/;
const STOP_RE = /\b(?:se para|se frena|frena|parad[oa]|paraliz|stops?|stopped|halt|standstill|blocked|bloquead)/;
const DELAY_RE =
  /\b(?:lluvia|llovio|llueve|lloviendo|rain|rained|raining|storm|tormenta|demora|demorad|atraso|atrasad|retras|delay|delayed|slipped|postergad|postponed|huelga|strike)/;
const QUALITY_RE =
  /\b(?:rechaz|rejected|failed inspection|no paso la inspeccion|recablear|rewire|rehacer|redo|demoler|demolish|tear down|tore down|torn down|fisura|crack|filtracion|leak|mal ejecutad|defect)/;
const SAFETY_RE =
  /\b(?:accidente|accident|lesion|injur|herid[oa]|hurt|caida de altura|fall from|sin arnes|no harness|sin casco|no helmet)/;
const VAGUE_RE =
  /\b(?:mas o menos|maso\b|un cacho|un poco|aprox|creo que|no se\b|no sabria|capaz|quizas|tal vez|calculo que mas|about|roughly|more or less|i think|maybe|kind of|a bit|somewhat|around|i guess|not sure|ish\b)/;
const REGRESSION_RE =
  /\b(?:bajo|bajamos|retroced|went down|dropped|lower than|menos de lo|tear down|tore down|demoler|recablear|rewire|rehacer|redo)/;
const PROGRESS_RE =
  /\b(?:avanz|termin(?:amos|aron|e)|cerramos|cerraron|pasaron|pasamos|colocamos|colocaron|instalamos|instalaron|llenamos|hormigonamos|levantamos|arrancamos|finished|completed|installed|poured|ran\b|closed|progress|advanced|moved|started|done)/;
const ANAPHORA_RE = /^(?:con eso|con esto|asi que|so\b|that puts|with that|this puts|eso|esto|it's|it is|we're|we are|estamos|quedamos|queda|estaria)/;
const NEGATED_PREFIX_RE =
  /\b(?:no|not|ni|instead of|en vez del?|en lugar del?|rather than)\s+(?:en\s+)?(?:el\s+|la\s+|the\s+|un\s+|a\s+)?(?:about\s+|around\s+)?$/;
const INCREMENT_PREFIX_RE =
  /\b(?:avanzamos|sumamos|subimos|subio|advanced|gained|added|another|otro|otra)\s+(?:un\s+|otro\s+|an?\s+|el\s+)?(?:additional\s+)?$/;
const INCREMENT_SUFFIX_RE = /^\s*(?:%|por ?ciento|percent)?\s*(?:mas|more)\b/;

/* -------------------------------------------------------------------------- */
/* Sentence and clause segmentation                                           */
/* -------------------------------------------------------------------------- */

interface Segment {
  text: string;
  norm: string;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function splitClauses(sentence: string): string[] {
  return sentence
    .split(/(?<=[,;:])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function toSegment(text: string): Segment {
  return { text, norm: wordsToDigits(normalize(text)) };
}

function cleanQuote(text: string): string {
  return text.replace(/^[\s,;:]+/, "").replace(/[\s,;:.!?]+$/, "");
}

/* -------------------------------------------------------------------------- */
/* Detection helpers                                                          */
/* -------------------------------------------------------------------------- */

interface KeywordHit {
  itemId: string;
  keyword: string;
  pos: number;
}

interface PctHit {
  value: number;
  pos: number;
  increment: boolean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findKeywords(norm: string, keywordIndex: Map<string, string[]>): KeywordHit[] {
  const hits: KeywordHit[] = [];
  for (const [itemId, keywords] of keywordIndex) {
    for (const kw of keywords) {
      const re = new RegExp(`\\b${escapeRegExp(kw)}`, "g");
      let m: RegExpExecArray | null;
      while ((m = re.exec(norm)) !== null) {
        hits.push({ itemId, keyword: kw, pos: m.index });
      }
    }
  }
  return hits.sort((a, b) => a.pos - b.pos);
}

function parseNumber(raw: string): number {
  return Number(raw.replace(",", "."));
}

function findPercentages(norm: string): PctHit[] {
  const hits: PctHit[] = [];
  const pctRe = /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|por\s?ciento\b|porciento\b|percent\b|per\s+cent\b|pct\b)/g;
  const atRe =
    /\b(?:al|at)\s+(?:un\s+|el\s+|about\s+|around\s+)?(\d{1,3}(?:[.,]\d{1,2})?)\b(?!\s*(?:%|por\b|percent|[.,]\d|bolsas|bags|m2|m3|m\b|mm|cm|kg|t\b|tn|unidades|units|pisos?|floors?|dias|days|hs\b|horas|hours|am\b|pm\b|de\b|of\b))/g;
  for (const re of [pctRe, atRe]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(norm)) !== null) {
      const numStart = m.index + m[0].indexOf(m[1]);
      if (hits.some((h) => h.pos === numStart)) continue;
      const before = norm.slice(Math.max(0, numStart - 32), numStart);
      if (NEGATED_PREFIX_RE.test(before)) continue;
      const after = norm.slice(numStart + m[1].length, numStart + m[1].length + 24);
      hits.push({
        value: parseNumber(m[1]),
        pos: numStart,
        increment: INCREMENT_PREFIX_RE.test(before) || INCREMENT_SUFFIX_RE.test(after),
      });
    }
  }
  return hits.sort((a, b) => a.pos - b.pos);
}

const DIMENSION_UNITS = new Set(["mm", "cm", "pulgadas", "inch", "inches", "in"]);

function findQuantityBefore(norm: string, materialPos: number): { qty: string; unit: string | null } | null {
  let start = Math.max(0, materialPos - 56);
  // Never start in the middle of a token (e.g. "40" cut to "0").
  if (start > 0) {
    const nextSpace = norm.indexOf(" ", start);
    start = nextSpace === -1 || nextSpace > materialPos ? materialPos : nextSpace + 1;
  }
  const prefix = norm.slice(start, materialPos);
  const re = /(\d[\d.,]*)\s*([a-z0-9]+)?\s+(?:de\s+|of\s+)?/g;
  let best: { qty: string; unit: string | null } | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(prefix)) !== null) {
    const token = m[2] ?? "";
    if (DIMENSION_UNITS.has(token)) continue;
    const unit = token && QTY_UNITS[token] ? token : null;
    const between = prefix.slice(m.index + m[0].length).trim();
    const gapWords = between ? between.split(/\s+/) : [];
    // Allow a short descriptor between quantity and material ("30 lengths of 110 mm PVC").
    if (gapWords.length > 3 || /[,;]|\b(?:y|and|pero|but)\b/.test(between)) continue;
    if (unit || gapWords.length === 0) best = { qty: m[1].replace(/[.,]$/, ""), unit };
  }
  return best;
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/* -------------------------------------------------------------------------- */
/* Main entry point                                                           */
/* -------------------------------------------------------------------------- */

export interface LocalParseInput {
  text: string;
  locale: Locale;
  budgetItems: PipelineBudgetItem[];
}

interface ChangeCandidate {
  itemId: string;
  keyword: string;
  value: number | null;
  increment: boolean;
  quote: string;
  confidence: number;
  carried: boolean;
}

export function parseFieldNoteLocally(input: LocalParseInput): ModelExtraction {
  const { locale, budgetItems } = input;
  const text = input.text.trim();
  const itemById = new Map(budgetItems.map((b) => [b.id, b]));
  const nameOf = (id: string) => {
    const item = itemById.get(id);
    return item ? (locale === "es" ? item.nameEs : item.nameEn) : id;
  };
  const keywordIndex = new Map(budgetItems.map((b) => [b.id, keywordsFor(b)]));

  const fullNorm = wordsToDigits(normalize(text));
  const vagueNote = VAGUE_RE.test(fullNorm);
  const regressionNote = REGRESSION_RE.test(fullNorm);
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  const explicit = new Map<string, ChangeCandidate>();
  const implicit = new Map<string, ChangeCandidate>();
  const alerts: ModelAlert[] = [];
  let unmappedPct = false;
  let delayRaised = false;
  let lastMentioned: string | null = null;

  for (const sentenceText of splitSentences(text)) {
    const sentence = toSegment(sentenceText);
    const clauses = splitClauses(sentenceText).map(toSegment);
    const kwHits = findKeywords(sentence.norm, keywordIndex);
    const pctHits = findPercentages(sentence.norm);
    const sentenceVague = VAGUE_RE.test(sentence.norm);

    // 1) Explicit percentages → nearest budget item keyword.
    for (const pct of pctHits) {
      let target: KeywordHit | null = null;
      let bestScore = Number.POSITIVE_INFINITY;
      for (const hit of kwHits) {
        if (explicit.has(hit.itemId)) continue;
        const score = hit.pos <= pct.pos ? pct.pos - hit.pos : (hit.pos - pct.pos) * 1.5 + 10;
        if (score < bestScore) {
          bestScore = score;
          target = hit;
        }
      }
      let carried = false;
      if (!target && kwHits.length === 0 && lastMentioned && !explicit.has(lastMentioned) && ANAPHORA_RE.test(sentence.norm.trim())) {
        target = { itemId: lastMentioned, keyword: "", pos: 0 };
        carried = true;
      }
      if (!target) {
        if (kwHits.length === 0) unmappedPct = true;
        continue;
      }
      const clause =
        clauses.find((c) => findPercentages(c.norm).some((p) => p.value === pct.value)) ?? sentence;
      const clauseHasKeyword = findKeywords(clause.norm, keywordIndex).some((h) => h.itemId === target.itemId);
      let confidence = 0.88;
      if (sentenceVague) confidence -= 0.14;
      if (regressionNote) confidence -= 0.08;
      if (carried) confidence -= 0.1;
      if (pct.increment) confidence -= 0.05;
      if (pctHits.length > 1) confidence -= 0.04;
      if (pct.value > 100) confidence -= 0.25;
      explicit.set(target.itemId, {
        itemId: target.itemId,
        keyword: target.keyword,
        value: pct.value,
        increment: pct.increment,
        quote: cleanQuote(clauseHasKeyword ? clause.text : sentence.text),
        confidence,
        carried,
      });
    }

    // 2) Budget items mentioned with progress verbs but no percentage.
    if (PROGRESS_RE.test(sentence.norm)) {
      for (const hit of kwHits) {
        if (explicit.has(hit.itemId) || implicit.has(hit.itemId)) continue;
        if (pctHits.length > 0 && kwHits.every((h) => h.itemId === hit.itemId)) continue;
        implicit.set(hit.itemId, {
          itemId: hit.itemId,
          keyword: hit.keyword,
          value: null,
          increment: false,
          quote: cleanQuote(
            clauses.find((c) => findKeywords(c.norm, keywordIndex).some((h) => h.itemId === hit.itemId))?.text ??
              sentence.text,
          ),
          confidence: sentenceVague ? 0.42 : 0.52,
          carried: false,
        });
      }
    }
    if (kwHits.length > 0) lastMentioned = kwHits[kwHits.length - 1].itemId;

    // 3) Alerts.
    const sentenceItem = kwHits[0]?.itemId ?? null;
    let shortageRaised = false;
    if (SHORTAGE_RE.test(sentence.norm)) {
      const seen = new Set<string>();
      for (const mat of MATERIALS) {
        const m = mat.re.exec(sentence.norm);
        if (!m || seen.has(mat.group)) continue;
        seen.add(mat.group);
        const qty = findQuantityBefore(sentence.norm, m.index);
        const unit = qty?.unit ? QTY_UNITS[qty.unit][locale] : "";
        const materialName = mat[locale];
        const message =
          locale === "es"
            ? qty
              ? `Faltan ${qty.qty}${unit ? ` ${unit}` : ""} de ${materialName}`
              : `Faltante de ${materialName}`
            : qty
              ? `Short ${qty.qty}${unit ? ` ${unit}` : ""} of ${materialName}`
              : `Shortage of ${materialName}`;
        const clause = clauses.find((c) => SHORTAGE_RE.test(c.norm) || mat.re.test(c.norm)) ?? sentence;
        alerts.push({
          type: "material_shortage",
          severity: STOP_RE.test(fullNorm) ? "high" : "medium",
          message,
          budgetItemId: kwHits.find((h) => h.itemId === mat.item)?.itemId ?? sentenceItem ?? mat.item,
          evidenceQuote: cleanQuote(clause.text),
        });
        shortageRaised = true;
        if (seen.size >= 2) break;
      }
    }

    const pushAlert = (type: AlertType, severity: Severity, prefixEn: string, prefixEs: string) => {
      const quote = cleanQuote(sentence.text);
      alerts.push({
        type,
        severity,
        message: `${locale === "es" ? prefixEs : prefixEn}: ${truncate(quote, 96)}`,
        budgetItemId: sentenceItem,
        evidenceQuote: quote,
      });
    };

    if (SAFETY_RE.test(sentence.norm)) pushAlert("safety", "high", "Safety", "Seguridad");
    else if (QUALITY_RE.test(sentence.norm)) pushAlert("quality_issue", "medium", "Quality", "Calidad");
    else if (!shortageRaised && !delayRaised && DELAY_RE.test(sentence.norm)) {
      pushAlert("schedule_delay", "medium", "Delay", "Demora");
      delayRaised = true;
    }
  }

  // Assemble progress updates.
  const updates: ModelProgressUpdate[] = [];
  for (const c of explicit.values()) {
    const item = itemById.get(c.itemId);
    if (!item) continue;
    const proposed = c.increment && c.value !== null ? item.currentPct + c.value : (c.value ?? item.currentPct);
    const pctLabel = `${c.value}%`;
    const rationale =
      locale === "es"
        ? `${c.carried ? "Porcentaje en una frase sin rubro; se asocia al rubro mencionado antes" : `Palabra clave "${c.keyword}" y ${pctLabel} en la misma frase`}${c.increment ? ", leído como incremento sobre el avance aprobado" : ""}.`
        : `${c.carried ? "Percentage in a sentence without a budget item; linked to the item mentioned just before" : `Keyword "${c.keyword}" and ${pctLabel} in the same sentence`}${c.increment ? ", read as an increment over the approved progress" : ""}.`;
    updates.push({
      budgetItemId: c.itemId,
      proposedPct: proposed,
      explicitPercentage: true,
      evidenceQuote: c.quote,
      rationale,
      confidence: round2(Math.min(0.97, Math.max(0.2, c.confidence))),
    });
  }
  for (const c of implicit.values()) {
    if (explicit.has(c.itemId)) continue;
    const item = itemById.get(c.itemId);
    if (!item) continue;
    updates.push({
      budgetItemId: c.itemId,
      proposedPct: item.currentPct,
      explicitPercentage: false,
      evidenceQuote: c.quote,
      rationale:
        locale === "es"
          ? `Se menciona "${c.keyword}" sin porcentaje; se mantiene el ${item.currentPct}% aprobado hasta que alguien lo confirme.`
          : `"${c.keyword}" is mentioned without a percentage; keeps the approved ${item.currentPct}% until someone confirms it.`,
      confidence: c.confidence,
    });
  }

  // Overall confidence.
  let confidence: number;
  if (updates.length > 0) {
    confidence = Math.min(...updates.map((u) => u.confidence)) - 0.03 * (updates.length - 1);
    if (unmappedPct) confidence -= 0.15;
  } else if (alerts.length > 0) {
    confidence = vagueNote ? 0.68 : 0.82;
  } else {
    confidence = unmappedPct ? 0.45 : 0.4;
  }
  // Very short notes are only penalised when they carry no concrete figure or alert.
  if (wordCount < 6 && updates.every((u) => !u.explicitPercentage) && alerts.length === 0) confidence -= 0.15;
  confidence = round2(Math.min(0.97, Math.max(0.2, confidence)));

  // Title.
  const explicitUpdates = updates.filter((u) => u.explicitPercentage);
  let title: string;
  if (explicitUpdates.length > 0) {
    const first = explicitUpdates[0];
    const more = updates.length - 1;
    const pct = Math.round(first.proposedPct * 10) / 10;
    title =
      locale === "es"
        ? `${nameOf(first.budgetItemId)} al ${pct}%${more > 0 ? ` y ${more} rubro${more > 1 ? "s" : ""} más` : ""}`
        : `${nameOf(first.budgetItemId)} at ${pct}%${more > 0 ? ` + ${more} more item${more > 1 ? "s" : ""}` : ""}`;
  } else if (updates.length > 0) {
    title = locale === "es" ? `Avance en ${nameOf(updates[0].budgetItemId)}` : `Progress on ${nameOf(updates[0].budgetItemId)}`;
  } else if (alerts.length > 0) {
    title = truncate(alerts[0].message, 64);
  } else {
    title = truncate(splitSentences(text)[0] ?? text, 64) || (locale === "es" ? "Parte sin contenido" : "Empty note");
  }

  const explicitCount = explicitUpdates.length;
  const rationale =
    locale === "es"
      ? `Parser local (sin clave de API): ${updates.length} rubro(s) detectados por palabras clave, ${explicitCount} con porcentaje explícito y ${alerts.length} alerta(s).${unmappedPct ? " Hay un porcentaje que no se pudo asociar a ningún rubro." : ""}${vagueNote ? " El parte usa expresiones vagas." : ""}`
      : `Local parser (no API key): ${updates.length} budget item(s) matched by keyword, ${explicitCount} with an explicit percentage and ${alerts.length} alert(s).${unmappedPct ? " A percentage could not be linked to any budget item." : ""}${vagueNote ? " The note uses vague wording." : ""}`;

  return {
    title: truncate(title, 120),
    progressUpdates: updates,
    alerts: alerts.slice(0, 6),
    confidence,
    rationale,
  };
}

/** True when the local parser saw a percentage it could not attach to a budget item. */
export function hasUnmappedPercentage(text: string, budgetItems: PipelineBudgetItem[]): boolean {
  const keywordIndex = new Map(budgetItems.map((b) => [b.id, keywordsFor(b)]));
  return splitSentences(text).some((s) => {
    const seg = toSegment(s);
    return findPercentages(seg.norm).length > 0 && findKeywords(seg.norm, keywordIndex).length === 0;
  });
}
