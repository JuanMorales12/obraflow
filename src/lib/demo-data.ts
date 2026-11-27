import type {
  AuditEntry,
  BudgetItem,
  Project,
  ProjectAlert,
  Submission,
} from "./types";

/**
 * Zero-login demo dataset. Everything here is plain data so it can be shared
 * by the browser demo, the API routes (as the default project when Supabase is
 * not configured) and the eval harness.
 *
 * Demo reference clock: 27 Nov 2026, 14:06 (America/Argentina/Buenos_Aires).
 */

export const DEMO_REVIEWER = "Juan Morales";

export const DEMO_PROJECT: Project = {
  id: "00000000-0000-4000-8000-000000000101",
  name: "Edificio Mitre 1420 — Avellaneda",
  location: "Av. Mitre 1420, Avellaneda, Buenos Aires",
  contractValueUsd: 1_840_000,
  currency: "USD",
  contractor: "Constructora Sur Andino S.A.",
  client: "Inversiones Mitre 1420 S.R.L.",
  certificateNumber: "04",
  previousCertificateNumber: "03",
  periodStart: "2026-11-01",
  periodEnd: "2026-11-27",
  issueDate: "2026-11-27",
};

/**
 * Six budget items (rubros). Budgets add up to the USD 1,840,000 contract.
 * `previousCertifiedPct` is the cumulative % certified through certificate
 * N° 03 (weighted: 36.0% → USD 662,400).
 */
export const DEMO_BUDGET_ITEMS: BudgetItem[] = [
  {
    id: "excavation",
    code: "01",
    nameEn: "Excavation & foundations",
    nameEs: "Excavación y fundaciones",
    budgetUsd: 147_200,
    unitEn: "m³",
    unitEs: "m³",
    contractQty: 2_450,
    plannedPct: 100,
    previousCertifiedPct: 100,
  },
  {
    id: "concrete",
    code: "02",
    nameEn: "Concrete structure",
    nameEs: "Estructura de hormigón",
    budgetUsd: 515_200,
    unitEn: "m³",
    unitEs: "m³",
    contractQty: 1_180,
    plannedPct: 70,
    previousCertifiedPct: 60,
  },
  {
    id: "masonry",
    code: "03",
    nameEn: "Masonry",
    nameEs: "Mampostería",
    budgetUsd: 331_200,
    unitEn: "m²",
    unitEs: "m²",
    contractQty: 6_900,
    plannedPct: 45,
    previousCertifiedPct: 30,
  },
  {
    id: "plumbing",
    code: "04",
    nameEn: "Plumbing",
    nameEs: "Instalaciones sanitarias",
    budgetUsd: 184_000,
    unitEn: "LS",
    unitEs: "gl",
    contractQty: 1,
    plannedPct: 32,
    previousCertifiedPct: 30,
  },
  {
    id: "electrical",
    code: "05",
    nameEn: "Electrical",
    nameEs: "Instalaciones eléctricas",
    budgetUsd: 184_000,
    unitEn: "LS",
    unitEs: "gl",
    contractQty: 1,
    plannedPct: 30,
    previousCertifiedPct: 28,
  },
  {
    id: "finishes",
    code: "06",
    nameEn: "Finishes",
    nameEs: "Terminaciones",
    budgetUsd: 478_400,
    unitEn: "m²",
    unitEs: "m²",
    contractQty: 9_800,
    plannedPct: 4,
    previousCertifiedPct: 0,
  },
];

const SEED_MODEL = "Groq Whisper v3 Turbo + DeepSeek V4.1 Flash";
const SEED_TRANSCRIPTION_MODEL = "groq/whisper-large-v3-turbo";

/**
 * Field submissions. SUB-0131 and SUB-0135 were reviewed earlier in the
 * period (they explain why certificate N° 04 does not start empty). The three
 * pending ones are the demo cases.
 */
export const DEMO_SUBMISSIONS: Submission[] = [
  {
    id: "SUB-0141",
    title: {
      en: "Columns poured on floors 3–4",
      es: "Hormigonado de columnas 3° y 4° piso",
    },
    submitter: {
      name: "Carlos Pérez",
      role: { en: "Site engineer", es: "Ingeniero de obra" },
    },
    createdAt: "2026-11-27T13:52:00-03:00",
    source: "audio",
    locale: "es",
    audio: {
      fileName: "columnas-p3-p4.m4a",
      durationSec: 19,
      url: null,
      urls: { es: "/audio/SUB-0141-es.mp3", en: "/audio/SUB-0141-en.mp3" },
      durationSecs: { es: 19, en: 17 },
    },
    photo: {
      fileName: "IMG_2207.JPG",
      meta: {
        en: "2.4 MB · 4032 × 3024 · Nov 27, 13:41",
        es: "2,4 MB · 4032 × 3024 · 27 nov, 13:41",
      },
      url: null,
    },
    transcript: {
      es: "Juan, te paso el parte de hoy. Terminamos de hormigonar las columnas del tercer y cuarto piso, mañana a primera hora desencoframos. Con eso la estructura de hormigón queda al setenta y ocho por ciento según el cómputo. El viernes arrancamos con el encofrado de la losa del quinto. Te mando foto de las columnas del cuarto.",
      en: "Juan, here's today's report. We finished pouring the columns on the third and fourth floors; we strip the formwork first thing tomorrow. That puts the concrete structure at seventy-eight percent per the quantity takeoff. On Friday we start forming the fifth-floor slab. Sending you a photo of the fourth-floor columns.",
    },
    changes: [
      {
        id: "SUB-0141-c1",
        budgetItemId: "concrete",
        proposedPct: 78,
        reportedPct: 78,
        evidenceQuote: {
          es: "la estructura de hormigón queda al setenta y ocho por ciento según el cómputo",
          en: "That puts the concrete structure at seventy-eight percent per the quantity takeoff",
        },
        rationale: {
          en: "Explicit cumulative percentage for the concrete structure, consistent with the floor 3–4 columns being poured.",
          es: "Porcentaje acumulado explícito para la estructura de hormigón, coherente con el hormigonado de columnas de 3° y 4° piso.",
        },
        confidence: 0.94,
      },
    ],
    alerts: [],
    confidence: 0.94,
    rationale: {
      en: "Single budget item, explicit percentage, supporting photo. No conflicts with the certified baseline.",
      es: "Un solo rubro, porcentaje explícito y foto de respaldo. Sin conflicto con lo certificado.",
    },
    staticGuardrails: [],
    model: SEED_MODEL,
    transcriptionModel: SEED_TRANSCRIPTION_MODEL,
    mode: "seed",
    latencyMs: 3100,
    costUsd: 0.0042,
    warnings: [],
    status: "pending",
    decision: null,
  },
  {
    id: "SUB-0142",
    title: {
      en: "Masonry 2nd floor + hollow brick shortage",
      es: "Mampostería 2° piso y faltante de ladrillos",
    },
    submitter: {
      name: "Lucía Gómez",
      role: { en: "Masonry foreman", es: "Capataz de albañilería" },
    },
    createdAt: "2026-11-27T13:01:00-03:00",
    source: "audio",
    locale: "es",
    audio: {
      fileName: "mamposteria-2piso.m4a",
      durationSec: 27,
      url: null,
      urls: { es: "/audio/SUB-0142-es.mp3", en: "/audio/SUB-0142-en.mp3" },
      durationSecs: { es: 27, en: 23 },
    },
    photo: {
      fileName: "IMG_1842.JPG",
      meta: {
        en: "1.8 MB · 4032 × 3024 · Nov 27, 12:54",
        es: "1,8 MB · 4032 × 3024 · 27 nov, 12:54",
      },
      url: null,
    },
    transcript: {
      es: "Hola Juan, te cuento cómo venimos. En el segundo piso cerramos la mampostería de los departamentos del frente, calculo que la mampostería anda por el cuarenta y seis por ciento, más o menos. Los plomeros pasaron las bajadas cloacales hasta el tercero, pero eso fijate vos con ellos. El tema es que nos quedamos sin ladrillos huecos del dieciocho: faltan unos dos mil cuatrocientos y si no llegan el jueves se para el contrafrente.",
      en: "Hi Juan, here's where we are. On the second floor we closed up the masonry in the front units; I'd say masonry is at around forty-six percent, more or less. The plumbers ran the sewer stacks up to the third floor, but check that with them. The issue is we ran out of 18 cm hollow bricks: we're short about two thousand four hundred, and if they don't arrive by Thursday the rear facade stops.",
    },
    changes: [
      {
        id: "SUB-0142-c1",
        budgetItemId: "masonry",
        proposedPct: 46,
        reportedPct: 46,
        evidenceQuote: {
          es: "la mampostería anda por el cuarenta y seis por ciento, más o menos",
          en: "masonry is at around forty-six percent, more or less",
        },
        rationale: {
          en: "Approximate percentage (\"more or less\") stated for masonry after closing the front units on floor 2.",
          es: "Porcentaje aproximado (\"más o menos\") para mampostería tras cerrar los departamentos del frente del 2° piso.",
        },
        confidence: 0.81,
      },
      {
        id: "SUB-0142-c2",
        budgetItemId: "plumbing",
        proposedPct: 34,
        reportedPct: null,
        evidenceQuote: {
          es: "Los plomeros pasaron las bajadas cloacales hasta el tercero",
          en: "The plumbers ran the sewer stacks up to the third floor",
        },
        rationale: {
          en: "No explicit percentage. Estimated from sewer stacks reaching floor 3 of 8; the speaker defers to the plumbing crew.",
          es: "Sin porcentaje explícito. Estimado a partir de bajadas cloacales hasta el 3° de 8 pisos; quien habla deriva la confirmación a los plomeros.",
        },
        confidence: 0.58,
      },
    ],
    alerts: [
      {
        id: "SUB-0142-a1",
        type: "material_shortage",
        severity: "high",
        message: {
          en: "Short ~2,400 hollow bricks (18 cm) — rear facade stops Thursday if not delivered",
          es: "Faltan ~2.400 ladrillos huecos del 18 — se frena el contrafrente si no llegan el jueves",
        },
        budgetItemId: "masonry",
        evidenceQuote: {
          es: "nos quedamos sin ladrillos huecos del dieciocho: faltan unos dos mil cuatrocientos",
          en: "we ran out of 18 cm hollow bricks: we're short about two thousand four hundred",
        },
      },
    ],
    confidence: 0.72,
    rationale: {
      en: "Two budget items mixed in one note plus a material shortage. Masonry % is hedged; plumbing % is inferred.",
      es: "Dos rubros mezclados en un mismo audio y un faltante de material. El % de mampostería es aproximado y el de sanitarias es inferido.",
    },
    staticGuardrails: [],
    model: SEED_MODEL,
    transcriptionModel: SEED_TRANSCRIPTION_MODEL,
    mode: "seed",
    latencyMs: 4400,
    costUsd: 0.0061,
    warnings: [],
    status: "pending",
    decision: null,
  },
  {
    id: "SUB-0143",
    title: {
      en: "Electrical rework on floor 2",
      es: "Recableado eléctrico 2° piso",
    },
    submitter: {
      name: "Marcos Díaz",
      role: { en: "Electrical subcontractor", es: "Subcontratista eléctrico" },
    },
    createdAt: "2026-11-27T11:02:00-03:00",
    source: "audio",
    locale: "es",
    audio: {
      fileName: "electrica-recableado.m4a",
      durationSec: 18,
      url: null,
      urls: { es: "/audio/SUB-0143-es.mp3", en: "/audio/SUB-0143-en.mp3" },
      durationSecs: { es: 18, en: 17 },
    },
    photo: null,
    transcript: {
      es: "Juan, una mala. La inspección de la dirección de obra nos rechazó el cableado del segundo piso porque usamos sección menor en los circuitos de cocina. Hay que sacar todo y recablear. Así que la eléctrica, siendo honesto, estaría en un veinte por ciento, no en el veintiocho que certificamos. Calculo que en dos semanas lo recuperamos.",
      en: "Juan, bad news. The owner's inspector rejected the second-floor wiring because we used undersized cable on the kitchen circuits. We have to pull it all out and rewire. So electrical, honestly, would be at about twenty percent, not the twenty-eight we certified. I figure we'll recover it in two weeks.",
    },
    changes: [
      {
        id: "SUB-0143-c1",
        budgetItemId: "electrical",
        proposedPct: 20,
        reportedPct: 20,
        evidenceQuote: {
          es: "la eléctrica, siendo honesto, estaría en un veinte por ciento, no en el veintiocho que certificamos",
          en: "electrical, honestly, would be at about twenty percent, not the twenty-eight we certified",
        },
        rationale: {
          en: "Reported regression after the inspection rejected floor 2 wiring. Proposed value is below the 28% already certified.",
          es: "Retroceso informado tras el rechazo del cableado del 2° piso. El valor propuesto queda por debajo del 28% ya certificado.",
        },
        confidence: 0.66,
      },
    ],
    alerts: [
      {
        id: "SUB-0143-a1",
        type: "quality_issue",
        severity: "medium",
        message: {
          en: "Floor 2 wiring rejected by inspection — undersized kitchen circuits, full rewire needed",
          es: "Inspección rechazó el cableado del 2° piso — sección menor en circuitos de cocina, hay que recablear",
        },
        budgetItemId: "electrical",
        evidenceQuote: {
          es: "nos rechazó el cableado del segundo piso porque usamos sección menor en los circuitos de cocina",
          en: "rejected the second-floor wiring because we used undersized cable on the kitchen circuits",
        },
      },
    ],
    confidence: 0.64,
    rationale: {
      en: "Progress goes backwards against the certified baseline and the speaker hedges (\"honestly\", \"would be\"). Needs a human decision on deduction.",
      es: "El avance retrocede respecto de lo certificado y quien habla duda (\"siendo honesto\", \"estaría\"). Requiere decisión humana sobre el descuento.",
    },
    staticGuardrails: [],
    model: SEED_MODEL,
    transcriptionModel: SEED_TRANSCRIPTION_MODEL,
    mode: "seed",
    latencyMs: 2800,
    costUsd: 0.0037,
    warnings: [],
    status: "pending",
    decision: null,
  },
  {
    id: "SUB-0135",
    title: {
      en: "1st-floor masonry closed",
      es: "Cierre de mampostería 1° piso",
    },
    submitter: {
      name: "Lucía Gómez",
      role: { en: "Masonry foreman", es: "Capataz de albañilería" },
    },
    createdAt: "2026-11-20T15:40:00-03:00",
    source: "audio",
    locale: "es",
    audio: {
      fileName: "mamposteria-1piso.m4a",
      durationSec: 8,
      url: null,
      urls: { es: "/audio/SUB-0135-es.mp3", en: "/audio/SUB-0135-en.mp3" },
      durationSecs: { es: 8, en: 7 },
    },
    photo: null,
    transcript: {
      es: "Juan, cerramos toda la mampostería del primer piso y arrancamos con el segundo. Yo diría que la mampostería está en un cuarenta y dos por ciento.",
      en: "Juan, we closed all the masonry on the first floor and started on the second. I'd say masonry is at forty-two percent.",
    },
    changes: [
      {
        id: "SUB-0135-c1",
        budgetItemId: "masonry",
        proposedPct: 42,
        reportedPct: 42,
        evidenceQuote: {
          es: "la mampostería está en un cuarenta y dos por ciento",
          en: "masonry is at forty-two percent",
        },
        rationale: {
          en: "Explicit percentage for masonry after closing floor 1.",
          es: "Porcentaje explícito de mampostería tras cerrar el 1° piso.",
        },
        confidence: 0.83,
      },
    ],
    alerts: [],
    confidence: 0.83,
    rationale: {
      en: "Single budget item with an explicit percentage.",
      es: "Un solo rubro con porcentaje explícito.",
    },
    staticGuardrails: [],
    model: SEED_MODEL,
    transcriptionModel: SEED_TRANSCRIPTION_MODEL,
    mode: "seed",
    latencyMs: 2950,
    costUsd: 0.0039,
    warnings: [],
    status: "edited",
    decision: {
      kind: "edit",
      at: "2026-11-20T16:02:00-03:00",
      actor: DEMO_REVIEWER,
      note: {
        en: "Adjusted to 40% after the site walk",
        es: "Ajustado a 40% tras la recorrida de obra",
      },
      applied: [
        {
          changeId: "SUB-0135-c1",
          budgetItemId: "masonry",
          fromPct: 30,
          proposedPct: 42,
          finalPct: 40,
        },
      ],
    },
  },
  {
    id: "SUB-0131",
    title: { en: "3rd-floor slab poured", es: "Llenado losa 3° piso" },
    submitter: {
      name: "Carlos Pérez",
      role: { en: "Site engineer", es: "Ingeniero de obra" },
    },
    createdAt: "2026-11-12T09:58:00-03:00",
    source: "audio",
    locale: "es",
    audio: {
      fileName: "losa-3piso.m4a",
      durationSec: 10,
      url: null,
      urls: { es: "/audio/SUB-0131-es.mp3", en: "/audio/SUB-0131-en.mp3" },
      durationSecs: { es: 10, en: 8 },
    },
    photo: null,
    transcript: {
      es: "Juan, terminamos el llenado de la losa del tercer piso sin problemas, el camión llegó en horario. Con esto la estructura de hormigón queda al sesenta y cinco por ciento.",
      en: "Juan, we finished pouring the third-floor slab with no issues; the truck arrived on time. That puts the concrete structure at sixty-five percent.",
    },
    changes: [
      {
        id: "SUB-0131-c1",
        budgetItemId: "concrete",
        proposedPct: 65,
        reportedPct: 65,
        evidenceQuote: {
          es: "la estructura de hormigón queda al sesenta y cinco por ciento",
          en: "That puts the concrete structure at sixty-five percent",
        },
        rationale: {
          en: "Explicit percentage after the floor 3 slab pour.",
          es: "Porcentaje explícito tras el llenado de la losa del 3° piso.",
        },
        confidence: 0.95,
      },
    ],
    alerts: [],
    confidence: 0.95,
    rationale: {
      en: "Single budget item with an explicit percentage.",
      es: "Un solo rubro con porcentaje explícito.",
    },
    staticGuardrails: [],
    model: SEED_MODEL,
    transcriptionModel: SEED_TRANSCRIPTION_MODEL,
    mode: "seed",
    latencyMs: 3240,
    costUsd: 0.0041,
    warnings: [],
    status: "approved",
    decision: {
      kind: "approve",
      at: "2026-11-12T10:14:00-03:00",
      actor: DEMO_REVIEWER,
      note: null,
      applied: [
        {
          changeId: "SUB-0131-c1",
          budgetItemId: "concrete",
          fromPct: 60,
          proposedPct: 65,
          finalPct: 65,
        },
      ],
    },
  },
];

export const DEMO_ALERTS: ProjectAlert[] = [
  {
    id: "ALR-0021",
    type: "material_shortage",
    severity: "medium",
    message: {
      en: "Rebar Ø12 mm: 3.2 t delayed by the supplier until Dec 2",
      es: "Hierro Ø12: 3,2 t demoradas por el proveedor hasta el 2 dic",
    },
    budgetItemId: "concrete",
    reportedBy: "Carlos Pérez",
    createdAt: "2026-11-25T09:40:00-03:00",
    status: "open",
    resolvedAt: null,
    sourceSubmissionId: null,
  },
  {
    id: "ALR-0022",
    type: "material_shortage",
    severity: "medium",
    message: {
      en: "Low cement stock: 35 bags on site vs. ~60 bags/week consumption",
      es: "Acopio de cemento bajo: 35 bolsas en obra vs. consumo de ~60 por semana",
    },
    budgetItemId: "masonry",
    reportedBy: "Lucía Gómez",
    createdAt: "2026-11-26T17:15:00-03:00",
    status: "open",
    resolvedAt: null,
    sourceSubmissionId: null,
  },
  {
    id: "ALR-0019",
    type: "schedule_delay",
    severity: "low",
    message: {
      en: "Ready-mix truck arrived 3 h late for the floor 3 slab pour",
      es: "El mixer llegó 3 h tarde al llenado de la losa del 3° piso",
    },
    budgetItemId: "concrete",
    reportedBy: "Carlos Pérez",
    createdAt: "2026-11-11T08:30:00-03:00",
    status: "resolved",
    resolvedAt: "2026-11-12T10:20:00-03:00",
    sourceSubmissionId: null,
  },
];

export const DEMO_AUDIT_LOG: AuditEntry[] = [
  {
    id: "AUD-0204",
    at: "2026-11-20T16:02:00-03:00",
    actor: DEMO_REVIEWER,
    action: "edit",
    targetType: "submission",
    targetId: "SUB-0135",
    changes: [{ budgetItemId: "masonry", fromPct: 30, toPct: 40, proposedPct: 42 }],
    detail: {
      en: "Adjusted to 40% after the site walk",
      es: "Ajustado a 40% tras la recorrida de obra",
    },
    model: SEED_MODEL,
    latencyMs: 2950,
    costUsd: 0.0039,
  },
  {
    id: "AUD-0203",
    at: "2026-11-12T10:14:00-03:00",
    actor: DEMO_REVIEWER,
    action: "approve",
    targetType: "submission",
    targetId: "SUB-0131",
    changes: [{ budgetItemId: "concrete", fromPct: 60, toPct: 65, proposedPct: 65 }],
    detail: null,
    model: SEED_MODEL,
    latencyMs: 3240,
    costUsd: 0.0041,
  },
  {
    id: "AUD-0202",
    at: "2026-11-01T09:00:00-03:00",
    actor: "System",
    action: "certificate_drafted",
    targetType: "certificate",
    targetId: "CERT-04",
    changes: [],
    detail: {
      en: "Draft certificate N° 04 opened for Nov 1–27, 2026",
      es: "Se abrió el borrador del certificado N° 04 (1–27 nov 2026)",
    },
    model: null,
    latencyMs: null,
    costUsd: null,
  },
  {
    id: "AUD-0201",
    at: "2026-10-31T17:20:00-03:00",
    actor: "System",
    action: "certificate_issued",
    targetType: "certificate",
    targetId: "CERT-03",
    changes: [],
    detail: {
      en: "Certificate N° 03 issued · 36.0% accumulated · USD 662,400",
      es: "Certificado N° 03 emitido · 36,0% acumulado · USD 662.400",
    },
    model: null,
    latencyMs: null,
    costUsd: null,
  },
];

/** Canned transcripts used when an audio arrives and no transcription key is configured. */
export const SIMULATED_TRANSCRIPTS: Record<"en" | "es", string[]> = {
  es: [
    "Juan, terminamos de colocar el contrapiso en planta baja y primer piso. Las terminaciones estarían en un seis por ciento. Ojo que faltan veinte bolsas de cal para seguir con el revoque grueso.",
    "Te aviso que los electricistas pasaron los caños corrugados hasta el quinto. La parte eléctrica anda por el treinta y cuatro por ciento.",
    "Llenamos la losa del quinto piso a la mañana. La estructura de hormigón quedó al ochenta y dos por ciento.",
  ],
  en: [
    "Juan, we finished the floor screed on the ground and first floors. Finishes would be at six percent. Heads up, we're short 20 bags of lime for the base plaster.",
    "The electricians ran the conduit up to the fifth floor. Electrical is at thirty-four percent now.",
    "We poured the fifth-floor slab this morning. The concrete structure is at eighty-two percent.",
  ],
};
