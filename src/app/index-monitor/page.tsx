"use client";
import { useEffect, useState } from "react";
import { api, Frame, Gate } from "@/components/workspace";
import { Coverage } from "@/components/charts";
import { Loading } from "@/components/product";
const metadata: Record<string, string> = {
  salary: "Minimum salary",
  experience: "Minimum experience",
  workMode: "Work arrangement",
  skills: "Required skills",
};
type Stats = {
  active: number;
  pending: number;
  synthetic: number;
  current: number;
  sources: { board: string; company: string; count: number }[];
  seen: string | null;
  missing: Record<string, number>;
};
function Monitor() {
  const [v, V] = useState<Stats>(),
    [error, E] = useState("");
  useEffect(() => {
    api<Stats>("index")
      .then(V)
      .catch((e) => E(e.message));
  }, []);
  if (!v) return error ? <p role="alert">{error}</p> : <Loading />;
  return (
    <div className="stack indexgrid">
      <div className="fields">
        {Object.entries({
          "Active real jobs": v.active,
          "Current embeddings": v.current,
          "Pending or stale": v.pending,
          "Synthetic fixtures": v.synthetic,
        }).map(([label, n]) => (
          <section className="panel" key={label}>
            <small>{label}</small>
            <strong className="metricValue">{n}</strong>
          </section>
        ))}
      </div>
      <section>
        <h2>Company sources</h2>
        <p>
          Latest source observation ·{" "}
          {v.seen ? new Date(v.seen).toLocaleString() : "Unavailable"}
        </p>
        <table>
          <thead>
            <tr>
              <th>Company</th>
              <th>Greenhouse board</th>
              <th>Active jobs</th>
            </tr>
          </thead>
          <tbody>
            {v.sources.map((s) => (
              <tr key={s.board}>
                <td>{s.company}</td>
                <td>{s.board}</td>
                <td>
                  <span className="countbar">
                    <i
                      style={{
                        width:
                          (s.count /
                            Math.max(1, ...v.sources.map((j) => j.count))) *
                            100 +
                          "%",
                      }}
                    />
                  </span>
                  {s.count}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <div className="coverageSummary">
          <Coverage current={v.current} total={v.active} />
          <div>
            <h2>Embedding coverage</h2>
            <small>
              {v.current} of {v.active} active openings are current
            </small>
          </div>
        </div>
        <h2>Missing metadata</h2>
        {Object.entries(v.missing).map(([k, n]) => (
          <p key={k}>
            {metadata[k]} · {n} of {v.active} active listings
            <progress value={n} max={v.active} aria-label={k + " missing"} />
          </p>
        ))}
      </section>
    </div>
  );
}
export default function Page() {
  return (
    <Frame
      cls="monitor"
      name="Index monitor"
      sub="Live coverage and source health for the searchable catalog."
    >
      <Gate>
        <Monitor />
      </Gate>
    </Frame>
  );
}
