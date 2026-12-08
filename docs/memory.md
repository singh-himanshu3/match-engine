# Private demo memory

Phase 5 keeps one operator's profile, conversations and feedback in the existing Supabase project. The owner is the server-configured Auth UUID. The API requires a private bearer token even during loopback development. Use the token from a trusted backend or local terminal.

## Setup

1. After the Phase 1–3 migrations, apply [the Phase 5 migration](../supabase/migrations/20261207000100_private_memory.sql) once in the Supabase SQL Editor.
2. Run `npm.cmd run demo:provision` with the existing Supabase server configuration in `.env.local`. The script creates a dedicated Auth user with a random discarded password, ensures a profile exists, and adds the demo UUID and a random bearer token to the ignored local environment file. Re-running it verifies the identity and preserves the profile. Restart the server to load the settings.
3. Start the app with `npm.cmd run dev`. In another PowerShell terminal, use the examples below. Node loads the local environment file; the token stays out of command output.

```powershell
$env:MATCHENGINE_API_TOKEN = node --env-file=.env.local -p "process.env.MATCHENGINE_API_TOKEN"
$headers = @{ Authorization = "Bearer $env:MATCHENGINE_API_TOKEN" }
$api = 'http://127.0.0.1:3000/api'
Invoke-RestMethod "$api/preferences" -Headers $headers
Invoke-RestMethod "$api/preferences" -Method Patch -Headers $headers -ContentType application/json -Body '{"graduation_year":2027,"preferred_roles":["backend"],"excluded_technologies":["Java"]}'
$thread = Invoke-RestMethod "$api/conversations" -Method Post -Headers $headers -ContentType application/json -Body '{"title":"My job search"}'
$body = @{ conversationId=$thread.conversation.id; message='Find suitable jobs.' } | ConvertTo-Json
Invoke-RestMethod "$api/chat" -Method Post -Headers $headers -ContentType application/json -Body $body
Invoke-RestMethod "$api/conversations/$($thread.conversation.id)?limit=20" -Headers $headers
```

## API contracts

| Method and path | Request | Response |
| --- | --- | --- |
| GET /api/preferences | No body | `{profile}` |
| PATCH /api/preferences | A nonempty partial profile using the fields below | `{profile}` with the committed values |
| POST /api/conversations | `{}` or `{"title":"Backend search"}` | HTTP 201, `{conversation:{id,title,created_at}}` |
| GET /api/conversations/{id} | Optional `limit` (1–50), and exclusive numeric `before` message ID | `{conversation,messages}`; newest page, ordered oldest first. Use the first returned ID to fetch an older page. |
| POST /api/chat | `{"message":"Only remote for this search","conversationId":"<owned UUID>"}` | Phase 4 response plus `conversationId`; recommended jobs include score breakdowns |
| PUT /api/feedback | `{"jobId":"<job UUID>","preference":"interested"}`; also accepts `not_interested` or `neutral` | `{jobId,preference}`; neutral removes this owner's existing vote |

With the demo configured, omitting the conversation ID starts a fresh thread using the same profile. Resume by sending its ID. Explicit `persist:false` keeps Phase 4 stateless behavior. Legacy requests that supply nonempty client history without a conversation ID also use stateless mode. Supplying client history for a persistent conversation is rejected.

## Profile and conflicts

- **Saved eligibility:** `graduation_year`, `experience_years`, `required_technologies`, `excluded_technologies`, and annual `target_salary_min` with `target_salary_currency`. Phase 3 applies these constraints before retrieval limits.
- **Saved preferences:** `skills`, `preferred_roles`, `preferred_locations`, `preferred_work_modes`. Skills use overlap with job requirements, role uses title matching, locations use case-insensitive substrings and work modes use exact values.
- PATCH changes only named columns. Clear a list with `[]`, or a scalar with `null`. Set or clear both salary fields together. Preference reads and writes use the same validated functions across the server.
- Gemini interprets user turns first. The server then merges saved criteria. Current scalar filters take priority; required and excluded skill lists combine, with an explicit contrary skill instruction taking priority. Omission alone retains a saved hard constraint. Explicit disregard of a saved criterion requires a user quote in the loaded context. A turn can replace a soft preference without writing the profile.
- “Show my saved preferences” reads the profile. Explicit edit requests beginning with “remember” or “update my saved preferences” can produce `proposedPreferenceUpdate`. Review and PATCH the returned object to commit it. Ordinary search, feedback and inferred interests never write preferences.

## Feedback and context

For each eligible job in the retrieved pool, add `0.15 × vote / (k + 1)`, where vote is +1, 0 or −1. With the existing RRF constant 60 the maximum absolute vote contribution is 0.002459. Matching a saved work mode or location adds 0.05/61 each. The original role and skill bonuses still apply. The response exposes `scoreBreakdown.memory` with each contribution. Votes are direct signals for the same job, shared across the user's conversations.

The model context uses the eight most recent stored messages, at most 2,000 characters each including returned listing IDs. Message identity provides chronological ordering. The interpreter sees user turns only. The execution step treats stored dialogue as data. PostgreSQL appends both messages in one transaction after a successful answer, verifies ownership, and checks the last observed message ID under a per-conversation lock. Concurrent replies to an outdated history get HTTP 409. Reload before retrying.

## Security and limits

The Auth foreign key and RLS remain in place. Anonymous and authenticated browser roles have no table or RPC access. The privileged backend filters every profile, conversation and feedback operation by its configured owner; message reads join the owned conversation. Unknown and foreign conversations receive the same 404. A stolen demo bearer token would act as the single owner. Before public multi-user use, verify each user's Supabase session, derive ownership from its authenticated subject, add per-user RLS policies and use user-scoped database clients. The shared secret and service role are server-only.

Run `npm.cmd test` for application tests. Run [the memory SQL assertions](../tests/memory.sql) and [the search SQL assertions](../tests/search.sql) against a disposable migrated database. Both roll back their test fixtures.
