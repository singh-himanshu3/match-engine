# Job search

## Setup and endpoint

After the first two migrations, apply [20261206000300_job_search.sql](../supabase/migrations/20261206000300_job_search.sql) once in the project's SQL Editor. Run `npm.cmd run embeddings:generate` from the repository root. This verifies existing hash/model/configuration metadata and marks matching vectors current. The initial 32 vectors required no new Gemini generation. A job text edit immediately invalidates its vector for search. The CLI uses its existing revision check when refreshing or confirming a vector.

Start the application with `npm.cmd run dev`. Send JSON to `POST /api/search`. Blank queries and punctuation-only input return 400. A valid keyword query with no matching terms returns 200 with an empty list. Unavailable dependencies return 503. Keyword mode calls only Supabase. Semantic and hybrid modes also call Gemini.

Semantic and hybrid requests require the server bearer token in all environments. Run the examples in a trusted shell with the token configured. See [API access](chat.md).

Run these examples in PowerShell. The helper passes JSON through stdin so quoting is consistent on Windows.

```powershell
function Search-Jobs($body) {
  Invoke-RestMethod http://localhost:3000/api/search -Method Post -ContentType "application/json" -Headers @{Authorization="Bearer $env:MATCHENGINE_API_TOKEN"} -Body ($body | ConvertTo-Json -Depth 6)
}

Search-Jobs @{ query = 'Backend developer building scalable APIs'; mode = 'hybrid'; limit = 3 }
Search-Jobs @{ query = 'React and TypeScript frontend engineer'; mode = 'keyword'; limit = 3 }
Search-Jobs @{ query = 'Distributed systems and infrastructure'; mode = 'semantic'; limit = 3 }
Search-Jobs @{ query = 'Jobs for 2027 graduates'; filters = @{ graduationYear = 2027 }; limit = 3 }
Search-Jobs @{ query = 'Remote Node.js roles excluding Java'; filters = @{ workMode = 'remote'; requiredSkills = @('Node.js'); excludedSkills = @('Java') } }
Search-Jobs @{ query = 'frontend'; filters = @{ country = 'CA'; workMode = 'remote'; minSalary = 100000; currency = 'CAD'; requiredSkills = @('React') }; preferences = @{ preferredRoles = @('frontend'); preferredSkills = @('TypeScript') } }
```

Defaults are `mode: "hybrid"`, `limit: 10` and `candidatePool: 50` per channel. Maximums are 25 results and 100 candidates per channel. The pool must be at least the requested limit. Search text is limited to 500 characters. Use structured filters to enforce a condition mentioned in natural language.

## Eligibility

Both retrieval channels use the same eligible jobs within one database statement. Each channel sorts and limits candidates **after** filtering.

| Filter | Rule |
| --- | --- |
| Expiry | Exclude deadlines at or before database statement time. A null deadline means no stated deadline. Set `requireKnownExpiry: true` to require a future date. |
| `graduationYear`, `experienceYears` | The candidate's value must fall inside the inclusive published range. One published bound is sufficient for a one-sided range. A completely missing range fails a requested constraint. |
| `requiredSkills`, `excludedSkills` | All required skills must appear and no excluded skill may appear. Match complete names, ignoring case and surrounding whitespace. An empty skills list fails a nonempty strict skills filter. |
| `country` | Use a two-letter code. Fully remote jobs must explicitly list the country in their remote hiring countries. For hybrid and onsite jobs, require the country code at the end of the office location, e.g. `Pune, IN`. Unspecified regional eligibility fails the filter. |
| `location`, `workMode` | Location uses a case-insensitive literal substring. Work mode must match exactly. |
| `minSalary`, `currency` | Supply both. The published annual salary floor must reach the requested minimum in that currency. An unknown floor, an upper-bound-only offer, or a different currency fails. |

## Retrieval and scoring

The stored English `tsvector` gives titles and required skills weight A (1.0), and descriptions weight D (0.1). A GIN index supports matching. The same parser normalizes the query. Its surviving lexemes form an OR query so partial keyword matches remain candidates. `ts_rank` supplies raw keyword relevance. C++ and C# receive distinct lexemes.

Semantic retrieval uses the existing `RETRIEVAL_QUERY` embedding and exact pgvector cosine distance. Raw semantic relevance is `1 - cosine_distance`. Only current, non-null embeddings of the configured model and configuration qualify. The Phase 2 constraint enforces dimensions and unit length. There is no minimum similarity threshold. HNSW would speed top-k lookup on a larger corpus at the cost of memory, build time and approximate recall, particularly under selective filters.

The server merges by job ID and assigns one-based ranks within each channel. Source ties and final score ties use ascending job UUID. Each job contributes at most once per channel. [Ranking configuration](../src/lib/ranking/fusion.ts)

```text
rrf = Σ weight[channel] / (k + rank[channel]) for channels containing the job
preference = (roleWeight × roleMatch + skillWeight × skillCoverage) / (k + 1)
score = rrf + preference
```

Defaults are `k = 60`, both channel weights 1, and role and skill weights 0.10 each. Single-channel modes use the same formula over one list. Role match is 1 when all words of any preferred role appear in the job title, otherwise 0. Skill coverage is the fraction of unique preferred skills appearing in the required skills. Omitted preferences contribute zero. Preferences can reorder only the eligible candidate pool. Raw relevance, rank and contribution are returned per channel. An absent channel is null.

## Example response

This excerpt shows the scores from the last example on the original synthetic dataset. The API also returns job ID, description, location, skills, salary, eligibility and expiry.

```json
{
  "mode": "hybrid",
  "count": 1,
  "elapsedMs": 769,
  "results": [{
    "job": { "title": "Frontend Accessibility Engineer", "company": "Lantern Folio", "isSynthetic": true },
    "score": 0.036065573770491806,
    "breakdown": {
      "keyword": { "rank": 1, "relevance": 0.607927083969116, "contribution": 0.01639344262295082 },
      "semantic": { "rank": 1, "relevance": 0.634841366429171, "contribution": 0.01639344262295082 },
      "rrf": 0.03278688524590164, "roleMatch": true, "skillCoverage": 1,
      "personalization": 0.003278688524590164
    }
  }]
}
```

Run `npm.cmd test` for Node unit and HTTP-handler tests. Run [the database assertions](../tests/search.sql) in a disposable migrated database using its SQL Editor or `psql -v ON_ERROR_STOP=1 -f tests/search.sql` with that database selected. The SQL suite runs in a transaction and rolls back its fixtures.
