# MatchEngine architecture

MatchEngine runs as one Next.js App Router process with Supabase PostgreSQL as its system of record. Gemini supplies compatible document/query embeddings and interprets free-form requests. The browser renders records, rankings and saved reports. The CLI owns synchronization, embedding generation and evaluation.

```mermaid
flowchart LR
  Boards[Greenhouse boards] --> Sync[jobs:sync]
  Sync --> RPC[sync_greenhouse transaction]
  RPC --> PG[(PostgreSQL)]
  PG --> Worker[embeddings:generate]
  Worker --> Gemini[Gemini embedding API]
  Gemini --> Worker
  Worker -->|revision-checked update| PG
  Seed[Synthetic seed] --> PG
  PG --> Eval[Evaluation CLI]
  Eval --> Reports[Saved JSON]
  Reports --> Lab[Evaluation lab]
```

## Browser request lifecycle

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Workspace handler
  participant A as Agent
  participant G as Gemini
  participant P as Postgres
  B->>W: Session cookie and same-origin POST
  W->>W: Verify expiry, signature, purpose and origin
  W->>A: Authenticated internal request
  A->>P: Load owned profile and recent turns
  alt Exact starter on a new conversation
    A->>A: Use predefined intent and mode
  else Free-form or follow-up
    A->>G: Interpret request and choose tools
  end
  opt Semantic or hybrid
    A->>G: Embed query
  end
  A->>P: Retrieve eligible candidates
  P-->>A: Channel scores and listing facts
  A->>A: Fuse ranks, apply soft signals, verify IDs, render facts
  A->>P: Append user and assistant turns atomically
  A-->>B: Answer, listing facts, traces and stage timings
```

[Workspace handler](../src/app/api/workspace/%5B...path%5D/route.ts) dispatches a fixed set of operations. [Session signing](../src/lib/ui/session.ts) separates login and session purposes. The browser exchanges a five-minute terminal code for an eight-hour HttpOnly SameSite=Strict cookie. HTTPS enables Secure. The handler verifies mutation origins and supplies the backend bearer credential on the server. CLI and web start commands target a single private workspace.

[Search](../src/lib/retrieval/search.ts) validates inputs, embeds when needed, calls the candidate RPC, loads feedback for candidate IDs if memory is active, then calls [rankCandidates](../src/lib/ranking/fusion.ts). [Job tools](../src/lib/agents/job-tools.ts) freeze interpreted hard filters, track verified records, and reread details for comparisons. [persistentChat](../src/lib/memory/conversation.ts) loads recent history and applies server-owned preferences. The append RPC checks the expected last message so a concurrent turn cannot silently replace another.

## Failure boundaries

A failed embedding or SQL call propagates through the tool session. The HTTP adapter maps recognized failures to controlled messages. Request-local timers measure nested stages. Failed chat requests log only categories, status and durations. The agent's 45-second deadline also bounds downstream work. A provider failure cannot become a successful empty search.

Ingestion compares the complete publication ID set with tracked source IDs inside a board-scoped transaction. Selection caps only affect the rows normalized for insertion. An invalid board snapshot fails before mutation. The embedding worker validates dimensions, finiteness and magnitude and conditions writes on the job revision. A failed or obsolete generation cannot replace a valid vector. See the [ingestion guide](greenhouse.md) and [evaluation methodology](evaluation.md).