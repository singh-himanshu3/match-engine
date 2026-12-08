# Career agent

For persistent conversations, use the [private memory API](memory.md). This page describes the Phase 4 stateless contract. With the demo provisioned, send `persist:false` to opt into that mode. Persistent requests use the server's history and require the bearer token.

Start the loopback development server with `npm.cmd run dev`. The server uses the project's existing Supabase and Gemini credentials. Phase 4 needs no SQL migration. Use the following from another PowerShell terminal.

```powershell
$body = @{ message = 'Now show only remote opportunities.'; history = @(
  @{ role = 'user'; content = 'Find backend roles for 2027 graduates.' }
) } | ConvertTo-Json -Depth 5
Invoke-RestMethod http://127.0.0.1:3000/api/chat -Method Post -ContentType 'application/json' -Headers @{Authorization="Bearer $env:MATCHENGINE_API_TOKEN"} -Body $body
```

Direct chat requests require a bearer token in all environments. The terminal example assumes a trusted shell with the token configured. Browser users should use the private workspace.

## Request and execution

The body contains one current user message and up to eight previous user or assistant turns. Messages are limited to 2,000 characters and the JSON body to 64 KiB. The caller resends context with each follow-up. Historical assistant text can identify a listing but does not establish catalog facts.

1. Gemini interprets the conversation into a validated plan with hard filters, soft preferences, query, requested action and fact of interest. An ambiguity can produce a clarification without database access.
2. Gemini calls `searchJobs`, `getJobDetails` or `compareJobs` with validated arguments. Search uses the existing Phase 3 engine and freezes the interpreted filters for the turn. Details reads one UUID and comparison reads two to five UUIDs in a single Supabase query. Detail and comparison calls use IDs from search or explicitly referenced IDs. When hard filters apply, IDs must also have passed search.
3. Searches with candidates can end with a model selection of verified IDs. Empty searches, details and comparisons can finish directly from tool records. The server renders facts, preserves missing values, labels synthetic rows and keeps currencies separate. Free-text descriptions and external URLs are excluded from the model-facing catalog data.

Each response includes `answer`, `recommendedJobs` with metadata and match explanations, `appliedConstraints`, `preferences`, optional `comparison`, `tools`, `steps`, `usage` and `elapsedMs`. Retrieval scores reflect the Phase 3 ranking. Token usage covers Gemini generation calls, including interpretation. Embedding usage is separate.

For example, this follow-up retains the user's graduation-year constraint.

```json
{"message":"Now show only remote opportunities.","history":[{"role":"user","content":"Find backend developer roles suitable for 2027 graduates."}]}
```

An example response for the original synthetic catalog is:

```json
{
  "answer": "No current listings matched the applied search. You can change a requirement and search again.",
  "recommendedJobs": [],
  "appliedConstraints": {"graduationYear": 2027, "workMode": "remote"},
  "preferences": {},
  "comparison": null,
  "tools": [{"name":"searchJobs","durationMs":2139,"count":0,"status":"ok"}],
  "steps": 2,
  "usage": {"inputTokens":1110,"outputTokens":135,"totalTokens":1245},
  "elapsedMs": 4089
}
```

The per-request limits are five generation steps including interpretation, six backend tool calls, and a 45-second execution deadline. The SDK runs tools sequentially. Identical calls reuse results inside a request. Individual calls have output budgets. HTTP errors use 400 for invalid conversations, 401 for unauthorized access, 413 for oversized requests, 502 for an unverifiable selection, 503 for an unavailable dependency and 504 for an interrupted or timed-out execution.

## Verification

Run `npm.cmd test` for the automated tests and `node --env-file-if-exists=.env.local scripts/verify-chat.mts` against a running loopback server for the six synthetic-catalog scenarios. The latter uses real Gemini and Supabase and prints returned tool counts, elapsed time and generation tokens. Its assertions target the seeded demo catalog. Recommendation logic itself uses each record's `isSynthetic` flag and source metadata.

## Interview questions

1. **What makes this an agent?** Gemini selects a task and supplies typed tool arguments. A search result can drive a second lookup or comparison in the same request.
2. **Who runs the tools?** The SDK dispatches validated calls to server-side functions. Only the server holds the provider and database credentials.
3. **What do structured outputs guarantee?** Zod checks the shape and supported values. The application separately verifies factual claims and listing IDs.
4. **How does the agent use retrieval-augmented generation?** It retrieves eligible catalog records at request time and uses them as evidence for recommendations.
5. **How do hard and soft requirements differ?** SQL excludes ineligible rows before ranking. Preferences can change the order of the remaining rows.
6. **How does a follow-up retain context?** The caller resends bounded history. Gemini interprets cumulative requirements, and the server freezes those interpreted filters for the turn.
7. **How is grounding enforced?** Selected IDs must belong to the current turn's verified records. Salary, currency, eligibility and provenance come from those records.
8. **How are instruction-like job descriptions handled?** Free-text descriptions are kept out of model-facing tool results. Read tools accept a narrow schema and have no arbitrary SQL capability.
9. **What controls latency and cost?** Step and tool-call caps, a shared deadline, bounded output, and early completion on an empty search or resolved comparison. Responses report generation tokens and timings.
10. **What would you measure next?** On labelled examples, measure constraint extraction, eligible retrieval recall, ranking relevance, grounding errors, latency distribution and cost per successful request.
