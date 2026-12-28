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

Supported disciplines (extensible): Robotics & Electronics, Aerospace, Mechanical, Environmental.

## Stack

- Next.js 16 (App Router, Cache Components) and React 19
- TypeScript (strict) and Tailwind CSS 4
- Lucide icons and Recharts (feasibility charts)
- Google Gen AI SDK (`@google/genai`, server-only) for Gemini
- Zod for runtime validation of input and AI output
- Vitest and React Testing Library
- Planned persistence: Supabase (PostgreSQL). Phase 1 uses browser `localStorage`.

## Run locally

Requirements: Node.js 20+ (tested on Node 24) and npm.

```bash
npm install
cp .env.example .env.local
# Edit .env.local and set GEMINI_API_KEY=<your key>
npm run dev
```

Open http://localhost:3000. Then choose **Start a new project**, or pick a starter idea from
**Explore**.

If `GEMINI_API_KEY` is missing, the app still runs and shows a clear error when an AI action is
started. Nothing crashes.

## Environment variables

| Variable         | Required | Description |
| ---------------- | -------- | ----------- |
| `GEMINI_API_KEY` | Yes      | Server-side Gemini API key. Never use `NEXT_PUBLIC_` with it. |
| `GEMINI_MODEL`   | No       | Gemini model ID. Defaults to `gemini-3.5-flash-lite` (verified live). An explicit value is never silently replaced. |

`.env.local` is ignored by git. Only the server-side AI modules read these values; no key is ever
sent to the browser or written to logs.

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
   workspace opens on the Overview tab with eight tabs: Overview, Engineering Requirements,
   System Architecture, Subsystems, Components, Feasibility, Alternatives, Development Roadmap.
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

Not in Phase 2 (reserved for later phases): full component marketplace or catalog, live pricing
or inventory, advanced component compatibility checking, physics simulation, 3D modeling, full
build-progress tracking, and a testing/optimization lab. Component compatibility strings and
verification status exist so later phases can plug in.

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

## Architecture

```text
app/
  page.tsx                     Landing page
  dashboard/page.tsx           Welcome, recent projects, progress, suggested ideas
  projects/page.tsx            All projects saved in this browser
  projects/new/page.tsx        Idea Studio (5-step guided project creation)
  projects/[projectId]/page.tsx Tabbed project workspace
  explore/page.tsx             Starter engineering ideas
  assistant/page.tsx           Full-page contextual assistant
  api/ai/
    clarify-idea/route.ts          POST -> ClarifyingQuestionsResult (max 4 questions)
    interpret-idea/route.ts        POST -> validated IdeaInterpretation
    analyze-idea/route.ts          POST -> normalized EngineeringAnalysis
    generate-blueprint/route.ts    POST -> normalized EngineeringBlueprint (accepts analysis + clarifications)
    generate-alternatives/route.ts POST -> ProjectAlternative[] with deterministic feasibility
    engineering-assistant/route.ts POST -> validated AssistantResponse (with feasibility tool)
  api/engineering/feasibility/route.ts POST -> deterministic FeasibilityReport (no AI)
components/
  layout/ dashboard/ projects/ forms/ engineering/ assistant/ ui/
lib/
  ai/            Server-only Gemini client, model config, prompts, schemas, operations
  engineering/   Deterministic engine: calculations, components, feasibility, validation, types
  projects/      Project workflow, status, next-step logic, starter ideas
  storage/       ProjectRepository interface + localStorage adapter (Supabase-ready boundary)
  validation/    Zod schemas for user input and assistant context
  utils/         Formatting, IDs, client fetch helper, API route helpers
types/           Engineering, AI, and project domain types
supabase/        Planned PostgreSQL schema (not used in Phase 1)
tests/           Vitest unit, route, workflow, and React Testing Library tests
```

Separation of concerns:

- **AI layer** (`lib/ai`): one shared server-side `GoogleGenAI` client. Operations (clarify
  idea, interpret idea, analyze idea, generate blueprint, generate alternatives, engineering
  assistant) each request JSON with a Gemini response schema, then validate again with Zod and
  normalize the result. The alternatives schema embeds the blueprint schema; local `$ref`s are
  inlined before sanitizing for Gemini. Errors are classified into user-safe messages (missing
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
- **Persistence** (`lib/storage`): an async `ProjectRepository` interface. Phase 1 ships
  `LocalStorageProjectRepository` (key `forge.projects.v1`). A Supabase adapter can implement the
  same interface later without rewriting the workflow or pages.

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

Automated tests mock all AI calls, so `npm test` needs no API key. The current suite covers the
Idea Studio flow, structured AI schemas, engineering analysis normalization, deterministic
feasibility (budget, resources, software, skills, time phases, insufficient information), adaptive
alternatives (selection, restoration, recalculation), the interactive architecture map, workspace
tabs and persistence, API routes, and assistant context.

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
8. Ask the assistant, for example, "Why does this project need a motor driver?", "What should I
   learn before building the navigation system?", or "What if my budget was lower?". Answers must
   quote this project's data; what-if questions call the deterministic tool.
9. Optional API check:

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

- Phase 1 stores all projects in this browser only (`localStorage`). It is **not** a multi-user
  database and does not sync across devices or browsers.
- The browser sends project data to FORGE's own API routes; those routes send the needed context
  to Gemini from the server. The API key stays on the server.
- `supabase/schema.sql` is a planned schema only. It is not executed or connected in Phase 1.

## Known Phase 1 limitations

- Local-only persistence; clearing browser data removes projects.
- No authentication or collaboration.
- No 3D, physics, or component compatibility simulation yet (only the simulation interface in
  `lib/engineering/simulation/registry.ts` and compatibility requirement strings on components).
- Tool, material, and software checks match by name only; condition, licenses, and consumable
  quantities are not checked. Component compatibility and specifications are not verified.
- Phase 2 uses a small preliminary component list from AI, not a component catalog. There is no
  live pricing, inventory, or supplier integration; all costs are unverified AI estimates unless
  a component is explicitly marked verified.
- Alternatives are generated on demand with AI (2–3 compact blueprints) and can take longer than
  other operations. Each alternative's feasibility is deterministic, but its component data is
  still AI preliminary.
- Projects saved before Phase 2 still load. Missing engineering analysis can be generated from
  the Requirements tab; missing alternatives appear only after generation.
- AI output quality depends on the configured Gemini model; model demand spikes can cause
  retryable errors.
- The assistant keeps the last 12 messages in each request; long histories are trimmed.
