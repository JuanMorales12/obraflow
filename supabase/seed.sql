-- =============================================================================
-- ObraFlow demo seed — mirrors src/lib/demo-data.ts
-- Project "Edificio Mitre 1420 — Avellaneda", USD 1,840,000 contract,
-- 6 budget items, certificate N° 03 issued (36.0%), N° 04 in draft,
-- 2 reviewed + 3 pending field notes, open alerts and initial audit entries.
-- Idempotent: safe to run more than once.
-- =============================================================================

-- Organization (public demo org: readable by anon through RLS) -----------------
insert into public.organizations (id, name, slug, is_public_demo)
values ('00000000-0000-4000-8000-000000000001', 'Constructora Sur Andino S.A.', 'sur-andino-demo', true)
on conflict (id) do nothing;

-- Project -------------------------------------------------------------------
insert into public.projects (id, organization_id, name, location, contract_value_usd, currency, contractor, client, status)
values (
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000001',
  'Edificio Mitre 1420 — Avellaneda',
  'Av. Mitre 1420, Avellaneda, Buenos Aires',
  1840000,
  'USD',
  'Constructora Sur Andino S.A.',
  'Inversiones Mitre 1420 S.R.L.',
  'active'
)
on conflict (id) do nothing;

-- Budget items (rubros) — certified_pct = through N° 03, current_pct = approved to date
insert into public.budget_items
  (id, organization_id, project_id, ref, code, name, name_en, budget_usd, unit, contract_qty, planned_pct, certified_pct, current_pct, sort_order)
values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'excavation', '01', 'Excavación y fundaciones', 'Excavation & foundations', 147200, 'm³', 2450, 100, 100, 100, 1),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'concrete', '02', 'Estructura de hormigón', 'Concrete structure', 515200, 'm³', 1180, 70, 60, 65, 2),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'masonry', '03', 'Mampostería', 'Masonry', 331200, 'm²', 6900, 45, 30, 40, 3),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'plumbing', '04', 'Instalaciones sanitarias', 'Plumbing', 184000, 'gl', 1, 32, 30, 30, 4),
  ('00000000-0000-4000-8000-000000000205', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'electrical', '05', 'Instalaciones eléctricas', 'Electrical', 184000, 'gl', 1, 30, 28, 28, 5),
  ('00000000-0000-4000-8000-000000000206', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'finishes', '06', 'Terminaciones', 'Finishes', 478400, 'm²', 9800, 4, 0, 0, 6)
on conflict (id) do nothing;

-- Field submissions ----------------------------------------------------------
insert into public.submissions
  (id, organization_id, project_id, ref, status, locale, title, transcript, audio_path, photo_path, confidence,
   model, transcription_model, mode, latency_ms, cost_usd, submitter_name, extraction, decided_at, decided_by, decision_note, created_at)
values
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'SUB-0131', 'approved', 'es', 'Llenado losa 3° piso',
   'Juan, terminamos el llenado de la losa del tercer piso sin problemas, el camión llegó en horario. Con esto la estructura de hormigón queda al sesenta y cinco por ciento.',
   null, null, 0.95, 'Groq Whisper v3 Turbo + DeepSeek V4.1 Flash', 'groq/whisper-large-v3-turbo', 'live', 3240, 0.0041, 'Carlos Pérez',
   '{"rationale": "Un solo rubro con porcentaje explícito.", "alerts": [], "guardrails": []}'::jsonb,
   '2026-11-12T10:14:00-03:00', 'Juan Morales', null, '2026-11-12T09:58:00-03:00'),
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'SUB-0135', 'edited', 'es', 'Cierre de mampostería 1° piso',
   'Juan, cerramos toda la mampostería del primer piso y arrancamos con el segundo. Yo diría que la mampostería está en un cuarenta y dos por ciento.',
   null, null, 0.83, 'Groq Whisper v3 Turbo + DeepSeek V4.1 Flash', 'groq/whisper-large-v3-turbo', 'live', 2950, 0.0039, 'Lucía Gómez',
   '{"rationale": "Un solo rubro con porcentaje explícito.", "alerts": [], "guardrails": []}'::jsonb,
   '2026-11-20T16:02:00-03:00', 'Juan Morales', 'Ajustado a 40% tras la recorrida de obra', '2026-11-20T15:40:00-03:00'),
  ('00000000-0000-4000-8000-000000000303', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'SUB-0141', 'pending', 'es', 'Hormigonado de columnas 3° y 4° piso',
   'Juan, te paso el parte de hoy. Terminamos de hormigonar las columnas del tercer y cuarto piso, mañana a primera hora desencoframos. Con eso la estructura de hormigón queda al setenta y ocho por ciento según el cómputo. El viernes arrancamos con el encofrado de la losa del quinto. Te mando foto de las columnas del cuarto.',
   null, null, 0.94, 'Groq Whisper v3 Turbo + DeepSeek V4.1 Flash', 'groq/whisper-large-v3-turbo', 'live', 3100, 0.0042, 'Carlos Pérez',
   '{"rationale": "Un solo rubro, porcentaje explícito y foto de respaldo. Sin conflicto con lo certificado.", "alerts": [], "guardrails": []}'::jsonb,
   null, null, null, '2026-11-27T13:52:00-03:00'),
  ('00000000-0000-4000-8000-000000000304', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'SUB-0142', 'pending', 'es', 'Mampostería 2° piso y faltante de ladrillos',
   'Hola Juan, te cuento cómo venimos. En el segundo piso cerramos la mampostería de los departamentos del frente, calculo que la mampostería anda por el cuarenta y seis por ciento, más o menos. Los plomeros pasaron las bajadas cloacales hasta el tercero, pero eso fijate vos con ellos. El tema es que nos quedamos sin ladrillos huecos del dieciocho: faltan unos dos mil cuatrocientos y si no llegan el jueves se para el contrafrente.',
   null, null, 0.72, 'Groq Whisper v3 Turbo + DeepSeek V4.1 Flash', 'groq/whisper-large-v3-turbo', 'live', 4400, 0.0061, 'Lucía Gómez',
   '{"rationale": "Dos rubros mezclados en un mismo audio y un faltante de material.",
     "alerts": [{"type": "material_shortage", "severity": "high", "budgetItemId": "masonry",
                 "message": "Faltan ~2.400 ladrillos huecos del 18 — se frena el contrafrente si no llegan el jueves"}],
     "guardrails": [{"code": "low_confidence", "severity": "review"}, {"code": "no_explicit_percentage", "severity": "review", "budgetItemId": "plumbing"}]}'::jsonb,
   null, null, null, '2026-11-27T13:01:00-03:00'),
  ('00000000-0000-4000-8000-000000000305', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   'SUB-0143', 'pending', 'es', 'Recableado eléctrico 2° piso',
   'Juan, una mala. La inspección de la dirección de obra nos rechazó el cableado del segundo piso porque usamos sección menor en los circuitos de cocina. Hay que sacar todo y recablear. Así que la eléctrica, siendo honesto, estaría en un veinte por ciento, no en el veintiocho que certificamos. Calculo que en dos semanas lo recuperamos.',
   null, null, 0.64, 'Groq Whisper v3 Turbo + DeepSeek V4.1 Flash', 'groq/whisper-large-v3-turbo', 'live', 2800, 0.0037, 'Marcos Díaz',
   '{"rationale": "El avance retrocede respecto de lo certificado. Requiere decisión humana sobre el descuento.",
     "alerts": [{"type": "quality_issue", "severity": "medium", "budgetItemId": "electrical",
                 "message": "Inspección rechazó el cableado del 2° piso — sección menor en circuitos de cocina, hay que recablear"}],
     "guardrails": [{"code": "low_confidence", "severity": "review"}, {"code": "negative_delta", "severity": "review", "budgetItemId": "electrical"}]}'::jsonb,
   null, null, null, '2026-11-27T11:02:00-03:00')
on conflict (id) do nothing;

-- Proposed changes -------------------------------------------------------------
insert into public.proposed_changes
  (id, organization_id, submission_id, budget_item_id, previous_pct, proposed_pct, reported_pct, final_pct, evidence_quote, rationale, confidence)
values
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000301',
   '00000000-0000-4000-8000-000000000202', 60, 65, 65, 65,
   'la estructura de hormigón queda al sesenta y cinco por ciento', 'Porcentaje explícito tras el llenado de la losa del 3° piso.', 0.95),
  ('00000000-0000-4000-8000-000000000402', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000302',
   '00000000-0000-4000-8000-000000000203', 30, 42, 42, 40,
   'la mampostería está en un cuarenta y dos por ciento', 'Porcentaje explícito de mampostería tras cerrar el 1° piso.', 0.83),
  ('00000000-0000-4000-8000-000000000403', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000303',
   '00000000-0000-4000-8000-000000000202', 65, 78, 78, null,
   'la estructura de hormigón queda al setenta y ocho por ciento según el cómputo',
   'Porcentaje acumulado explícito, coherente con el hormigonado de columnas de 3° y 4° piso.', 0.94),
  ('00000000-0000-4000-8000-000000000404', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000304',
   '00000000-0000-4000-8000-000000000203', 40, 46, 46, null,
   'la mampostería anda por el cuarenta y seis por ciento, más o menos',
   'Porcentaje aproximado ("más o menos") tras cerrar los departamentos del frente del 2° piso.', 0.81),
  ('00000000-0000-4000-8000-000000000405', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000304',
   '00000000-0000-4000-8000-000000000204', 30, 34, null, null,
   'Los plomeros pasaron las bajadas cloacales hasta el tercero',
   'Sin porcentaje explícito. Estimado a partir de bajadas cloacales hasta el 3° de 8 pisos.', 0.58),
  ('00000000-0000-4000-8000-000000000406', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000305',
   '00000000-0000-4000-8000-000000000205', 28, 20, 20, null,
   'la eléctrica, siendo honesto, estaría en un veinte por ciento, no en el veintiocho que certificamos',
   'Retroceso informado tras el rechazo del cableado del 2° piso; queda por debajo del 28% certificado.', 0.66)
on conflict (id) do nothing;

-- Alerts -------------------------------------------------------------------------
insert into public.alerts
  (id, organization_id, project_id, submission_id, budget_item_id, ref, type, message, severity, status, reported_by, created_at, resolved_at, resolved_by)
values
  ('00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   null, '00000000-0000-4000-8000-000000000202', 'ALR-0021', 'material_shortage',
   'Hierro Ø12: 3,2 t demoradas por el proveedor hasta el 2 dic', 'medium', 'open', 'Carlos Pérez',
   '2026-11-25T09:40:00-03:00', null, null),
  ('00000000-0000-4000-8000-000000000502', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   null, '00000000-0000-4000-8000-000000000203', 'ALR-0022', 'material_shortage',
   'Acopio de cemento bajo: 35 bolsas en obra vs. consumo de ~60 por semana', 'medium', 'open', 'Lucía Gómez',
   '2026-11-26T17:15:00-03:00', null, null),
  ('00000000-0000-4000-8000-000000000503', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   null, '00000000-0000-4000-8000-000000000202', 'ALR-0019', 'schedule_delay',
   'El mixer llegó 3 h tarde al llenado de la losa del 3° piso', 'low', 'resolved', 'Carlos Pérez',
   '2026-11-11T08:30:00-03:00', '2026-11-12T10:20:00-03:00', 'Juan Morales')
on conflict (id) do nothing;

-- Certificates -------------------------------------------------------------------
insert into public.certificates
  (id, organization_id, project_id, number, period_start, period_end, issued_at, status, payload, audit_hash)
values
  ('00000000-0000-4000-8000-000000000601', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   '03', '2026-10-01', '2026-10-31', '2026-10-31T17:20:00-03:00', 'issued',
   '{"accumulatedPct": 36.0, "accumulatedUsd": 662400,
     "lines": [{"ref": "excavation", "pct": 100}, {"ref": "concrete", "pct": 60}, {"ref": "masonry", "pct": 30},
               {"ref": "plumbing", "pct": 30}, {"ref": "electrical", "pct": 28}, {"ref": "finishes", "pct": 0}]}'::jsonb,
   null),
  ('00000000-0000-4000-8000-000000000602', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000101',
   '04', '2026-11-01', '2026-11-27', null, 'draft',
   '{"supportingSubmissions": ["SUB-0131", "SUB-0135"], "retainageRate": 0.05}'::jsonb,
   null)
on conflict (id) do nothing;

-- Initial audit entries (append-only; guarded so re-running the seed doesn't duplicate)
insert into public.audit_logs
  (organization_id, project_id, actor, action, target_type, target_id, before, after, model, latency_ms, cost_usd, created_at)
select v.organization_id, v.project_id, v.actor, v.action, v.target_type, v.target_id, v.before, v.after, v.model, v.latency_ms, v.cost_usd, v.created_at
from (
  values
    ('00000000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000101'::uuid, 'System', 'certificate_issued',
     'certificate', 'CERT-03', null::jsonb, '{"accumulatedPct": 36.0, "accumulatedUsd": 662400}'::jsonb,
     null::text, null::integer, null::numeric, '2026-10-31T17:20:00-03:00'::timestamptz),
    ('00000000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000101'::uuid, 'System', 'certificate_drafted',
     'certificate', 'CERT-04', null::jsonb, '{"period": ["2026-11-01", "2026-11-27"]}'::jsonb,
     null::text, null::integer, null::numeric, '2026-11-01T09:00:00-03:00'::timestamptz),
    ('00000000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000101'::uuid, 'Juan Morales', 'approve',
     'submission', 'SUB-0131', '{"changes": [{"budgetItemId": "concrete", "pct": 60}]}'::jsonb,
     '{"status": "approved", "changes": [{"budgetItemId": "concrete", "proposedPct": 65, "pct": 65}]}'::jsonb,
     'Groq Whisper v3 Turbo + DeepSeek V4.1 Flash', 3240, 0.0041, '2026-11-12T10:14:00-03:00'::timestamptz),
    ('00000000-0000-4000-8000-000000000001'::uuid, '00000000-0000-4000-8000-000000000101'::uuid, 'Juan Morales', 'edit',
     'submission', 'SUB-0135', '{"changes": [{"budgetItemId": "masonry", "pct": 30}]}'::jsonb,
     '{"status": "edited", "note": "Ajustado a 40% tras la recorrida de obra", "changes": [{"budgetItemId": "masonry", "proposedPct": 42, "pct": 40}]}'::jsonb,
     'Groq Whisper v3 Turbo + DeepSeek V4.1 Flash', 2950, 0.0039, '2026-11-20T16:02:00-03:00'::timestamptz)
) as v (organization_id, project_id, actor, action, target_type, target_id, before, after, model, latency_ms, cost_usd, created_at)
where not exists (
  select 1 from public.audit_logs a
  where a.organization_id = v.organization_id and a.target_id = v.target_id and a.action = v.action
);
