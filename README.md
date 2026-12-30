# FORGE

**From imagination to engineering.**

FORGE is an engineering-first project platform that helps students turn rough ideas into
achievable, buildable engineering projects. AI interprets the idea, defines the engineering
problem, and proposes an architecture and preliminary components. A separate deterministic
engineering engine calculates costs, compares constraints, and reports feasibility. AI never
does the budget, resource, skill, or time arithmetic.

Phase 1 built the foundation: idea → AI interpretation → review → AI blueprint → deterministic
feasibility report → project workspace → contextual assistant.

Phase 2 adds **Idea Studio & Engineering Intelligence**: targeted clarifying questions,
engineering problem definition with labeled requirement sources, multi-discipline analysis,
technical challenges, a subsystem architecture with dependency explanations and an interactive
system map, a richer preliminary component list, an upgraded deterministic feasibility engine
(budget detail, tools/materials/software, skills and learning path, time phases), adaptive
project alternatives that can be selected and restored, a tabbed project workspace, and an
assistant grounded in all of the project's structured data.

Phase 3 adds **Component Intelligence & Compatibility Engine**: a structured component
catalog with sources and verification status, a deterministic compatibility engine with
explicit rules, the Component Explorer and detail pages, side-by-side comparison, project
compatibility workspace with supported alternatives, relationship visualization, and
conservative assistant context. Application code validates every compatibility decision;
AI may explain and suggest, but it never overrides deterministic results.

Phase 4 adds **Adaptive Engineering Blueprints & Build Planning**: deterministic build plans
from a project's actual architecture, components, compatibility, resources, and constraints;
a dependency-aware task graph with explicit student confirmation; project-specific learning
pathways; a responsive build timeline and focused task workspace; approval-gated adaptive
changes with change-impact reports, version history, and completed-work integrity; and
project-aware troubleshooting with optional AI hypotheses that are never treated as confirmed.

Phase 5 adds the **Interactive Engineering Simulation Lab**: deterministic, documented models for DC
motor behavior, series/parallel DC circuits, rover differential drive with sensors and obstacle
avoidance, battery consumption integrated into feasibility, and projectile motion; project-aware
parameter loading with explicit value sources; validated inputs with no silent clamping;
interactive charts, diagrams, and playback; saved experiments with hypotheses, reloadable
preserved evidence, and guarded comparisons; an AI interpretation layer that explains only the
actual calculated results; and approval-gated, blueprint-updating design change proposals with
change-impact reports and preserved experiment evidence.

Phase 6 adds the **Build Workspace, Physical Construction Guidance & Experiment Tracking**:
project-specific construction stages derived from the actual blueprint with dependency-aware tasks
and preserved task history; an engineering build log with optional validated image attachments;
component, material, and tool inventory with catalog-based substitution proposals; unit-aware
measurement recording with trends; physical test records with repeatable iterations; deterministic
simulation-vs-reality comparisons with preserved configurations and comparability checks;
contextual AI troubleshooting and discrepancy explanations that never replace deterministic
results; approval-gated design-improvement proposals that reuse Adaptive Engineering; an
organized project report that separates predictions, measurements, verified results, estimates,
and unresolved issues; and a printable report view (Print / Save as PDF).

Phase 13 adds **accounts and cloud persistence**: an explicit Guest mode that keeps using the
existing browser `localStorage` repository, plus optional Registered accounts using Supabase Auth
(email and password) and Supabase PostgreSQL for registered projects. The existing
`ProjectRepository` interface is preserved with a Supabase-backed adapter behind server-validated
API routes. Registered users get persistent cookie sessions, password reset, optional email
verification, row-level security, and an optional verified import of guest projects. Guest mode
stays available when Supabase is not configured or unreachable.

Phase 14 adds a **public DEMO account** for hackathon judges and live demonstrations. The
credentials **DEMO / DEMO** open a prepared rover project with a roadmap, build tasks,
measurements, tests, and progress. Demo projects live in an isolated browser workspace, never
call Supabase or read registered users' data, and can be reset or exited from a persistent DEMO
bar. DEMO / DEMO is public and must never protect private data.

Supported disciplines (extensible): Robotics & Electronics, Aerospace, Mechanical, Environmental.

## Stack

- Next.js 16 (App Router, Cache Components) and React 19
- TypeScript (strict) and Tailwind CSS 4
- Lucide icons and Recharts (feasibility charts)
- Google Gen AI SDK (`@google/genai`, server-only) for Gemini
- Zod for runtime validation of input and AI output
- Vitest and React Testing Library
- Persistence: Supabase Auth + PostgreSQL for registered accounts (via `@supabase/ssr` and `@supabase/supabase-js`), and browser `localStorage` for Guest mode. The component catalog is static local data.

## Run locally

Requirements: Node.js 20+ (tested on Node 24) and npm.

```bash
npm install
cp .env.example .env.local
# Edit .env.local and set GEMINI_API_KEY=<your key>
# Optional: also set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY for accounts
npm run dev
```

Open http://localhost:3000. Then choose **Start a new project**, **Continue as guest**, or sign in
from the **Account** entry point. Guests keep projects in this browser only.

If `GEMINI_API_KEY` is missing, the app still runs and shows a clear error when an AI action is
started. Nothing crashes. If Supabase variables are missing or the account service is unreachable,
Guest mode still works and shows why account actions are unavailable.

## Environment variables

| Variable                        | Required | Description |
| ------------------------------- | -------- | ----------- |
| `GEMINI_API_KEY`                | Yes      | Server-side Gemini API key. Never use `NEXT_PUBLIC_` with it. |
| `GEMINI_MODEL`                  | No       | Gemini model ID. Defaults to `gemini-3.5-flash-lite` (verified live). An explicit value is never silently replaced. |
| `NEXT_PUBLIC_SUPABASE_URL`      | No       | Supabase project URL for accounts and cloud projects. Leave empty for guest-only mode. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No       | Supabase anon (publishable) key. Public by design; RLS protects rows. Never use a service-role key here. |

`.env.local` is ignored by git. Only the server-side AI modules read the Gemini key; it is never
sent to the browser or written to logs. FORGE does not use or require a Supabase service-role key.

### AI health check

`GET /api/ai/health` reports whether Gemini configuration is present, without ever returning the
key. It reads the environment at request time and is never cached.

- Configured: `200` with `{ "status": "ok", "provider": "google-gemini", "configured": true, "model": "<model>" }`
- Missing or invalid config: `503` with `"configured": false`, `"model": null`, and a short message

Use it after deployment to confirm `GEMINI_API_KEY` reached the server and to see which model is
selected. It does not call Gemini.

### Deploying on Vercel

1. Add `GEMINI_API_KEY` (required) and `GEMINI_MODEL` (optional) in Vercel: Project Settings ->
   Environment Variables, for Production and Preview. Do not add `.env.local` to git.
2. Redeploy so the new variables are available to the serverless functions.
3. Open `/api/ai/health` on the deployment. `configured` must be `true`.
4. Run one AI action (for example, interpret a test idea). If it fails with `AI_UNAVAILABLE` or
   `AI_TIMEOUT`, the selected model may be under heavy demand; set `GEMINI_MODEL` to
   `gemini-3.5-flash-lite` (or remove it) and redeploy.
5. AI requests run only in Node.js route handlers with `maxDuration = 60` (health: `10`). The AI
   client uses a single 50-second budget per operation, including assistant tool rounds, so it can
   return a clear `AI_TIMEOUT` JSON error before the platform limit.

Troubleshooting: `AI_NOT_CONFIGURED` means the key is missing or `GEMINI_MODEL` is not a valid
model ID. `AI_AUTH_FAILED` means the key was rejected. `AI_RATE_LIMITED`, `AI_UNAVAILABLE`, and
`AI_TIMEOUT` are retryable provider conditions. `AI_INVALID_RESPONSE` means the model returned
JSON that failed validation. No error message includes the key.

## Phase 2: how the workflow works

1. **Idea Studio** (`/projects/new`) is a five-step guided flow: Idea → Constraints → Equipment
   → Clarify → Review. The project name is optional; FORGE suggests one if it is blank. Students
   can add tools, materials, software, and existing skills, or leave optional fields blank.
2. **Clarify** calls `POST /api/ai/clarify-idea`. FORGE asks at most four targeted questions and
   avoids asking for information already provided. Required questions must be answered (typing
   "Not sure yet" is valid); optional questions can be skipped. If the check fails, the student
   can retry or continue without clarifications.
3. **Interpret** calls `POST /api/ai/interpret-idea` with the student's answers. The student
   reviews the objective and title.
4. **Analyze** calls `POST /api/ai/analyze-idea` to produce the engineering problem definition,
   requirement sources (`student`, `assumption`, `needs-clarification`), multi-discipline roles,
   and technical challenges.
5. **Blueprint** calls `POST /api/ai/generate-blueprint` with the interpretation, analysis, and
   clarifications. The server normalizes IDs, resolves references, breaks dependency cycles,
   validates integrity, and rejects broken output.
6. The browser computes feasibility deterministically with the shared engine before saving. The
   workspace opens on the Overview tab with twelve tabs: Overview, Build Plan, Learning,
   Engineering Requirements, System Architecture, Subsystems, Components, Compatibility,
   Feasibility, Alternatives, Troubleshooting, Development Roadmap.
7. **Alternatives** calls `POST /api/ai/generate-alternatives`. Each alternative returns a
   complete normalized blueprint plus its own deterministic feasibility, computed server-side
   against the same constraints. Selecting an alternative updates the workspace design, keeps
   the original idea, objective, interpretation, and first blueprint, records the reason, and
   recalculates feasibility. The original design can be restored at any time.
8. The assistant receives the idea, constraints, analysis, subsystems, dependency explanations,
   components, selected alternative, learning path, and feasibility findings. It calls the
   deterministic `run_feasibility_check` tool for budget/tool/time what-if questions.

Deterministic endpoint: `POST /api/engineering/feasibility` evaluates a validated
`FeasibilityInput` with the same pure engine and never calls AI (used for verification and
integration; the UI also calls the engine directly).

Feasibility overall labels are: **Feasible**, **Feasible with modifications**, **Significant
constraints**, **Insufficient information**. Skills and software are checked deterministically;
beginners get a learning sequence instead of a refusal. Known costs are never invented, and
unpriced components are excluded from totals and reported separately.

Phase 2 scope limits: the component list was AI-generated and compatibility checks were not yet
implemented. Phase 3 adds a local typed component catalog and deterministic compatibility
engine. Still excluded: full component marketplace, live pricing or inventory, supplier
purchasing, physics simulation, 3D modeling, full build-progress tracking, and a
testing/optimization lab.

## Phase 3: Component Intelligence & Compatibility Engine

### Component catalog

A local, typed catalog lives in `lib/catalog/records/*` and is combined in
`lib/catalog/data.ts`. Records carry explicit units, verification statuses (`Verified`,
`Partially verified`, `Estimated`, `Unverified`), and retained source references. Values are
never invented: missing fields stay absent, the only price is source-backed, and generic
unverified records have no structured specifications and are never used as verified data.
The catalog is static application data. It contains no supplier inventory, purchasing, or
marketplace features.

### Component Explorer and comparison

- `/components` browses the catalog with search, discipline/category/protocol/verification
  filters, sorting, and compare checkboxes. There is no cart or purchase flow.
- `/components/[componentId]` shows a student-friendly explanation, essential and advanced
  specifications with per-value verification and source, reference price when sourced,
  verification notes, documentation sources, and category notes.
- `/components/compare` compares 2–4 parts with the same purpose side by side. Missing values
  show **Unavailable**. An optional saved project runs a deterministic simulation and labels
the strongest result for that project, with an explicit note that there is no universal winner
and the project is not changed.

### Compatibility engine

The compatibility engine (`lib/engineering/compatibility/*`) is pure, deterministic, and
independent of AI. It evaluates dimensions such as supply voltage, regulator dropout,
current/load, logic levels, interfaces/protocols, power roles, mechanical interfaces,
resource availability (tools, software, skills), software/support needs, and missing catalog
data. Every result contains the components compared, dimension, relevant specs, rule ID,
status, plain-language explanation, and next steps.

Statuses are `compatible`, `compatible-with-conditions`, `incompatible`, and `unknown`. Missing
specifications or unlinked components produce `unknown`, never `compatible` and never proof of
incompatibility. Passing results that rely on non-verified evidence are downgraded to
`compatible-with-conditions`. The engine also integrates with feasibility: an incompatible
compatibility report prevents an overall `feasible` result, and conditions or unknowns add
caveats and unresolved items. Projects saved before Phase 3 still load; components without a
`catalogComponentId` remain unlinked until the student links them.

### Workspace compatibility

Projects have a ninth **Compatibility** tab with a status dashboard, check results, filters,
missing specifications, supporting components, missing relationships, and a relationship map.
The **Components** tab lets students add catalog parts, link AI-proposed parts (suggestions are
conservative and applied only on click), assign subsystems, remove components with a warning
when others depend on them, re-run checks, inspect specifications, and review component change
history. Removing or replacing a depended-on component requires explicit confirmation.

Supported changes include replacing a component, modifying the power system (for example adding
a regulated supply), changing the design, and information-needed items. Each alternative shows
what changes, what stays unchanged, added components, cost implication, new concerns,
tradeoffs, and any information still needed. Simulation rejects alternatives that add new
incompatible results, and nothing is applied until the student clicks **Apply this change**.
Every applied change or restore appends a history record (capped at 50) so prior
configurations can be restored.

### Persistence and AI

Catalog records are static code data, separate from project selections, computed compatibility
results, and component history, which are stored with the project in browser `localStorage`
(key `forge.projects.v1`). There is no cloud sync. The assistant prompt can receive a
validated compatibility snapshot, and the assistant contract states that deterministic results
are authoritative. Assistant tests mock the Gemini SDK; no live key is needed for tests.

### Phase 3 scope limits

Not included: supplier inventory, purchasing, marketplace, scraping, CAD, physics simulation,
advanced optimization, or safety certification. Catalog entries marked unverified or partially
verified are clearly labeled and should be checked against datasheets before building.

## Phase 4: Adaptive Engineering Blueprints & Build Planning

### Deterministic build plan

The **Build Plan** tab generates a `BuildBlueprint` from the project's real data: subsystems,
selected and linked components, deterministic compatibility results, resources, budget,
timeframe, experience level, and engineering analysis. Generation is deterministic TypeScript
and does not call AI. The plan includes a project overview, system architecture, required
resources, ordered build stages, testing requirements, and final integration details.

Tasks carry a unique ID, title, description, subsystem, required resources and skills, duration
estimate, prerequisites, procedure, expected result, completion criteria, verification,
common problems, safety considerations, documentation basis, missing information, and one of
five statuses: `not-started`, `ready`, `in-progress`, `blocked`, or `completed`. A task never
completes automatically: the student starts it, then confirms completion with an explicit
checkbox (and optional note). Reopening a task preserves notes and history.

Task instructions never invent pin assignments, wiring diagrams, operating limits, or
manufacturer procedures. When a component is not linked to catalog documentation or a value is
missing, the task says so. Instructions derived from catalog records are labelled `catalog`;
instructions built from project data are labelled `project-plan` and marked as not datasheet
verified.

### Dependencies, Next Steps, and progress

The dependency engine (`lib/blueprint/dependencies.ts`) validates and traverses the actual
task graph, rejects cycles and unknown references, detects ready and blocked tasks, lists
missing or invalidated prerequisites, and updates readiness whenever a task changes.
**Next steps** shows ready tasks, blocked tasks, missing prerequisites, and a recommended
action with its reason. Recommendations prioritize work that unblocks downstream tasks. The
full staged plan is shown separately in the build timeline with collapsible stages, stage
order, prerequisites, rough duration estimates, and progress calculated from real task
statuses. There is no fabricated calendar schedule.

### Learning pathway and task workspace

Each build plan includes a project-specific learning pathway generated by deterministic code
(`lib/blueprint/learning.ts`). Concepts are tied to the project's components, tasks,
compatibility findings, and experience level, with a prerequisite concept and a suggested
activity rather than a generic course catalog. Selecting a task opens a focused workspace with
its purpose, procedure, required resources, prerequisites, expected result, verification,
common problems, safety considerations, notes/issues, and dependency inspection. On small
screens the timeline and focused workspace replace the whole-plan-at-once view.

### Adaptive changes and change-impact reports

Students can propose component replacements/additions/removals/reassignments, subsystem
assignments, compatibility alternatives, engineering alternatives, budget, tools, materials,
and requirement changes. FORGE first computes a deterministic change-impact report
(`lib/blueprint/impact.ts`) that lists affected subsystems, components, resources, learning
concepts, tasks, compatibility changes, and feasibility changes, plus the impact on completed
work. Nothing is applied until the student clicks **Approve and apply change**. Cancelling
leaves the project untouched.

After approval, a new blueprint revision is created. Unaffected tasks keep their status,
notes, and history; affected completed tasks are never deleted and are classified as
`still-valid`, `requires-verification`, `must-be-repeated`, or `no-longer-relevant`, with a
recorded reason. Removing a completed task retains it with `no-longer-relevant` and no
prerequisites. Blueprint versions (current and previous, capped), change records with approval
metadata, task history, and completed-work invalidation reasons are stored on the project.

Adaptive approval applies when a build plan exists. Projects saved by earlier phases load
unchanged; generate the build plan first to enable impact review for component and
compatibility changes.

### Project-aware troubleshooting

Describe a symptom in the **Troubleshooting** tab. The deterministic pass
(`lib/blueprint/troubleshooting.ts`) identifies the affected subsystem, related components,
compatibility results, and build tasks; suggests targeted questions and safe diagnostic steps
with an explanation of what each tests; separates evidence into **confirmed** (deterministic
findings only), **plausible**, and **unverified**; flags conflicting evidence such as completed
work that coexists with a confirmed incompatibility; and recommends qualified supervision
when the symptom or project is safety-sensitive. It never claims a root cause without
evidence and filters dangerous instructions.

Optional AI suggestions go through `POST /api/ai/troubleshooting`. The server validates the
structured response, downgrades every AI hypothesis to `plausible` or `unverified`, removes
unsafe diagnostic steps with a visible fallback note, and keeps deterministic causes,
evidence, and history intact. AI is never allowed to confirm a cause.

### AI guidance and deterministic boundaries

`POST /api/ai/blueprint-guidance` lets Gemini explain a task, why it matters, learning context,
and safe tips using the real project and task payload. Guidance is additive only: status,
prerequisites, deterministic instructions, completion criteria, resources, and compatibility
results cannot be changed by AI. AI responses are schema-validated; missing tasks, duplicate or
unknown task IDs, empty procedures, unsafe instructions, and contradictory claims (such as
skipping verification or marking a task complete) are rejected.

Deterministic code owns task status transitions, readiness, dependency cycles, resources,
component references, compatibility, impact analysis, progress, versioning, completed-task
integrity, feasibility, and task completion confirmation. AI only explains, suggests, and
proposes; the student decides. All AI tests mock `generateStructured`; no live key is needed.

### Persistence and scope limits

Phase 4 data is stored on each project in browser `localStorage` (key `forge.projects.v1`):
`buildBlueprint`, `blueprintVersions`, `projectChanges`, `taskHistory`, and
`troubleshootingHistory`. There is no cloud sync, account, or collaboration. Build plans for
projects saved by earlier phases can be generated from the Build Plan tab without losing
existing data.

Not included in Phase 4: physics simulation lab, 3D CAD, advanced structural analysis,
real-time telemetry, automated physical testing, computer-vision verification, automatic task
completion, live supplier integrations, or advanced collaboration. Build instructions are
planning guidance based on project data and catalog records; verify pin-level wiring and
operating limits against manufacturer documentation.

## Phase 5: Interactive Engineering Simulation Lab

Open the lab at `/simulations` or from the **Simulation Lab** tab inside a project workspace.
The workflow is: choose a project and optional subsystem → load real component parameters →
configure validated inputs → run a deterministic simulation → inspect charts, diagrams, events,
and playback → change parameters → save an experiment with a hypothesis → compare saved runs →
ask the AI layer to explain the actual result → preview a deterministic design change proposal
and its change-impact report → approve it to update compatibility, feasibility, blueprint
revision, and task plan while keeping the experiment as supporting evidence.

### Deterministic simulation engine (`lib/simulation`)

The engine is pure TypeScript with no AI calls. Definitions, validation, models, solvers,
results, visualization, experiments, project context, design proposals, and AI context payloads
are separate modules. Every run uses bounded loops and time caps, returns the model version,
model label, equations, assumptions, limitations, warnings, and events, and receives a
`computedAt` timestamp from the caller so tests are deterministic. Invalid values are rejected
with a typed validation error, never clamped or silently adjusted.

| Simulation | Model label / version | Model and key equations | Key assumptions and limitations |
| --- | --- | --- | --- |
| DC motor behavior | Simplified physical model, RK4 time integration · `dc-motor-v1` | `I = (V − Ke·ω)/R`; `J·dω/dt = Kt·I − τload − b·ω`; steady state `ωss = (Kt·V − R·τload)/(Kt·Ke + R·b)`; outputs include speed (rpm, rad/s), current (A), torque (N·m), power (W), efficiency (%), starting current, time constant | Armature inductance is neglected; constant load torque; linear viscous damping; no thermal, saturation, brush, or gearbox model. Stiff valid inputs can abort with an explicit numerical-instability error. |
| DC circuit and power | Analytical circuit model · `dc-circuit-v1` | Series: `Req = ΣR`, `I = V/Req`. Parallel: `1/Req = Σ(1/Ri)`, branch currents from `V/Ri`. Per-resistor `P = I²R`; total `P = V·I` | Ideal wires and sources; resistors are constant; no temperature drift, tolerances, or source internal resistance. |
| Autonomous rover movement | Kinematic differential-drive model · `rover-movement-v1` | `v = r(ωL + ωR)/2`; `ω = r(ωL − ωR)/L`; Euler integration with heading wrap; ray/distance checks against obstacle and arena boundaries | No wheel slip, inertia, or motor dynamics; point-style circular rover; sensors are ideal range checks; avoidance is a simple deterministic reactive rule, not a path planner or safety proof. |
| Battery consumption and runtime | Analytical model (linear runtime estimate) · `battery-life-v1` | `Iload = Icontinuous + Iintermittent·(duty/100)`; battery-side current `Iload/η` when a regulator is used; `runtime = capacity · usable%/100 / Ibattery`; peak-discharge check against rating | Constant average loads and voltage; usable capacity (default 80%) and regulator efficiency (default 85%) are assumptions; no discharge curve, temperature, or self-discharge. |
| Projectile and trajectory | Analytical (no drag) or numerical (RK4 quadratic drag) · `projectile-v1` | No drag: closed-form `x(t)`, `y(t)`, range, apex, flight time. Quadratic drag: `a = −k·|v|·v − (0, g)` integrated with RK4 (dt 0.005 s, max 300 s); `k = ρCdA/(2m)` | Point mass; flat ground at launch height; constant gravity and air density; no lift, spin, wind, or Magnus effects. Not a high-fidelity flight simulation. |

Project-aware loading (`lib/simulation/project-context.ts`) reads catalog-linked components and
project data. Every input carries a source (`catalog-derived`, `project-data`, `illustrative`,
`definition-default`, `student`, or `experiment`) and an explanation. Derived motor constants
from gearmotor catalog ratings are labeled approximations, missing values stay clearly marked
illustrative, and unknown load currents are listed instead of guessed. The battery model is
also assessed deterministically inside the feasibility report as an informational
`batteryAssessment`; it never changes the existing overall feasibility status.

### Experiments, comparison, and project integration

Experiments are stored on `project.experiments` in browser `localStorage` (up to 50 per project).
Each saved experiment keeps its name, optional hypothesis/notes, subsystem/task link, parameters,
obstacles, parameter sources, model version, assumptions, limitations, warnings, outputs, series,
and events. Opening a saved experiment restores the stored result and model version without
recalculating, and reports when a version is historical. Comparisons use two to six saved
experiments from the same simulation, show parameter/output differences and overlaid charts,
and add a caution when more than one parameter differs.

### AI interpretation layer and safety boundaries

The `/api/ai/simulation-analysis` route sends only the actual context payload (inputs with
sources, outputs, equations, assumptions, limitations, warnings, series summaries, and optional
comparison data) to Gemini. The response is schema-validated and normalized server-side:
parameter insights, follow-up experiment values, and design considerations that reference
unknown parameters, out-of-range values, unchanged values, or unsafe advice are dropped; claims
that a simulation proves real-world safety are rejected. AI text is visually separated from
engine results, marked `ai-interpretation`, never alters calculated results, and is kept
separate from deterministic design proposals. Applying an AI-suggested follow-up changes only
validated model inputs after explicit student action.

### Design change proposals and approval

Deterministic proposals (`lib/simulation/design-changes.ts`) compare the actual result with the
project's components and catalog data: motor replacement from catalog motors, linking or adding
the catalog LiPo battery, adding an HC-SR04 sensor after rover collisions when none exists, and
advisory parameter suggestions for stall, avoidance, power-dissipation, battery-load, and
trajectory cases. Model-parameter suggestions only change the model after the student clicks
**Try in model**. Component proposals require **Preview change impact** and explicit student
approval; approval reuses the Phase 4 change-impact workflow, recalculates compatibility and
feasibility, updates the build blueprint and task revisions, records project history, and links
the saved experiment as supporting design evidence. Unapproved changes never mutate the project.

### Persistence and scope limits

Phase 5 data is stored in browser `localStorage` with the project (`experiments` on the project
record; no new persistence technology). Projects saved before Phase 5 still load and can run
standalone or project-loaded simulations.

Not included in Phase 5: CAD, FEA, CFD, flight simulation, real-time telemetry, automated
hardware control, full EDA/spice-level circuit analysis, ML optimization, safety certification,
or physical testing. Simulation results are theoretical model predictions, not measurements or
proof that a design is safe; verify components, wiring, and operating limits against
manufacturer documentation.

## Phase 6: Build Workspace, Physical Construction Guidance & Experiment Tracking

The **Build Workspace** tab turns the adaptive blueprint into a construction workflow. Its
sections are:

- **Build Overview** — project discipline, current stage, progress derived from actual task
  statuses, component acquisition, missing materials/tools, blockers, latest measurement, recent
  tests, and a recommended next action with **Continue Building**.
- **Construction Stages** — stages derived from the project's blueprint and subsystem
  architecture: objective, subsystems, required components/tools/materials, prerequisite stages,
  tasks, expected outcome, completion criteria, and safety notes.
- **Build Instructions** — a task picker and project-specific instructional view: what you are
  building, why it matters, actual components with verification status and missing information,
  tools, prerequisites, step-by-step procedure, expected result, verification procedure, common
  mistakes, safety precautions, documentation basis, task actions, notes, and contextual AI
  guidance.
- **Materials & Tools** — inventory for components (required/acquired/installed), materials
  (required/available/unit/consumable/alternative), and tools (availability, required tasks,
  alternative suitability). Reporting an unavailable component searches the existing catalog for
  same-category alternatives, shows affected tasks/subsystems and recalculated compatibility and
  feasibility trade-offs, and creates a proposal for student approval. Material and tool
  substitutes follow the same approval path. Nothing changes automatically.
- **Engineering Log** — structured build log entries with date/time, stage, task, subsystem, work
  performed, components used, changes, observations, unexpected problems, linked measurements,
  status, next action, and optional validated image attachments (PNG/JPEG/WebP/GIF, maximum 4
  images per entry, 1.5 MB each, stored with the project in browser storage).
- **Measurements & Observations** — flexible measurement records (voltage, current, temperature,
  motor speed, distance, mass, time, power, torque, force, resistance, frequency, linear speed,
  environmental, custom) with value, unit, timestamp, subsystem/component links, method,
  instrument, conditions, uncertainty, value kind (measured/calculated/estimated), and mode
  (steady-state/transient/peak/unspecified). Unit-aware validation rejects incompatible dimensions
  and impossible values; repeated measurements are grouped into canonical trends.
- **Experiments & Tests** — physical test records with objective, hypothesis, subsystem,
  components, procedure, conditions, independent/dependent/controlled variables, expected and
  actual results, linked measurements, passed/failed/needs-investigation status, conclusions, and
  next steps. Tests can be drafts, scheduled, completed, failed, or need investigation; repeating a
  test creates a new iteration and preserves earlier results. Failed or underperforming tests can
  produce design-improvement proposals with evidence, possible causes, affected items, expected
  benefit, and trade-offs.
- **Simulation vs Reality** — compares saved Phase 5 simulation experiments with physical
  measurements. Original experiment configurations are deep-copied into snapshots; only
  compatible quantities are compared; steady-state predictions are flagged against transient or
  peak measurements; percentage difference is withheld unless conditions are marked equivalent;
  assumptions, limitations, cautions, and possible discrepancy sources are shown. AI discrepancy
  explanations reference the actual values and are presented as possible causes only.
- **Issues & Troubleshooting** — engineering issue tracking with severity, description, linked
  task/component/subsystem/test/comparison/measurements, evidence, possible causes,
  troubleshooting attempts, resolution, status, and contextual AI diagnostic help.
- **Build History & Report** — chronological history derived from task history, component history,
  approved project changes, blueprint versions, experiments, and Phase 6 workspace events; design
  revision records; and a link to the printable project report.

### Build Workspace data and persistence

All Phase 6 records are stored on the existing project record in browser `localStorage`
(`project.buildWorkspace`; no new database or server storage). Types live in `types/build.ts`.
Construction stages are derived from `project.buildBlueprint` and reconciled inventory, so
approved component/tool/material changes appear automatically while student quantities are
preserved. Task state changes (`lib/build/tasks.ts` and the Phase 4 workflow) are recorded in
`project.taskHistory`; manual blockers and needs-revision states are preserved by dependency
recomputation. Measurements, tests, issues, logs, comparisons, proposals, and revisions carry
stable IDs and explicit references to project records. Existing projects without a workspace load
normally and get a workspace on first use.

### Build Workspace AI responsibilities

`POST /api/ai/build-assistant` accepts a validated `BuildAssistantContext` built deterministically
from actual project records (`lib/build/ai-payload.ts`). Gemini receives the task, issue,
comparison, or test context plus project architecture, components, compatibility, feasibility,
stage progress, recent measurements, simulation results, open issues, tests, and logs. It returns
structured guidance validated with Zod. Server-side normalization removes unsafe diagnostic steps
and recommendations, rejects suggestions that conflict with deterministic compatibility,
comparison, or test results, blocks restricted projects, forces possible causes to be
`possible`/`unverified`, appends deterministic evidence from the project context, and adds safety
notes. AI never changes calculations, measurements, task status, or the design.

### Adaptive changes and reporting

Approved improvement proposals use the existing Phase 4 preview/approval workflow
(`previewProjectChange` / `applyApprovedProjectChange`): impact is previewed with
`ChangeImpactPanel`, and approval creates a new blueprint revision, updates affected tasks while
preserving completed work and history, recalculates compatibility and feasibility, and records a
`ProjectRevision` with links to the change and blueprint version. The report page at
`/projects/[projectId]/report` (`components/build/project-report-view.tsx`) organizes the
objective, requirements, architecture, component selections, feasibility, construction stages,
build logs, measurements, predictions, comparisons, tests, troubleshooting, revisions, and
unresolved issues. It labels original predictions, actual measurements, verified student results,
estimates, and unresolved issues separately and uses browser Print / Save as PDF; it never claims
success unsupported by tests.

Not included in Phase 6: a new database, image cloud storage, hardware control, live sensor
integration, CAD, public sharing, marketplace features, or AI-generated claims of physical
validation. Physical tests, images, and measurements are student-entered and stored locally in
the browser.

## Phase 7: Workflow Integration, Blueprint Simplification & Unified Project Experience

Phase 7 makes the individual project the center of FORGE. It does not add a new engineering
subsystem; it connects the existing Phase 1–6 features through one deterministic project workflow.

### Unified project workspace and navigation

- The global header now keeps four primary destinations: **Dashboard**, **My Projects**,
  **Explore**, and **Engineering Assistant**. `/components`, `/simulations`, `/projects/new`, and
  the report pages remain reachable from their pages and project context.
- Each project opens in one workspace with a concise header (title, discipline, objective,
  status, stage, overall progress, settings, report), a **Project Settings** shortcut, and five
  project sections: **Overview**, **Roadmap**, **Current Stage**, **Activity**, and
  **Project Settings**.
- The old engineering tabs are preserved under the optional **Advanced tools** toggle. They use
  the same components, handlers, and saved project record as the embedded stage tools.

### Visual roadmap and next-action engine

- `types/workflow.ts` and `lib/workflow/roadmap.ts` derive a deterministic seven-stage roadmap:
  **Define → Design → Validate → Simulate → Build → Test → Improve**.
- Each stage has a status (`completed`, `current`, `upcoming`, or `blocked`), progress percent,
  objective, completion criteria with met/unmet state, remaining actions, relevant subsystems,
  components, tools, materials, visual summary, and related tools. Stages are derived from
  actual project records; nothing is stored as a second source of truth.
- The next-action engine connects requirements, compatibility, feasibility, the build plan and
  task dependencies, Build Workspace resources/tasks, simulation experiments, measurements,
  physical tests, comparisons, issues, troubleshooting, and improvement proposals. It blocks
  Design progression while compatibility checks are missing or conflicting and advances stages
  only when their real criteria pass. Actions guide the current stage first and surface blockers,
  with deterministic stage order and priority.
- Stage-embedded tools render the existing components directly: Design embeds architecture,
  components, compatibility, feasibility, and alternatives; Simulate embeds Simulation Lab;
  Build embeds Build Plan, Build Workspace, and learning; Test embeds measurements, tests, and
  comparisons; Improve embeds issues, troubleshooting, proposals, and the report.

### Progressive disclosure and AI context

- **Level 1**: overview and stage workspace show objective, next actions, requirements, status,
  and completion criteria.
- **Level 2**: expandable task details and stage-specific guidance/diagrams.
- **Level 3**: `Advanced engineering details & tools` and global `Advanced tools` expose full
  calculations, component management, simulation parameters, construction instructions, and
  detailed records. Stage tools start collapsed unless a next action opens one.
- The existing `AssistantPanel` is reused in the stage workspace with stage, next-action, blocker,
  and recent project record context (`workflowFocus` and `workflow` in the engineering assistant
  context). AI explains actions and evidence but never marks a stage complete or overrides
  compatibility, feasibility, tests, or progress.

### Phase 7 tests and persistence

- `tests/workflow-roadmap.test.ts` covers the deterministic roadmap, next-action ordering,
  dependencies, stage progression, compatibility/feasibility integration, measurements, failed
  tests linking to Improve, assistant context/validation, and repository persistence.
- `tests/project-workflow-ui.test.tsx` covers the unified header, five-section navigation,
  Advanced tools, overview priorities, next-action execution, roadmap stage selection, embedded
  Simulation Lab, progressive disclosure, activity navigation, settings validation/save/reload.
- All workflow state is derived from the existing `EngineeringProject` record. Guest projects use
  browser `localStorage`; registered projects use the same record shape in Supabase PostgreSQL.
  No duplicate status store is introduced.

## Accounts and cloud persistence (Phase 13)

FORGE supports guest, registered, and demo sessions without changing the engineering workflow.

### Guest mode

- Enter FORGE without registering (landing page, header Guest menu, or Account page).
- Guest projects use the existing `LocalStorageProjectRepository` (`forge.projects.v1`), so all
  project data, roadmaps, completed tasks, measurements, experiments, and history persist between
  sessions on the same browser. They do not sync to other devices or browsers.
- The header shows a visible **Guest** indicator and the Account menu offers **Continue as guest**,
  **Sign in**, and **Create account**. Dashboard and Projects pages show a guest-mode notice.
- Creating an account can import guest projects after the student confirms; local data is removed
  only after the server verifies each imported project.

### Registered accounts

- Supabase Auth with email and password: account creation, sign-in, sign-out, password reset, and
  email verification when confirmation is enabled in Supabase.
- Persistent cookie sessions use `@supabase/ssr`. `proxy.ts` refreshes page sessions, server API
  routes validate with `auth.getUser()`, and `/auth/callback` (also `/auth/confirm`) completes
  email verification and recovery links.
- No social login, team accounts, or profile pages. The header shows the signed-in email, a
  sign-out action, and an expired-session notice with a sign-in-again link.

### Public DEMO account (Phase 14)

- Open **Demo account** from the landing page, guest menu, or Account page (`/account?mode=demo`).
- Use the public credentials **Username: DEMO**, **Password: DEMO**. Demo is a dedicated login
  option and does not require registration. No Supabase account is used or created.
- Signing in opens the prepared **Obstacle-Aware Delivery Rover** project directly. It includes
  constraints, components, budget, feasibility and compatibility checks, a multi-stage build
  plan, completed and in-progress tasks, measurements, build logs, a physical test, an open
  issue, and a saved simulation experiment.
- The session is labelled **DEMO** in the header, a persistent DEMO bar, page notices, and the
  Account page. The DEMO bar always shows **Open demo project**, **Reset demo**, and **Exit Demo**.
- Demo projects use `forge.demo.projects.v1`, separate from guest storage (`forge.projects.v1`)
  and from Supabase. `getProjectStorageScope()` selects demo storage first, so demo reads and
  writes never call the cloud project API and never change guest or registered projects.
- Account settings and sign-in forms are hidden while DEMO is active. Reset demo replaces the demo
  storage with a fresh copy of the example project. Exit Demo clears the demo session and returns
  to the landing page without touching guest or registered data.
- **Security note:** DEMO / DEMO is public and intentionally not secure authentication. It is only
  a local demo experience. The demo code never uses Supabase credentials or a privileged key.
- Tests: `tests/demo.test.ts`, `tests/demo-ui.test.tsx`, `e2e/phase14.spec.ts`, plus demo cases in
  `tests/accounts-ui.test.tsx` and `tests/auth-provider.test.tsx`.

### Cloud project persistence

- `SupabaseProjectRepository` implements the existing `ProjectRepository` interface and calls
  FORGE's own API routes: `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/[projectId]`,
  and `POST /api/projects/import`.
- Each route validates the session on the server and uses the authenticated user id as the owner.
  Client-supplied user or owner ids are ignored and removed. Every row stores the full
  `EngineeringProject` in a `data` JSONB column, so engineering plans, roadmap progress, build
  tasks, measurements, tests, experiments, issues, proposals, and history persist together.
- Row Level Security policies allow authenticated users to select, insert, update, and delete
  only rows where `auth.uid() = user_id`. The browser uses only the public project URL and anon
  key; no service-role key is used anywhere.
- Expected-timestamp conflict checks, expired sessions, validation errors, network failures, and
  unavailable storage return clear messages without overwriting saved data.

### Guest-to-account import

- After sign-in or account creation, FORGE checks for guest projects in this browser and asks
  whether to import them. Students can also import later from the Account page.
- The import endpoint skips identical duplicates, keeps local copies that conflict with a
  different cloud project using the same id, and reads inserted rows back before reporting them as
  verified. The browser clears only verified local copies.
- If the request or verification fails, guest data stays in this browser and the student can retry.
  Users who already have cloud projects keep them; nothing is overwritten.

### Supabase setup (manual)

1. Create a Supabase project at https://supabase.com/dashboard.
2. In **Authentication -> Providers**, keep **Email** enabled. Enable **Confirm email** if you want
   verification links; otherwise sign-up signs the student in immediately.
3. In **Authentication -> URL Configuration**, set the Site URL (for example
   `http://localhost:3000`) and add redirect URLs for every environment:
   - `http://localhost:3000/auth/callback` (production: `https://your-domain/auth/callback`)
   - `http://localhost:3000/auth/confirm` (optional custom email template endpoint)
   Include your production URL too. The callback accepts a safe `next` path.
4. Apply the database migration. Either run `supabase db push` with the Supabase CLI, or paste
   `supabase/migrations/20261229000000_account_projects.sql` into the Supabase SQL Editor and run
   it. The migration is idempotent, upgrades the earlier planned table, stores the full project in
   `data`, and installs the RLS policies and grants.
5. Add these values to `.env.local` (and your hosting environment):
   - `NEXT_PUBLIC_SUPABASE_URL` — Project Settings -> API -> Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Project Settings -> API -> anon / publishable key
   Do not add a service-role key to browser code or any `NEXT_PUBLIC_` variable.
6. Optional for cross-device email links: in **Authentication -> Email Templates**, point
   verification links at `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/projects`
   and recovery links at
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/account?mode=new-password`.
   The default PKCE callback flow works when the link opens in the same browser.
7. Restart the dev server or redeploy. Without Supabase variables, FORGE stays in guest mode and
   the Account page explains that accounts are not configured.

### Phase 13 tests

- `tests/accounts.test.ts` covers input validation, error mapping, cookie scope selection, guest
  persistence, cloud repository behavior, and import success/failure recovery.
- `tests/account-actions.test.ts` covers sign-in, sign-up, duplicate email, verification resend,
  password reset, password update, and sign-out with mocked Supabase Auth responses.
- `tests/accounts-api.test.ts` covers server session validation, full project round-trip,
  optimistic concurrency, user isolation, validation, import deduplication/verification/failure,
  and auth callback redirects using an in-memory RLS test double.
- `tests/accounts-ui.test.tsx` and `tests/auth-provider.test.tsx` cover the Guest/account menu,
  forms, errors, migration prompt, retry, decline, and session restoration.
- `e2e/phase13.spec.ts` covers guest entry, guest persistence across reloads, account entry points,
  phone-width layout, and guest operation while Supabase requests are blocked.
- Live Supabase registration, email delivery, and cross-device sessions require the manual
  Supabase setup above; automated tests mock Supabase Auth and PostgreSQL.

## Scripts

| Command             | Purpose |
| ------------------- | ------- |
| `npm run dev`       | Start the development server |
| `npm run build`     | Production build |
| `npm run start`     | Serve the production build |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run lint`      | Run ESLint |
| `npm test`          | Run the Vitest suite once (no real API key needed) |
| `npm run test:watch`| Run Vitest in watch mode |
| `npm run test:e2e`  | Run the Playwright end-to-end suite in Chrome (starts a dev server on port 3011, or uses `E2E_BASE_URL`) |

## Architecture

```text
app/
  page.tsx                     Landing page
  dashboard/page.tsx           Welcome, recent projects, progress, suggested ideas
  projects/page.tsx            Guest projects in this browser or registered cloud projects
  projects/new/page.tsx        Idea Studio (5-step guided project creation)
  projects/[projectId]/page.tsx Tabbed project workspace
  simulations/page.tsx         Interactive Engineering Simulation Lab
  explore/page.tsx             Starter engineering ideas
  components/page.tsx          Component Explorer
  components/[componentId]/page.tsx  Component detail page
  components/compare/page.tsx  Side-by-side comparison and project fit
  assistant/page.tsx           Full-page contextual assistant
  account/page.tsx             Guest, sign-in, account creation, reset, and new-password forms
  auth/callback/route.ts       Supabase Auth PKCE and email-link callback
  auth/confirm/route.ts        Optional token_hash email-link endpoint
  api/projects/
    route.ts                   GET list for the signed-in user
    [projectId]/route.ts       GET, PUT, DELETE owned project
    import/route.ts            POST verified guest-project import
  api/ai/
    clarify-idea/route.ts          POST -> ClarifyingQuestionsResult (max 4 questions)
    interpret-idea/route.ts        POST -> validated IdeaInterpretation
    analyze-idea/route.ts          POST -> normalized EngineeringAnalysis
    generate-blueprint/route.ts    POST -> normalized EngineeringBlueprint (accepts analysis + clarifications)
    generate-alternatives/route.ts POST -> ProjectAlternative[] with deterministic feasibility
    blueprint-guidance/route.ts    POST -> validated additive task guidance
    troubleshooting/route.ts       POST -> validated, sanitized troubleshooting suggestions
    engineering-assistant/route.ts POST -> validated AssistantResponse (with feasibility tool)
    simulation-analysis/route.ts   POST -> validated AI simulation interpretation (explains actual results only)
  api/engineering/feasibility/route.ts POST -> deterministic FeasibilityReport (no AI)
components/
  auth/          Account menu, Account page forms, guest notice, migration prompt, auth provider
  layout/ dashboard/ projects/ forms/ engineering/ assistant/ catalog/ blueprint/ simulation/ ui/
lib/
  ai/            Server-only Gemini client, model config, prompts, schemas, operations
  blueprint/     Deterministic build generation, dependencies, progress, learning, impact,
                 troubleshooting, and adaptive workflow
  engineering/   Deterministic engine: calculations, components, feasibility, validation, types
    compatibility/ Deterministic compatibility engine, operations, alternatives
    feasibility/battery-project.ts  Deterministic battery-runtime assessment inside feasibility
  simulation/    Deterministic simulation engine: definitions, validation, models, solvers,
                 project context, experiments, design changes, AI payloads, visualization
  catalog/       Typed catalog records, categories, search, formatting, project linking
  projects/      Project workflow, status, next-step logic, starter ideas
  storage/       ProjectRepository interface, localStorage adapter, Supabase API adapter,
                 scoped repository (guest vs registered)
  auth/          Auth validation/error mapping, browser/SSR clients, session scope,
                 account actions, guest import, callback helper
  migration/     Guest-project import helper and per-user migration decisions
  demo/          Public demo session config, isolated demo storage, and prepared example project
  validation/    Zod schemas for user input, project records, and assistant context
  utils/         Formatting, IDs, client fetch helper, API route helpers
types/           Engineering, AI, and project domain types
proxy.ts         Supabase SSR session refresh (guest requests skip Supabase)
supabase/        PostgreSQL migration, RLS policies, and schema reference
tests/           Vitest unit, route, workflow, and React Testing Library tests
```

Separation of concerns:

- **AI layer** (`lib/ai`): one shared server-side `GoogleGenAI` client. Operations (clarify
  idea, interpret idea, analyze idea, generate blueprint, generate alternatives, engineering
  assistant) each request JSON with a Gemini response schema, then validate again with Zod and
  normalize the result. The alternatives schema embeds the blueprint schema; local `$ref`s are
  inlined before sanitizing for Gemini. Simulation analysis is a separate operation with its own
  schema, prompt, and normalization; it only explains supplied calculated results and never
  changes them. Errors are classified into user-safe messages (missing
  key, auth, rate limit, timeout, network, invalid response, safety block). AI output is never
  trusted for budget, resource, skill, time, or feasibility arithmetic.
- **Deterministic engine** (`lib/engineering`): pure TypeScript with no AI calls. Adds up known
  component costs (unit cost × quantity), separates AI estimates from confirmed costs, compares
  against budget, checks time with a phase breakdown, matches required vs available tools,
  materials, and software (blocking vs substitutable), compares required skills with stated
  experience and produces an ordered learning sequence, lists unresolved requirements and
  unknown data, and produces a structured `FeasibilityReport` with explicit assumptions. The
  assistant calls `run_feasibility_check` as a Gemini function tool to run what-if scenarios
  through this same engine.
- **Workflow** (`lib/projects`): creates projects from interpretations (including Phase 2 fields),
  attaches blueprints and analysis, computes feasibility, stores/selects/restores alternatives,
  updates stage status, and derives "what to do next".
- **Persistence** (`lib/storage`): an async `ProjectRepository` interface. Guest mode uses
  `LocalStorageProjectRepository` (key `forge.projects.v1`). Registered accounts use
  `SupabaseProjectRepository`, which calls server-validated project API routes; `ScopedProjectRepository`
  selects the adapter from the validated session scope. Pages and workflow code are unchanged.
- **Accounts** (`lib/auth`, `lib/supabase`, `components/auth`): Supabase Auth email/password with
  SSR cookie sessions, server-side session validation, clear error mapping, and a verified
  guest-to-account import. The browser never chooses an owner id and never receives a service-role key.

## AI and safety behavior

- The AI preserves the student's original idea. If the idea is unrealistic, it explains why and
  suggests changes; it does not swap in an easier unrelated project.
- Prices, durations, and specifications are labeled as AI estimates. Supplier prices and
  component availability are never invented as facts, and compatibility is not claimed verified.
- Ideas involving weapons, harmful devices, or dangerous construction are marked `restricted`:
  no blueprint is generated and the API returns `422 AI_SAFETY_BLOCKED`.
- Safety-critical or regulated work is marked `supervision-advised`: the student must confirm
  qualified supervision before generating a blueprint, and the workspace keeps a supervision
  notice.
- Feasibility numbers are deterministic and separate from AI output. The report states its
  assumptions and reports unknown data instead of guessing.

## Test the AI integration and complete Phase 2 workflow

Automated tests mock all AI calls, so `npm test` needs no API key. The suite covers the Idea
Studio flow, structured AI schemas, engineering analysis normalization, deterministic
feasibility (budget, resources, software, skills, time phases, insufficient information),
adaptive alternatives (selection, restoration, recalculation), the interactive architecture
map, workspace tabs and persistence, API routes, assistant context, and Phase 3: catalog
validation, compatibility rules across electrical, power, mechanical, communication and
resource dimensions, project integration and alternatives, component history, assistant
compatibility context, Component Explorer, detail page, comparison, and workspace workflow UI.
Phase 4 test files cover the dependency engine (`tests/blueprint-dependencies.test.ts`),
blueprint generation (`tests/blueprint-generation.test.ts`), adaptive changes and completed
work preservation (`tests/blueprint-adaptive.test.ts`), troubleshooting
(`tests/troubleshooting.test.ts`), AI validation and routes (`tests/phase4-ai.test.ts`), and
the build-plan, adaptive, learning, and troubleshooting workspace UI
(`tests/build-blueprint-ui.test.tsx`). Phase 5 test files cover the deterministic simulation
models, boundaries, invalid inputs, rover avoidance/collisions, battery and projectile behavior
(`tests/simulation-engine.test.ts`), experiments and comparison
(`tests/simulation-experiments.test.ts`), project parameter loading, battery feasibility
integration, design proposals, and approved change workflow (`tests/simulation-project.test.ts`),
mocked Gemini simulation analysis (`tests/phase5-ai.test.ts`), and lab UI workflows
(`tests/simulation-ui.test.tsx`). Phase 6 test files cover the Build Workspace engine
(`tests/build-workspace-engine.test.ts`: stages/tasks/dependencies, resources and substitutions,
measurement validation and trends, physical test iteration, comparisons, issues, adaptive
approval, history, and report), mocked Gemini build-assistant validation/conflicts/errors and API
route (`tests/build-assistant.test.ts`), and workspace/report UI workflows
(`tests/build-workspace-ui.test.tsx`). Phase 7 tests cover the unified roadmap/next-action engine
(`tests/workflow-roadmap.test.ts`) and the unified project workspace, navigation, embedded tools,
activity, settings, and assistant context UI (`tests/project-workflow-ui.test.tsx`).

To verify the live integration end to end:

1. Put a valid key in `.env.local` (or set it in your host) and run `npm run dev`.
2. Open **Idea Studio** at `/projects/new`. Enter a broad idea such as "I want to build a small
   rover that drives around obstacles by itself", choose Robotics & Electronics, set a budget,
   time, tools, materials, software, and skills, and continue.
3. On **Clarify**, answer the essential questions and leave at least one optional question blank
   to confirm skipping works. Continue to review.
4. Click **Interpret my idea**, review the objective and title, then click **Generate blueprint**.
   FORGE calls analyze-idea and generate-blueprint, saves the project, and opens the workspace on
   the Overview tab.
5. Open each workspace tab to confirm: Engineering Requirements (problem definition, labeled
   requirement sources, disciplines, challenges), System Architecture (interactive SVG map;
   select nodes, collapse/expand), Subsystems, Components, Feasibility (budget detail, missing
   resources, skills, time phases), Alternatives, and Development Roadmap.
6. If the plan conflicts with constraints, open **Alternatives**, click **Generate alternatives**,
   compare options, select one with a reason, confirm the architecture/components/feasibility
   update, then click **Restore original design**. The original idea and first blueprint must stay
   saved.
7. Refresh the page: the project, selected alternative, and stage progress should persist in this
   browser.
8. Phase 3 checks: open **Components** at `/components`, search and filter parts, open a part
   detail page, select two microcontrollers and compare them, then choose your saved project to
   see its simulated fit. In the workspace **Components** tab, add a catalog part or link an
   AI-proposed part, then open **Compatibility** to inspect results, missing data, and suggested
   changes. Apply a supported change, confirm the component list and history update, then click
   **Restore this configuration**. Refresh the page to confirm results and history persist.
9. Ask the assistant, for example, "Why does this project need a motor driver?", "What should I
   learn before building the navigation system?", or "What if my budget was lower?". Answers must
   quote this project's data; what-if questions call the deterministic tool.
10. Phase 4 checks: open the **Build Plan** tab and click **Generate build plan**. Open the
    recommended task, start it, mark it complete (confirm the checkbox first), add a note, and
    reopen it. Check the **Learning** tab and open a related task. In **Build Plan**, propose a
    budget or tools change: confirm the change-impact report appears while the saved project
    stays unchanged, cancel once, then propose and approve to see a new revision and history.
    Remove a component from **Components** and confirm it also waits for approval. In
    **Troubleshooting**, describe a symptom, review confirmed/plausible/unverified causes and
    safety notes, optionally request AI hypotheses, and resolve the record. Refresh the page to
    confirm the build plan, revisions, history, and troubleshooting records persist.
11. Phase 5 checks: open **Simulation Lab** in a project with catalog-linked components. Load
    values for each simulation, edit a valid parameter and confirm calculated outputs and charts
    update, enter an invalid value and confirm it is rejected without clamping, then save two
    experiments with a hypothesis and compare them. Ask the AI layer to explain the result and
    confirm the deterministic outputs stay unchanged. In a project using the 63:1 motor, preview
    the suggested motor replacement, cancel once, then approve and confirm compatibility,
    feasibility, blueprint revision, and the linked experiment evidence update after refresh.
    Also test the standalone `/simulations` page.
12. Phase 6 checks: open the **Build Workspace** tab, confirm the overview shows derived progress
    and a next action, then click **Continue Building**. Start a task, record progress, block and
    unblock it, mark it needing revision, complete it with confirmation, reopen it, and confirm
    task history keeps every event. Open **Materials & Tools**, update quantities, and use **Find
    alternatives** on a catalog-linked component; preview the impact and approve the proposal.
    Record repeated measurements (try an incompatible unit and confirm it is rejected), add a
    build log entry with an optional image, create a physical test, record a failed result, repeat
    it as a new iteration, and create a design-improvement proposal. In **Simulation vs Reality**,
    compare a saved experiment with a measurement, mark conditions not equivalent and confirm the
    percentage is withheld, then ask AI to explain discrepancies. Report an issue and ask for
    diagnostic help. Open **Build History & Report** and export the report; confirm it separates
    predictions, measurements, verified results, estimates, and unresolved issues and prints or
    saves as PDF. Refresh and confirm all workspace records persist.
13. Optional API check:

```bash
curl -s -X POST http://localhost:3000/api/ai/interpret-idea \
  -H 'Content-Type: application/json' \
  -d '{
    "idea": "I want to build a small solar robot car that follows a line on my desk.",
    "discipline": "robotics-electronics",
    "experienceLevel": "beginner",
    "budget": 80,
    "availableTools": ["Soldering iron", "Multimeter"],
    "availableMaterials": ["Cardboard", "Jumper wires"],
    "availableTime": { "hoursPerWeek": 5, "weeks": 6 },
    "desiredOutcome": "A working line-following prototype."
  }'
```

If the service is under heavy demand, the API returns a clear `AI_RATE_LIMITED`, `AI_TIMEOUT`,
or `AI_UNAVAILABLE` error instead of crashing. Retry, or set `GEMINI_MODEL` to another available
model. During live testing, `gemini-4-hydrogen` answered plain prompts and JSON prompts without a
schema, but stalled on schema-constrained structured output, which is why it is not the default.

## Data and privacy notes

- **DEMO mode:** projects use a separate browser key (`forge.demo.projects.v1`) and a browser demo
  marker. DEMO / DEMO is public and is not used to access Supabase or private data. Reset demo
  restores the prepared example; Exit Demo clears only the demo session.
- **Guest mode:** all project data (compatibility results, component history, build plans,
  blueprint versions, project changes, task history, troubleshooting records, simulation
  experiments, and Build Workspace records) stays in this browser only (`localStorage`, key
  `forge.projects.v1`). It does not sync across devices or browsers, and clearing browser data
  removes it. Import into an account is optional and only happens after confirmation and verified
  transfer.
- **Registered accounts:** projects are stored in Supabase PostgreSQL, scoped to the signed-in
  user id with Row Level Security. Supabase Auth email/password sessions use persistent cookies;
  passwords and account emails are handled by Supabase. The browser uses only the public project
  URL and anon key. No service-role key is used by the app.
- The browser sends project data to FORGE's own API routes; those routes send the needed context
  to Gemini from the server. The Gemini API key stays on the server.
- `supabase/migrations/20261229000000_account_projects.sql` creates or upgrades the `projects`
  table and RLS policies. `supabase/schema.sql` is a reference copy of the final schema.

## Known limitations

- Guest persistence is local to one browser; clearing browser data removes guest projects. Guest
  projects never sync automatically. Registered accounts need network access to Supabase and do
  not provide offline editing. Build log images are stored as data URLs inside browser storage
  for guests (and in project JSON for accounts), so large attachments can hit the guest browser
  storage quota; validation caps images at 4 per entry and 1.5 MB each.
- Phase 6 stages are derived from the build blueprint; if a project has no build blueprint yet,
  the Build Workspace prompts the student to generate one in Build Plan. Build log entries can be
  deleted, and deleting measurements removes their links from logs, tests, and issues; earlier
  test results are preserved through iterations rather than overwritten.
- AI build guidance is explanatory only; all measurements, conversions, differences, task
  dependencies, progress, and test status are deterministic. Possible causes from AI are never
  confirmed, and AI guidance is not certification.
- No social login, team accounts, profile pages, or collaboration. Account roles are simple:
  guest or registered project owner.
- Compatibility checks only cover catalog-linked components and the documented deterministic
  rules. Unlinked components, missing specs, mechanical/electrical details not in the catalog,
  and conditions outside those rules remain `unknown`. This is not a safety certification.
- No 3D modeling/CAD, FEA/CFD, flight simulation, structural analysis, real-time telemetry,
  automated physical testing, hardware control, full EDA, ML optimization, safety certification,
  computer-vision verification, live supplier integrations, or advanced collaboration. Task
  progress is student-confirmed and is never detected automatically.
- Simulation models are simplified deterministic teaching models, not high-fidelity engineering
  analysis. Parameter values derived from gearmotor catalog ratings are approximations; rotor
  inertia, wheel geometry defaults, sensor range, obstacle layout, resistor values, projectile drag,
  and battery assumptions are illustrative unless the student supplies values. The battery
  feasibility assessment is informational only and never changes overall feasibility status.
- The rover avoidance rule is a deterministic reactive behavior, not a path planner or collision
  guarantee. Simulated obstacles are not detected from real sensors, and simulation results are
  not a substitute for physical testing.
- Build-plan task content is deterministic planning guidance from project data and catalog
  records. It is not a datasheet or safety certification; unlinked components and missing
  specifications stay flagged, and pin-level wiring or operating limits must be confirmed from
  manufacturer documentation.
- Adaptive change approval requires a build plan. Projects saved by earlier phases load without
  one and keep their legacy component-change behavior until a build plan is generated.
- Troubleshooting suggestions are possibilities to test, not diagnoses. Deterministic confirmed
  causes only come from existing compatibility checks; AI hypotheses are always plausible or
  unverified and may be incomplete.
- Tool, material, and software checks match by name only; condition, licenses, and consumable
  quantities are not checked. AI-proposed components are unverified until linked to catalog
  records.
- There is no live pricing, inventory, or supplier integration; catalog prices exist only when a
  source is recorded, and unlinked component costs remain unverified AI estimates.
- Alternatives are generated on demand with AI (2–3 compact blueprints) and can take longer than
  other operations. Each alternative's feasibility is deterministic, but its component data is
  still AI preliminary.
- Projects saved before Phase 2 still load. Missing engineering analysis can be generated from
  the Requirements tab; missing alternatives appear only after generation.
- AI output quality depends on the configured Gemini model; model demand spikes can cause
  retryable errors.
- The assistant keeps the last 12 messages in each request; long histories are trimmed.
