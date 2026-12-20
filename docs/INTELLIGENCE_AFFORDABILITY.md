# AeroGuard — personalisation, affordability and affordable solutions

This document describes the additive intelligence features and their interfaces. The existing
planner, schemas and plan contract are unchanged. Existing routes keep their behaviour.

## 1. What was added

| Area | Module | Purpose |
|---|---|---|
| Chat context | `aeroguard/chat/context.py` | Assemble user, room, environment, plan, affordability and solution context with provenance. |
| Chat responses | `aeroguard/chat/responder.py` | Grounded deterministic answers, numeric-claim validation. |
| Chat pipeline | `aeroguard/chat/engine.py` | `ChatRequest` → context → optional provider → validated answer. |
| Optional provider | `aeroguard/chat/providers.py` | Bedrock Converse adapter, disabled by default; failure falls back to grounded answers. |
| Affordability | `aeroguard/affordability/` | Preferences, zero-spend mode and scenario comparison on the existing planner. |
| Solutions | `aeroguard/solutions/` | Schema, curated approved records, ranking, safety screening and controlled ingestion. |
| API routes | `aeroguard/api/intelligence.py` | Additive routes, wired through the existing `lambda_handler`. |

Existing files changed:
- `aeroguard/api/handler.py` — delegates unknown routes to the intelligence dispatcher; existing routes unchanged.
- `aeroguard/api/serialisation.py` — added `normalise_path` for full routes; `normalise_route` unchanged.
- `aeroguard/schemas/forecast.py` — accepts an already-validated forecast round-trip where `timestamps` equals the series derived from `start`/`interval_minutes`. Conflicting input is still rejected.
- `mobile/model.ts`, `mobile/state.tsx`, `mobile/AskAero.tsx`, `mobile/aeroAssistant.ts`, `mobile/app/[page].tsx`, `mobile/dev_api.py` — additive UI, preferences, routes and chat branch.
- `mobile/affordable.tsx` — new screen.

Deliberately untouched: physics models, optimisation, planner, confidence scoring, baselines,
validation, schemas for Room/Plan, CDK stack and DynamoDB tables.

## 2. Chat pipeline

```
POST /chat body
  → ChatRequest validation (stateless; only caller-supplied data)
  → build_chat_context(...)
      room / forecast / plan / preferences / approved solutions
      provenance: user_provided, model_estimates, derived, missing, stale
  → grounded answer (default)
  or optional provider answer
  → numeric claim validation against context
  → rename or reject ungrounded answer
```

No provider is configured by default and no Bedrock client is created unless
`AEROGUARD_BEDROCK_MODEL_ID` is set. The repository infrastructure explicitly denies Bedrock and
has no model-access setup, so the working assistant in this repository is the grounded responder.
The adapter exists for the infrastructure owner; it needs IAM permission and a deployed route
before it can run.

Provider safeguards:
- The system prompt forbids invented numbers, measurements, prices and medical claims.
- Every numeric token in a provider answer must appear in the validated context. Dates and clock
  times are ignored. An ungrounded answer is replaced by the grounded answer, with a
  `fallback_reason`.
- Provider errors (`ProviderUnavailable`) produce the grounded answer, never a fake live reply.
- No system prompt or credentials are returned to the client.

Context rules:
- Missing room, forecast, plan or preferences are listed in `provenance.missing`; they are not inferred.
- A forecast older than 90 minutes, or a reference time outside the forecast window, is marked stale,
  and answers begin with a provisional warning.
- Plan metrics come from the shared-contract plan. The assistant does not calculate predictions.
- Cross-user isolation is structural: the engine keeps no user session and uses only the request's
  room/plan. The mobile app sends the signed-in profile's data.

### Chat example

```json
POST /chat
{
  "message": "Can I improve my air without buying anything?",
  "room": { "...": "Room contract" },
  "forecast": { "...": "Forecast" },
  "plan": { "...": "Plan contract" },
  "preferences": {
    "planning_mode": "no_purchase",
    "budget": 0,
    "willing_to_purchase": false,
    "owns_purifier": true,
    "has_table_fan": true
  },
  "reference_time": "2026-01-15T00:00:00Z"
}
```

Response fields: `answer`, `topic`, `source` (`deterministic_contextual` or `llm_provider`),
`provider`, `fallback_reason`, `references` (source links), `disclaimer`, `suggested_questions`,
`context_summary`, `context`, `meta.duration_ms`.

## 3. Affordability planning

`AffordabilityPreferences` fields (all optional, skipped stays `null`):

- `planning_mode`: `current_equipment` | `no_purchase` | `affordable_alternatives`
- `owns_purifier`, `has_table_fan`, `has_exhaust_fan`, `willing_to_purchase`: `bool | null`
- `budget`: `float | null` (≥ 0), `currency` (ISO 4217), `prefer_no_cost`

`zero_spend` is true when the user prefers no cost, sets a zero budget, declines purchases or
selects `no_purchase`. The derived mode never assumes a purchase is possible.

`compare_scenarios(room, forecast, preferences, settings=...)` returns:

| Key | Rule |
|---|---|
| `current` | Room exactly as configured. |
| `no_purchase` | `room.purifier = None`; no purifier is simulated, budget is zero. |
| `affordable_intervention` | Only simulated when an approved solution has a **verified CADR**. Seed records do not publish one, so this is `not_quantified` and lists approved options. |
| `conventional_purifier` | Evaluated only when the room already has a purifier CADR; otherwise `not_available` with a reason. |

Each scenario reports status (`evaluated`, `not_available`, `not_quantified`, `infeasible`), plan
metrics, actions, additional equipment cost (separate from operating cost), cost basis, evidence,
notes and delta versus current. The existing comfort floor, forecast, initial conditions and seeds
apply to every evaluated plan. A purifier never affects CO2; the scenario test checks that CO2 hours
are equal with and without a purifier.

### `POST /simulate/affordability`

Body: `room`, `forecast`, optional `preferences`, `reference_time`, `recommendation`,
`mc_samples` (0–200, default 0), `seed`, `timestep_minutes` (5 or 15), `include_solutions`.
Default comparison uses a reduced 60-minute window-start grid and deterministic mode for
responsiveness; this is reported in `uncertainty.mc_samples` and the note.

## 4. Affordable solutions library

`AirQualitySolution` follows the requested schema with these important additions:
- `cost_basis`: `retail`, `manufacturing_reported`, `free_to_user`, `estimated`, `unknown`.
- `cost_note`: explains what the amount means. A manufacturing cost is never presented as a retail price.
- `cadr_status` and `cadr_m3h`: a CADR value is only allowed when `cadr_status = "verified"`.
- `required_equipment_tags`: compatibility keys (`fan`, `box_fan`, `exhaust_fan`, `window`, `purifier`).
- `review_status`: `pending` by default for new records; only `approved` records are served.

Curated approved records (5):
1. **Project Vayu fan-mounted filter** — India, project-reported. INR 140 is the reported
   manufacturing cost, free to schools, not a verified retail price. No published CADR.
2. **Corsi-Rosenthal box** — research-supported (UC Davis/NIOSH/CDC), no stored price, no single
   verified CADR for simulation; assembly and safety caveats.
3. **Timed window cross-ventilation** — free, uses an existing window, research/government guidance.
4. **Existing exhaust fan** — free if installed, source control for cooking/moisture.
5. **Combustion source reduction** — free behaviour change, EPA source list.

Ranking (`rank_solutions`) filters approved, safe records by search, category, pollutant, budget,
zero-spend rule and equipment compatibility, then scores evidence (30%), affordability (30%),
ease (15%), pollutant fit (15%) and room fit (10%). Each result carries reasons and warnings; cost
alone is not the ranking. If nothing fits, the result is empty with an explicit note.

Ingestion (`ingest_solutions`) validates the schema, forces `pending`, detects duplicates (id, name,
source URL), screens an approved-source domain allowlist and rejects unsafe patterns (ozone
generators, ionizers, UV-C in occupied spaces, unsafe electrical changes, harmful chemical
treatment). `approve_solution` requires a reviewer and blocks unsafe records. There is no automatic
web crawling or publishing.

## 5. API summary

| Route | Method | Notes |
|---|---|---|
| `/chat` | POST | Grounded chat response with context. |
| `/chat/context` | POST | Context only, for UI labels and debugging. |
| `/solutions` | GET | Browse approved records. Filters: `q`, `category`, `budget`, `currency`, `zero_spend`, `equipment`. |
| `/solutions/recommended` | GET | Ranked approved records with reasons. Same filters plus `room_type`, `pollutant`, `limit`. |
| `/solutions/{id}` | GET | Approved record; unavailable/pending returns 404. |
| `/preferences` | GET/PUT | Validate preferences and echo them. Stateless: the app stores them. |
| `/simulate/affordability` | POST | Scenario comparison. |

Errors use the existing structured body. Existing status codes are preserved: 422 validation,
400 bad JSON, 404 unknown, 405 method, 500 internal.

The local bridge `mobile/dev_api.py` forwards the new POST routes and GET `/solutions*` and
`/preferences`, so the Expo app works locally. The deployed API Gateway/CDK currently has only the
original routes; Member 3 must add Lambda functions and routes for these paths before production.
No database table was added: preferences are stored on the device, and the curated library ships as
versioned code.

## 6. Mobile integration

- **Affordable solutions** screen: reachable from My Space and from the Plan screen. It contains the
  three affordability questions (Yes/No/Skip), budget, existing-equipment mode, solution search,
  expandable details, evidence labels, cost basis, limitations, safety notes and source links.
- Preferences persist in the existing local profile (`aero.plan` storage is unchanged); old saved
  profiles migrate with defaults and unanswered questions remain `null`.
- The existing chat is extended, not replaced: it now receives affordability preferences, simulates
  the same actions without a purifier, and cites one approved low-cost option with its evidence
  level and cost basis. It still says a filter does not remove CO2.
- Loading, empty and error states are shown; no fabricated sample results are shown as user results.

## 7. Tests and known limitations

New Python tests: `tests/test_solutions.py`, `tests/test_affordability.py`, `tests/test_chat.py`,
`tests/test_intelligence_api.py` (50 tests). They cover approval gating, duplicates, unknown prices,
verified-CADR rules, safety rejection, ranking filters, no-purchase planning, comfort feasibility,
CO2/PM separation, context provenance, cross-user isolation, stale disclosure, provider failure and
numeric rejection.

Known limitations and items needing team approval:
- No live LLM is configured. Bedrock is explicitly denied by the current infrastructure; enabling the
  adapter needs an IAM/CDK change and model access.
- Production API Gateway routes for the new endpoints are not in CDK yet (local bridge only).
- Geographic availability is not scored beyond the record's `country`; no exchange-rate conversion.
- No automated web discovery/crawling. New records are added through controlled ingestion and review.
- Seed solution performance and prices are project-reported or missing, never simulated without a
  verified CADR.
- The mobile app authentication is still the existing local demo profile; server-side ownership
  enforcement remains the existing AWS work, not part of this feature.
- The default affordability comparison is deterministic. Pass `mc_samples > 0` for uncertainty bands.
