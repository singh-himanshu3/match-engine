"use client";
import { useState } from "react";
import { QualityChart } from "@/components/charts";
import { Choice, Hint } from "@/components/product";
import { Button } from "@/components/ui/button";
import { Table } from "@/components/ui/table";
import { Frame } from "@/components/workspace";
type Summary = {
  mode: string;
  config: string;
  group: string;
  at: Record<
    string,
    {
      precision: number | null;
      recall: number | null;
      mrr: number | null;
      ndcg: number | null;
      violationRate: number | null;
      zeroAccuracy: number | null;
    }
  >;
  componentTotalMs: { median: number | null; p95: number | null };
};
const fmt = (n: number | null) => (n == null ? "—" : n.toFixed(3));
export function Lab({
  summaries,
  configs,
  rows,
  agent,
  issues,
}: {
  summaries: Summary[];
  configs: { name: string; pool: number; weights: object }[];
  rows: {
    id: string;
    query: string;
    mode: string;
    split: string;
    metrics: { ndcg: number | null; recall: number | null }[];
    refs: string[];
    expected: string[];
  }[];
  agent: {
    id: string;
    status: string;
    ms: number;
    input: number;
    output: number;
  }[];
  issues: number;
}) {
  const [k, K] = useState("5"),
    [group, G] = useState("all"),
    [cfg, C] = useState("baseline"),
    [missesOnly, setMissesOnly] = useState(false);
  const outcomes = rows.filter(
    (r) =>
      (group === "all" || r.split === group) &&
      (!missesOnly ||
        (r.expected.length
          ? r.expected.some((id) => !r.refs.slice(0, Number(k)).includes(id))
          : r.refs.length > 0)),
  );
  return (
    <Frame
      cls="evaluation"
      name="Evaluation lab"
      sub="Saved benchmark · Synthetic v1"
    >
      <div className="stack">
        <div className="benchtools">
          <label>
            Rank cutoff
            <Choice
              label="Rank cutoff"
              value={k}
              onChange={K}
              items={["1", "3", "5", "10"]}
            />
          </label>
          <label>
            Query split
            <Choice
              label="Query split"
              value={group}
              onChange={G}
              items={["all", "development", "held-out"]}
            />
          </label>
          <label>
            Hybrid configuration
            <Choice
              label="Hybrid configuration"
              value={cfg}
              onChange={C}
              items={configs.map((c) => c.name)}
            />
          </label>
          <Button
            variant="outline"
            onClick={() => {
              const data = {
                k,
                group,
                cfg,
                summaries,
                configs,
                rows,
                agent,
                issues,
              };
              const url = URL.createObjectURL(
                new Blob([JSON.stringify(data, null, 2)], {
                  type: "application/json",
                }),
              );
              const a = document.createElement("a");
              a.href = url;
              a.download = "matchengine-evaluation.json";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            Export results
          </Button>
        </div>
        <div className="snapshot">
          {(["mrr", "ndcg", "recall"] as const).map((m) => (
            <div key={m}>
              <div>
                <small>
                  Hybrid {m.toUpperCase()}@{k}{" "}
                  <Hint
                    label={"Explain " + m}
                    text={
                      {
                        mrr: "Reciprocal rank of the first relevant result, averaged across queries.",
                        ndcg: "Graded relevance with a discount for lower positions, normalized by the ideal ranking.",
                        recall:
                          "Fraction of labeled relevant jobs returned within the cutoff.",
                      }[m]
                    }
                  />
                </small>
                <strong>
                  {fmt(
                    summaries.find(
                      (s) =>
                        s.mode === "hybrid" &&
                        s.group === group &&
                        s.config === cfg,
                    )?.at[k][m] ?? null,
                  )}
                </strong>
              </div>
            </div>
          ))}
        </div>
        <section className="panel stack">
          <h2>Ranking quality at {k}</h2>
          <QualityChart
            bars
            rows={(["precision", "recall", "mrr", "ndcg"] as const).map(
              (metric) => {
                const value = (mode: string) =>
                  summaries.find(
                    (s) =>
                      s.group === group &&
                      s.mode === mode &&
                      s.config === (mode === "hybrid" ? cfg : "baseline"),
                  )?.at[k][metric] ?? null;
                return {
                  name: {
                    precision: "Precision",
                    recall: "Recall",
                    mrr: "MRR",
                    ndcg: "NDCG",
                  }[metric],
                  Keyword: value("keyword"),
                  Semantic: value("semantic"),
                  Hybrid: value("hybrid"),
                };
              },
            )}
          />
        </section>
        <div className="scroll">
          <Table>
            <caption>Retrieval quality at {k}</caption>
            <thead>
              <tr>
                {[
                  "Method",
                  "Precision",
                  "Recall",
                  "MRR",
                  "NDCG",
                  "Violation rate",
                  "Zero accuracy",
                  "Median / p95 ms",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summaries
                .filter(
                  (s) =>
                    s.group === group &&
                    s.config === (s.mode === "hybrid" ? cfg : "baseline"),
                )
                .map((s) => (
                  <tr key={s.mode}>
                    <th>{s.mode}</th>
                    {Object.values(s.at[k]).length > 0 &&
                      (
                        [
                          "precision",
                          "recall",
                          "mrr",
                          "ndcg",
                          "violationRate",
                          "zeroAccuracy",
                        ] as const
                      ).map((f) => <td key={f}>{fmt(s.at[k][f])}</td>)}
                    <td>
                      {Math.round(s.componentTotalMs.median ?? 0)} /{" "}
                      {Math.round(s.componentTotalMs.p95 ?? 0)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </Table>
        </div>
        <details>
          <summary>Configuration details</summary>
          <dl>
            {Object.entries({
              candidatePool: configs.find((c) => c.name === cfg)?.pool,
              ...configs.find((c) => c.name === cfg)?.weights,
            }).map(([k, v]) => (
              <div key={k}>
                <dt>
                  {k === "candidatePool"
                    ? "Candidate pool"
                    : k === "k"
                      ? "RRF constant"
                      : k + " weight"}
                </dt>
                <dd>{String(v)}</dd>
              </div>
            ))}
          </dl>
        </details>
        <section>
          <h2>Agent verification</h2>
          <p className="note">
            The follow-up passed content checks but exceeded the 45-second
            production deadline.
          </p>
          <div className="scroll">
            <Table>
              <thead>
                <tr>
                  {[
                    "Case",
                    "Content",
                    "Seconds",
                    "Input tokens",
                    "Output tokens",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {agent.map((a) => (
                  <tr key={a.id}>
                    <td>{a.id}</td>
                    <td>{a.status}</td>
                    <td>{(a.ms / 1000).toFixed(2)}</td>
                    <td>{a.input}</td>
                    <td>{a.output}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </section>
        <section className="module">
          <h2>Agent resource use</h2>
          <div className="usageplots">
            {agent.map((a) => (
              <div key={a.id}>
                <b>{a.id}</b>
                <div>
                  <span>Elapsed time</span>
                  <progress
                    value={a.ms}
                    max={Math.max(...agent.map((x) => x.ms))}
                  />
                  <small>{(a.ms / 1000).toFixed(2)} s</small>
                </div>
                <div>
                  <span>Total tokens</span>
                  <progress
                    value={a.input + a.output}
                    max={Math.max(...agent.map((x) => x.input + x.output))}
                  />
                  <small>{a.input + a.output}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
        <details>
          <summary>
            Baseline per-query outcomes · {issues} execution issues
          </summary>
          <label className="check">
            <input
              type="checkbox"
              checked={missesOnly}
              onChange={(e) => setMissesOnly(e.target.checked)}
            />
            Only queries with missed relevant or unexpected results
          </label>
          {!outcomes.length && (
            <p>No failures at this cutoff for the selected split.</p>
          )}
          {outcomes.map((r) => (
            <p key={r.id + r.mode}>
              <b>{r.query}</b> · {r.mode} · NDCG{" "}
              {fmt(r.metrics[["1", "3", "5", "10"].indexOf(k)].ndcg)}
              <br />
              Returned: {r.refs.slice(0, Number(k)).join(", ") || "None"}
              <br />
              Missed relevant listings:{" "}
              {r.expected
                .filter((id) => !r.refs.slice(0, Number(k)).includes(id))
                .join(", ") || "None"}
            </p>
          ))}
        </details>
        <p>
          28 provisional judgments cover 30 active synthetic listings. Two seed
          listings had expired. Four agent requests provide a small latency
          sample. Real-job quality requires independent evaluation.
        </p>
      </div>
    </Frame>
  );
}
