# Demo readiness and limits

## Reliability findings

The Phase 8–9 HTTP 503 carried only a generic message. The old embedding wrapper discarded provider causes, and the tool session could replace an underlying exception with a generic dependency error. No retained diagnostic identifies the historical request's cause. Assigning that incident to a specific provider status would be speculative.

During Phase 10 the same remote-infrastructure prompt hit the 45-second deadline on one pre-optimization run and succeeded on a second. A separate free-form browser request returned HTTP 504; its intent extraction occupied **44.67 seconds** before any catalog tool ran. The database remained available in other live checks. The document embedding worker separately observed a genuine Gemini HTTP 429. These are distinct observations.

The chat and retrieval paths now preserve provider causes and return sanitized quota, dependency, invalid-plan or timeout responses when recognized. Failed chat logs include safe categories and request-local stage durations. Unknown errors retain a generic response. User prompts, credentials, provider bodies and embeddings are excluded from these diagnostics.

## Timed comparison

One successful direct agent invocation per path, same saved profile, fresh conversation, real dataset and remote-infrastructure starter. Both returned zero eligible results. The profile had a graduation requirement and the real listings lacked confirmed graduation eligibility. Measurements exclude HTTP routing and persistent turn writes.

| Elapsed component (ms) | Model-planned | Starter |
|---|---:|---:|
| Intent extraction | 1,517 | 0 |
| Tool loop including catalog work | 2,599 | Direct execution |
| Tool-loop time outside catalog work | 1,736 | 0 |
| Catalog tool execution | 863 | 1,091 |
| Query embedding | 475 | 713 |
| Database retrieval including network | 387 | 377 |
| In-process ranking | 0.45 | 0.53 |
| Grounded answer rendering | 0.27 | 0.36 |
| Agent wall time | **4,124** | **1,098** |

Timings nest. Subtract tool execution from tool-loop time to approximate inference, transport and SDK overhead. The final answer is rendered from records in process. The previously forced tool decision added generation even when the starter already specified the query and filters. That starter now uses zero generation calls; hybrid still uses one query embedding. Exact starter recognition is restricted to the first turn. Edited messages and follow-ups continue through the model, including interpretation of prior requirements. The measured difference describes this pair only. Provider load, database latency and the model's choice of query text vary.

## Live index and evaluation

- Index monitor read 271 active real jobs, 56 current embeddings and 215 pending or stale. Two bounded passes generated 20 and 19 vectors. The second stopped on HTTP 429. The 32 synthetic fixtures were outside both passes.
- Unknown metadata matters more than a marginal ranking gain. A hard constraint on unpublished salary, graduation year or skills can legitimately exclude a listing. Explain the filter to the interviewer before demonstrating positive results.
- Phase 7 reports remain the saved benchmark. Thirty active synthetic listings, 28 provisional queries and four agent scenarios cannot establish real-catalog quality or production tail latency. A saved agent scenario exceeded the HTTP deadline even though its content assertions passed.
- Real keyword and semantic searches currently operate over unequal coverage. Use the synthetic dataset for comparisons. Resume incremental generation later with `npm.cmd run embeddings:generate -- --dataset real --limit 20`. The provider has not supplied a verified quota reset time.
- History reload restores saved message text and job references. Detailed traces, scores and interactive cards are constructed for a live response. Conversation listings are capped at the most recent 100, and the UI loads the most recent 50 messages.

## Security and operational review

| Boundary | Implementation and remaining limit |
|---|---|
| Secrets | Server-only Supabase/provider modules, an ignored local environment file, a signed private browser session and a fixed server-side operation dispatcher. The token and database secret never belong in NEXT_PUBLIC variables. |
| Sessions | Purpose-specific HMAC and constant-time verification, five-minute login codes and eight-hour sessions. A login code can be reused during its validity window. Logout clears the local cookie. Rotating the signing token revokes outstanding tickets. This is a single-user loopback demo. |
| Requests | Mutation Origin checks, HttpOnly SameSite=Strict cookies, Zod schemas, bounded request bodies and bearer checks for chat and model-backed search, including development. Keyword-only search is a read-only catalog operation. Workspace and direct APIs expose no ingestion trigger. |
| Ownership | Service-role access bypasses RLS, so every personal read/write is scoped to the server-configured owner. Conversation append checks ownership and the expected last message in the transaction. Migrations enable RLS, revoke client table privileges and grant explicit server privileges. This review inspected the checked-in grants; a deployed administrator can independently change them. |
| Grounding | Tool output omits free-text descriptions from the model's details context. Verified IDs and active listings govern presentation. Strict filters stay on the server. Prompt-injection regression tests cover instruction-like descriptions; model intent extraction can still misinterpret user text. |
| Sync | A source failure or invalid total prevents a sync RPC. The complete observed ID list governs closures, separately from capped additions. A per-board lock and snapshot timestamp reject superseded runs. The RPC now has a client deadline; after an uncertain network result, rerun the idempotent sync. |
| Load and cost | Bounded agent steps, deadlines and small embedding batches limit per-request work. There is no tenant-specific admission control, durable worker or distributed rate limiter. Local access and provider quotas remain operational dependencies. |

## Verification scope

Live Chrome checks covered private unlock, a five-card keyword recommendation, two-listing comparison, both feedback writes, profile update, persisted history, empty results, three successful synthetic retrieval modes, evaluation controls and the index monitor. The profile and prior feedback were restored. Demo conversation records remain. A 375-pixel viewport had no observed horizontal overflow in the evaluation lab or index monitor. The HTTP 429 UI check used an injected browser response; the worker's 429 and the chat endpoint's 504 were live observations.

For a private interview, start with the keyword starter and saved Evaluation lab. Free-form reasoning and hybrid retrieval depend on live provider responsiveness. A public deployment would additionally require authenticated identities, isolation tests, secret management, per-user budgets and operational monitoring.