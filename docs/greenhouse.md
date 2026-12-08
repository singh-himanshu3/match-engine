# Refreshing the real jobs index

On a Phase 5 database, apply [the sync migration](../supabase/migrations/20261207000200_greenhouse_sync.sql) and then [the dates and pay migration](../supabase/migrations/20261207000300_greenhouse_dates_pay.sql) once in Supabase SQL Editor. Both are applied on the demo project. The CLI loads the existing server credentials from `.env.local`.

```powershell
npm.cmd run jobs:sync -- --dry-run --boards grafanalabs,elastic
npm.cmd run jobs:sync
npm.cmd run embeddings:generate -- --dataset real --limit 25
```

The first command fetches and validates without writing. The second refreshes all configured boards. Repeat the third after quota resets to work through the backlog. The embedding CLI stops submitting batches after a rate-limit failure. No scheduler is installed.

## How a board refresh works

The [provider and registry](../src/lib/ingestion/greenhouse.ts) use the public job-list endpoint with content enabled. Each board is fetched sequentially with a deadline. The worker checks the advertised count, validates the records and rejects duplicate external IDs before writing. It selects up to 35 engineering openings per board initially, prioritizing Indian and remote locations, and retains previously tracked openings. [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html)

One database transaction updates each board. The source namespace includes the board token. An external ID identifies the opening within that namespace. A normalized-record hash detects changes, and last-seen timestamps record successful observation. Only absence from the complete published ID set can close a tracked job. A reappearing opening retains its database ID and feedback. A board lock and successful-run timestamps guard against overlapping snapshots committing in reverse order.

The original link, title, location, update time and available publication/deadline fields come from Greenhouse. Parsed text supplies conservative estimates for required skills, experience, graduation year and annual pay when recognizable explicit wording is present. Work mode comes from an explicit location label. Unverified hiring countries remain unspecified. An empty skills array means no confirmed structured skills. Always consult the linked posting for full requirements.

Search and chat accept a top-level `dataset` of `real` (default) or `synthetic`. For example, submit `{"query":"backend engineer","mode":"hybrid","dataset":"real"}` to the existing search endpoint. Evaluation clients should send `"dataset":"synthetic"` on each request. Keyword search can retrieve active jobs before they have current vectors. Semantic search waits for current embeddings. Source and application URL are available on real search results.

## Interview questions

1. **What identifies a job?** Provider, board token and external job ID.
2. **Why check the advertised count?** A truncated response could otherwise look like mass withdrawal.
3. **Why keep IDs beyond the selection cap?** Selection affects indexing; the complete set establishes publication status.
4. **Why soft-close?** Stable IDs preserve historical records and feedback.
5. **Why hash normalized content?** Repeated snapshots can refresh observation times without rewriting unchanged job content.
6. **How are overlapping runs handled?** A per-board transaction lock serializes commits and rejects superseded snapshots.
7. **When is an embedding stale?** Changes to its source text invalidate it until a revision-checked update succeeds.
8. **What happens during quota exhaustion?** Keyword retrieval continues; semantic coverage is limited to current vectors.
9. **Why separate synthetic data?** Evaluation remains reproducible while ordinary recommendations use active provider records.
10. **What would you measure before scaling?** Time since each successful sync, provider failures, ingestion volume, and current embedding coverage.
