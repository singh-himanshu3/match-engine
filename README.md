# MatchEngine

Real, active jobs are the default dataset for search and chat. See [Greenhouse refresh commands and evaluation dataset selection](docs/greenhouse.md).

MatchEngine searches job listings with PostgreSQL full-text search, Gemini embeddings and reciprocal rank fusion. The career agent translates conversational requests into catalog searches, lookups and factual comparisons. [Search API](docs/search.md) · [Career agent API](docs/chat.md)

## Interview demo

Run `npm.cmd run dev` and open http://127.0.0.1:3000. In a second terminal run `npm.cmd run workspace:access` and enter the short-lived code. For a new database, apply all SQL files in `supabase/migrations/` once in filename order, run `supabase/seed.sql`, configure the environment below and run `npm.cmd run demo:provision`. Import real jobs with `npm.cmd run jobs:sync`. Generate embeddings incrementally with `npm.cmd run embeddings:generate -- --dataset real --limit 20`. For fresh synthetic fixtures use `--dataset synthetic --limit 32`.

Read the [architecture](docs/architecture.md), [phase walkthrough and five-minute demo](docs/interview-guide.md), and [measured limitations](docs/limitations.md). Opening the evaluation lab displays saved results without calling Gemini.

## Run locally

Use Node.js 24 LTS and npm. From the repository root in PowerShell, run the following. Copy the environment template only on first setup.

```powershell
npm.cmd ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Set these values in the root `.env.local`. Use the same server-side environment variables on your deployment.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | The project URL from your Supabase project's Connect dialog. |
| `SUPABASE_SECRET_KEY` | A server secret key from the project's API Keys settings. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Server-side Google AI Studio key for ingestion and semantic or hybrid search. |
| `GEMINI_GENERATION_MODEL` | Optional career-agent model override. Defaults to `gemini-3.1-flash-lite`. |
| `MATCHENGINE_API_TOKEN` | Private bearer token for chat and paid search in all environments. |
| `MATCHENGINE_DEMO_USER_ID` | Server-owned Auth UUID for persistent memory. Provision with `npm.cmd run demo:provision`. Memory always requires the bearer token. |

Keep `.env.local` private. The application reads the Supabase settings only on the server. The module's `server-only` import makes a client-component import fail at build time. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

### Set up the database

1. Open the intended Supabase project's SQL Editor as the project administrator. Use a project with the Data API enabled and the `public` schema exposed.
2. Run the complete contents of [the Phase 1 migration](supabase/migrations/20261206000100_phase1.sql) once. The transaction creates the extension, tables and permissions together. An existing table with a conflicting name causes a rollback.
3. Run the complete contents of [the synthetic seed](supabase/seed.sql). It is safe to repeat. The seed inserts missing source IDs and preserves existing rows.
4. Run the following query in the SQL Editor after seeding. Expect `vector_enabled = true` and `synthetic_jobs = 32` on a fresh project.

```sql
select
  exists (select 1 from pg_extension where extname = 'vector') as vector_enabled,
  count(*) as synthetic_jobs
from public.jobs
where source = 'matchengine-synthetic-v1' and is_synthetic;
```

### Check the server

For persistent profiles, conversations, and feedback, apply the Phase 5 migration and provision the demo identity after the earlier migrations. [Setup and memory API examples](docs/memory.md)

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd start
```

In a second terminal, run `curl.exe -i http://localhost:3000/api/health`. Use `npm.cmd run dev` for development.

The endpoint performs an uncached read of at most one job ID with a three-second abort signal. A successful read, including an empty table, returns HTTP 200 and `{"status":"ok"}`. Missing configuration, a failed database query or a timeout returns HTTP 503 and `{"status":"unavailable"}`. The response omits provider errors, credentials and job data.

### Apply the embedding and search migrations

On a Phase 1 project, apply the [Phase 2 migration](supabase/migrations/20261206000200_job_embeddings.sql) and then the [Phase 3 migration](supabase/migrations/20261206000300_job_search.sql) in the Supabase SQL Editor as the project administrator. Run each migration once. An existing Phase 2 project needs only the Phase 3 migration.

With Node 24 and the three variables above configured in `.env.local`, run these commands from the repository root. The second generation pass should skip every unchanged job.

```powershell
npm.cmd test
npm.cmd run embeddings:generate
npm.cmd run embeddings:generate
```

Run this read-only verification query in the same SQL Editor. On the original dataset after successful ingestion, expect 32 jobs, 32 stored embeddings and both dimensions equal to 768.

```sql
select count(*) as jobs, count(embedding) as stored,
       min(extensions.vector_dims(embedding)) as min_dimensions,
       max(extensions.vector_dims(embedding)) as max_dimensions
from public.jobs;
```

The provider uses `gemini-embedding-001` with 768 output dimensions. Listings use `RETRIEVAL_DOCUMENT` and query text uses `RETRIEVAL_QUERY`. Both paths validate finite, nonzero vectors and normalize them to unit length for cosine comparison. The two task modes were verified with real Gemini responses. [Google embedding documentation](https://ai.google.dev/gemini-api/docs/embeddings)

The CLI scans jobs in UUID order, 50 at a time, and runs at most two jobs concurrently. Canonical text contains title, company, description and sorted, deduplicated skills. A SHA-256 digest of its UTF-8 bytes detects semantic-input edits. Salary, graduation year, experience, expiry and geographic restrictions stay available as structured filters. Expired jobs can still have embeddings.

Matching model, configuration and hash allow the CLI to skip a row without downloading its vector. A database constraint requires complete metadata together with a unit-length vector. A trigger increments a revision on writes to source fields or embedding fields. After Gemini responds, a conditional update on job ID and the observed revision prevents a slow worker from overwriting a newer edit. When adding a field to the canonical text, include it in the trigger's update-column list.

The SDK retries eligible failures with exponential backoff, up to two retries within a 45-second deadline per job. A failed request or rejected conditional write preserves the previous vector and counts as a failure. A content edit can therefore leave a previous vector in storage until the next successful run. The CLI prints row IDs on failures, exits nonzero for incomplete runs, and reports generated embeddings only after persistence succeeds. Rerun the command to reconcile failed records or jobs added during a scan.

Search uses exact cosine distance on current embeddings and a GIN index on the weighted full-text document. A source edit makes its previous embedding ineligible for search until the CLI verifies or regenerates it.

## Source layout

| Path | Responsibility |
| --- | --- |
| `src/app/api/health/route.ts` | HTTP readiness contract. |
| `src/lib/db/server.ts` | Validates server configuration with Zod and constructs the privileged Supabase client without session persistence. |
| `supabase/migrations/`, `supabase/seed.sql` | Versioned schema and repeatable fixture load. |
| `src/lib/ai/`, `src/lib/ingestion/`, `scripts/generate-embeddings.mts` | Provider calls, canonicalization and incremental ingestion through the developer CLI. |
| `src/lib/agents/`, `src/app/api/chat/` | Request-scoped career agent, bounded tool execution and grounded response rendering. |
| `src/lib/retrieval/`, `src/lib/ranking/`, `src/app/api/search/route.ts` | Search validation, database retrieval, rank fusion, preference scoring and the public HTTP contract. |
| `src/lib/evaluation/` | Reserved for labelled evaluation. |
| `src/types/`, `src/components/` | Reserved for shared TypeScript contracts and reusable UI. |

## Database model

| Table | Meaning |
| --- | --- |
| `jobs` | Each opening has a stable UUID and a unique source/identifier pair. An optional unique canonical URL also catches exact URL matches across feeds. |
| `user_profiles` | One row per Supabase Auth user holds skills, experience, graduation year and country alongside role, location, work mode and annual salary preferences. |
| `conversations` | Each conversation belongs to one profile. An index supports looking up a user's conversations by creation time. |
| `messages` | Each message belongs to one conversation. The identity column provides a stable ordering even when timestamps tie. |
| `job_feedback` | A composite primary key allows one current interest signal per user and job. |

Salary bounds represent annual amounts in whole units of the stated currency. Compare amounts within the same currency. Experience and graduation-year bounds are inclusive. A null bound means the listing supplies no limit on that side. Work mode distinguishes onsite, hybrid and fully remote jobs. Remote country lists capture stated hiring restrictions. A null expiry means the source supplies no deadline.

The 32 seed listings are fictional and marked `is_synthetic` under the source `matchengine-synthetic-v1`. On first load, two are already expired and some have no deadline. Dates are relative to insertion so a fresh demo has both open and expired jobs. Replaying the seed preserves those original dates.

All five tables have row-level security enabled and no client access policies. Phase 1 grants the service role jobs read access. Phase 2 adds column-scoped embedding writes. An administrator runs migrations and the seed. A service secret bypasses RLS, so future private-data endpoints must check user ownership before using it or use user-scoped access with appropriate policies. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)

## Retrieval and agent evaluation

Run `npm run eval:retrieval` or `npm run eval:agent` from the project root. Both commands export JSON under `reports/`. The [evaluation guide](docs/evaluation.md) documents the judgments, metrics, observed results, limitations and interview questions.

## Private frontend workspace

Run `npm run dev` and open http://127.0.0.1:3000. In another terminal run `npm run workspace:access` and paste the short-lived access code into the unlock form. The code grants access to the configured single demo profile. Treat it as private. Both development and production start scripts bind to loopback. The existing server token, demo user, Supabase and Gemini environment settings are required for the full workspace.

The career agent saves conversations on successful turns. Preferences are persistent. Playground filters are temporary. The evaluation lab displays the saved Phase 7 reports and needs no provider call. Index monitor counts current searchable real listings and reads the newest listing observation directly from Supabase.

The job seeker workspace opens at `/`. Browse active listings at `/discover`, chat at `/agent`, compare bookmarked openings at `/interested`, and manage saved requirements at `/preferences`. Recent conversations reopen from the sidebar. Global search uses keyword retrieval in the current workspace.

Use the workspace switch to open Developer Studio. Its pages are `/playground`, `/evaluation`, `/index-monitor`, and `/diagnostics`. Diagnostics shows the latest completed turn in the current tab and clears on reload. The Evaluation Lab reads saved synthetic benchmarks. [Responsive screenshots](docs/screenshots/product/README.md) cover both workspaces.
