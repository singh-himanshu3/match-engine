# Phase 7 evaluation

Run at the repository root with the same server-side Supabase and Gemini variables as search. No SQL changes. The scripts load `.env.local`, use read-only catalog operations and write timestamped JSON under `reports/`.

```powershell
npm.cmd run eval:retrieval
npm.cmd run eval:retrieval -- --cases audio,remotegrad
npm.cmd run eval:agent
npm.cmd run eval:agent -- --cases unknown-pay,follow-up
npm.cmd test
```

To estimate generation cost, set both `EVAL_INPUT_USD_PER_MILLION` and `EVAL_OUTPUT_USD_PER_MILLION` to the applicable rates. The simple estimate multiplies tokens by those rates. It excludes embedding, discounts and free allowances. Missing rates yield JSON null.

## Corpus and judgments

The benchmark uses stable source job IDs from the 32 synthetic seed records. Two listings have expired, leaving 30 eligible before query-specific constraints. The scorer resolves database UUIDs to seed IDs. It records the corpus UUIDs, revisions, hashes and expiries and refuses to score a different active roster or incomplete current embedding coverage. For a later rerun after expiry, prepare a separate seed database with matching relative expiry and fresh embeddings, or explicitly version and review new judgments. Do not change production listing dates for a benchmark.

There are 18 development and 10 held-out queries. Each defines the actual structured request, all eligible IDs, graded relevant IDs and a short rationale. Eligibility is independent of topical relevance. An eligible Rust engineer can be irrelevant to a search for refund reconciliation. Grades are 3 for a direct fit, 1 for adjacent or less preferred and 0 for unlisted IDs. The judgments were authored from the seed fields before seeing rankings and await independent human review. Retrieval evaluates structured inputs. The separate agent evaluation covers interpretation of natural language. No real jobs enter these comparisons.

## Scoring

Sort by production score, truncate to K in {1,3,5,10}, and count grades above zero as relevant. Each positive query gets equal weight in each reported group.

| Metric | Definition |
|---|---|
| Precision@K | Relevant returned in top K divided by K. Empty slots count as misses. |
| Recall@K | Relevant returned in top K divided by all labeled relevant for the query. |
| MRR@K | Mean reciprocal one-based position of the first relevant result within K. A miss scores zero. MRR@10 covers the entire recorded result list. |
| NDCG@K | Sum of (2^grade − 1) / log2(rank + 1), divided by the same sum for ideal descending grades through K. |
| Hard violation rate@K | Total returned IDs outside the query's independently labeled eligible set divided by total returned through K, pooled across queries. Null if none returned. |
| Zero-result correctness | Fraction of zero-relevance cases returning an empty list. All three such cases in v1 have no eligible listings. |
| Latency | Median averages the middle two observations for even N. p95 is the nearest-rank observation at ceil(.95 × N). |

The four relevance metrics exclude no-relevance queries. Empty responses to positive queries score zero. Failures and skips are separate from successful zero results. Inspect issues before comparing aggregate scores across runs, and compare only identical successful case sets. Few relevant jobs per query limit achievable precision at large K.

## Experiment and report contract

The runner calls the production candidate RPC separately for each method and uses the production ranking function. All methods share filters, preferences, limit and corpus. Semantic and hybrid reuse one real query vector per case. Component totals charge both methods the measured embedding time. DB time includes the Supabase round trip. Ranking is timed in-process. Totals omit HTTP routing. The compact experiment replays each hybrid channel's top 12 instead of 50 and changes RRF k from 60 to 20. Its DB timing is the original fetch. The preference experiment raises role and skill weights from .10 to .25. Edit the small configs array for other RRF, channel, pool and personalization values. Change one factor at a time for causal attribution.

Retrieval JSON includes the cases and corpus, configuration, ranked UUIDs/seed IDs, per-channel raw relevance, ranks and score contributions, per-query metrics in cutoffs order, grouping summaries and failed/skipped method runs. Agent JSON records prompts, requirements, selected seed IDs, rendered answers, tool traces, assertion outcomes, timings, token usage and optional cost. Unknown times, missing usage and empty denominators should remain missing in consumers. The runners stop new provider work after a quota failure and return a nonzero exit code for incomplete runs or failed assertions. No LLM judge is used.

## Observed run

| Baseline | Precision@5 | Recall@5 | MRR@5 | NDCG@5 | Component total ms, median / p95 |
|---|---:|---:|---:|---:|---:|
| Keyword | .296 | .833 | .920 | .913 | 300 / 358 |
| Semantic | .360 | .947 | .980 | .977 | 738 / 961 |
| Hybrid | .352 | .927 | 1.000 | .987 | 729 / 946 |

All methods passed the three zero-result cases with zero eligibility violations. Each method ran 28 queries. Embedding took 416 / 525 ms (median / p95 across 28). DB round trips took 300 / 358 ms for keyword, 312 / 437 for semantic and 314 / 427 for hybrid. Median ranking took under 0.1 ms for each. On the remote infrastructure query keyword missed all four labeled matches. On late boat telemetry both semantic and hybrid retrieved only one of two labeled jobs at five. The adjacent weather-station job is a good candidate for a second assessor.

Compact hybrid moved development NDCG@5 from .990 to .996 and held-out from .982 to .986. Higher preference weights produced no aggregate change at five. Keep production defaults pending more independent judgments, including a broader set of ambiguous and personalized requests.

All four live agent cases passed with gemini-3.1-flash-lite. A comparison preserved two salary currencies and graduation ranges. A salary detail turn reported the missing ceiling. A follow-up retained graduation year and soft Python preference while adding remote-only, yielding no jobs. The skills case returned two known Rust jobs with TypeScript as a preference. The suite used 4,807 input and 626 output tokens and executed four catalog tools. The present selection signal is excluded from catalog tool counts. The existing agent unit suite tests instruction-like job descriptions with a controlled model and asserts the hostile text is withheld. This does not measure attack resistance across arbitrary live model inputs.

Agent wall time was 8.12 / 47.75 s (median / p95, n=4). Subtracting measured catalog tool execution gives 7.54 / 46.62 s, including SDK, network and planning overhead. The harness calls the real agent directly with a 65-second observation window. The 47.75-second follow-up exceeded the HTTP handler's 45-second deadline. Investigate that path with repeated stage timings before changing timeouts. These sequential, small-sample timings cannot establish production tail latency. Expand to a separately judged, consistently embedded real-job subset before drawing real-catalog quality conclusions.

## Interview questions

1. **Why separate eligibility and relevance?** Eligibility determines which jobs may appear. Relevance orders the eligible jobs.
2. **Why use grades?** A direct fit deserves more credit than a tangential match. NDCG also rewards placing it earlier.
3. **What does MRR miss?** It sees only the first relevant hit. Recall detects missing alternatives.
4. **Why can precision be low with excellent ranking?** If only one job is relevant, maximum precision@5 is .2.
5. **How do you score empty searches?** Evaluate expected abstention separately. Missing all positives scores zero.
6. **Why use a common embedded corpus?** Coverage differences otherwise confound ranking quality.
7. **What does RRF k change?** Smaller values increase the relative influence of early channel ranks.
8. **Why hold out queries?** They check whether a configuration helps beyond its tuning cases. Repeated tuning on held-out data erodes that protection.
9. **How do you check grounding?** Compare returned identifiers and published facts against independent expected catalog records, including unknown bounds.
10. **What does p95 mean with four requests?** Nearest-rank p95 equals the slowest observed request. More representative samples are needed for a latency objective.

