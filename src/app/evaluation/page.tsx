import retrieval from "../../../reports/retrieval-2026-12-07T07-57-57-719Z.json";
import agent from "../../../reports/agent-2026-12-07T07-59-20-314Z.json";
import { Lab } from "./view";
export default function Page() {
  return (
    <Lab
      summaries={retrieval.summaries}
      configs={retrieval.configs}
      rows={retrieval.outcomes
        .filter((r) => r.config === "baseline")
        .map((r) => ({
          id: r.id,
          query: retrieval.cases.find((c) => c.id === r.id)!.query,
          mode: r.mode,
          split: r.split,
          metrics: r.metrics,
          expected: Object.entries(
            retrieval.cases.find((c) => c.id === r.id)!.grades,
          )
            .filter(([, grade]) => typeof grade === "number" && grade > 0)
            .map(([ref]) => ref),
          refs: r.results.map((h) => h.ref),
        }))}
      agent={agent.rows.map((r) => ({
        id: r.id,
        status: r.status,
        ms: r.elapsedMs,
        input: r.usage.inputTokens,
        output: r.usage.outputTokens,
      }))}
      issues={retrieval.issues.length}
    />
  );
}
