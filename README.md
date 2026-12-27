# FORGE

**From imagination to engineering.**

FORGE is an engineering-first project platform that helps students turn rough ideas into
achievable, buildable engineering projects. AI interprets the idea and proposes a preliminary
blueprint. A separate deterministic engineering engine calculates costs, compares constraints,
and reports feasibility. AI never does the budget or resource arithmetic.

Phase 1 focuses on one complete journey: idea → AI interpretation → review → AI blueprint →
deterministic feasibility report → project workspace → contextual assistant.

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
  projects/new/page.tsx        Guided 4-step project wizard
  projects/[projectId]/page.tsx Project workspace
  explore/page.tsx             Starter engineering ideas
  assistant/page.tsx           Full-page contextual assistant
  api/ai/
    interpret-idea/route.ts        POST -> validated IdeaInterpretation
    generate-blueprint/route.ts    POST -> normalized EngineeringBlueprint
    engineering-assistant/route.ts POST -> validated AssistantResponse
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

- **AI layer** (`lib/ai`): one shared server-side `GoogleGenAI` client. Three operations
  (interpret idea, generate blueprint, engineering assistant) each request JSON using a
  Gemini response schema and are validated again with Zod before use. Errors are classified into
  user-safe messages (missing key, auth, rate limit, timeout, network, invalid response, safety
  block).
- **Deterministic engine** (`lib/engineering`): pure TypeScript with no AI calls. Adds up known
  component costs (unit cost × quantity), compares against budget, checks time, matches required
  vs available tools and materials, lists unresolved requirements and unknown data, and produces
  a structured `FeasibilityReport` with explicit assumptions. The assistant can call
  `run_feasibility_check` as a Gemini function tool to run what-if scenarios through this same
  engine.
- **Workflow** (`lib/projects`): creates projects from interpretations, attaches blueprints,
  computes feasibility, updates stage status, and derives "what to do next".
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

## Test the AI integration

Automated tests mock all AI calls, so `npm test` needs no API key.

To verify the live integration:

1. Put a valid key in `.env.local` and run `npm run dev`.
2. Create a project at `/projects/new` through all four steps. A successful interpretation takes
   a few seconds and is saved in this browser before blueprint generation.
3. On the review step, click **Generate blueprint**. You should land on the project workspace
   with subsystems, components, stages, and a feasibility report.
4. Open **My Projects** and refresh the page: the project and stage progress should persist.
5. Ask the assistant a what-if question such as "What if I remove the [component] from my
   project?" or "What if my budget was lower?". It should call the deterministic check and quote
   the resulting numbers.
6. Optional API check:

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
- No 3D or physics simulation yet (only the simulation interface in
  `lib/engineering/simulation/registry.ts`).
- Tool and material checks match by name only; condition and consumable quantities are not
  checked. Component compatibility and specifications are not verified.
- AI output quality depends on the configured Gemini model; model demand spikes can cause
  retryable errors.
- The assistant keeps the last 12 messages in each request; long histories are trimmed.
