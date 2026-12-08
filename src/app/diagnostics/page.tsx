"use client";
import { Frame, Gate } from "@/components/workspace";
import { lastDiagnostic } from "@/components/diagnostic-data";
import { Empty } from "@/components/product";
import Link from "next/link";
function Diagnostic() {
  const d = lastDiagnostic();
  if (!d)
    return (
      <Empty
        title="No execution captured"
        detail="Complete a career-agent turn in this tab, then return here to inspect the timings."
      >
        <Link className="button" href="/agent">
          Open career agent
        </Link>
      </Empty>
    );
  return (
    <div className="stack">
      <div className="snapshot">
        {[
          [d.elapsedMs + " ms", "Elapsed"],
          [d.steps, "Generation steps"],
          [d.usage?.totalTokens ?? "Unreported", "Total tokens"],
        ].map(([v, s]) => (
          <div key={s}>
            <div>
              <small>{s}</small>
              <strong>{v}</strong>
            </div>
          </div>
        ))}
      </div>
      <section className="module">
        <h2>Tool execution</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {["Tool", "Status", "Records", "Duration"].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.tools.map((t, i) => (
                <tr key={i}>
                  <td>{t.name}</td>
                  <td>{t.status}</td>
                  <td>{t.count}</td>
                  <td>{t.durationMs ?? "—"} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="module">
        <h2>Stage timings</h2>
        <dl>
          {Object.entries(d.timings ?? {}).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v.toFixed(1)} ms</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
export default function Page() {
  return (
    <Frame
      name="Execution diagnostics"
      sub="Tool activity and stage timings from the latest turn in this tab."
      cls="diagnostics"
    >
      <Gate>
        <Diagnostic />
      </Gate>
    </Frame>
  );
}
