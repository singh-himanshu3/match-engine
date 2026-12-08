"use client";
import { useEffect, useState } from "react";
import { api, Gate, Frame, useAction } from "@/components/workspace";
import { fieldLabels, Loading } from "@/components/product";
import type { Profile } from "@/lib/memory/preferences";
function Settings() {
  const [p, P] = useState<Profile>(),
    [status, S] = useState("");
  const a = useAction();
  useEffect(() => {
    api<{ profile: Profile }>("preferences")
      .then((r) => P(r.profile))
      .catch((e) => S(e.message));
  }, []);
  if (!p) return status ? <p role="alert">{status}</p> : <Loading />;
  return (
    <form
      onChange={() => S("")}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const patch = Object.fromEntries(
          Object.entries(p).map(([k, v]) => {
            const s = String(f.get(k) ?? "").trim();
            return [
              k,
              Array.isArray(v)
                ? s
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean)
                : !s
                  ? null
                  : k === "target_salary_currency"
                    ? s.toUpperCase()
                    : Number(s),
            ];
          }),
        );
        void a.run(async () => {
          const r = await api<{ profile: Profile }>(
            "preferences",
            "PATCH",
            patch,
          );
          P(r.profile);
          S("Preferences saved");
        });
      }}
    >
      <p>
        Use commas for lists. Clear a field to remove it. Set or clear both
        salary fields together.
      </p>
      {[
        [
          "Eligibility",
          "graduation_year",
          "experience_years",
          "target_salary_min",
          "target_salary_currency",
          "required_technologies",
          "excluded_technologies",
        ],
        [
          "What you prefer",
          "skills",
          "preferred_roles",
          "preferred_locations",
          "preferred_work_modes",
        ],
      ].map(([group, ...keys]) => (
        <section className="panel stack" key={group}>
          <h2>{group}</h2>
          <div className="fields">
            {keys.map((k) => (
              <label key={k}>
                {fieldLabels[k]}
                {k === "preferred_work_modes"
                  ? " (remote, hybrid, onsite)"
                  : ""}
                <input
                  name={k}
                  type={
                    [
                      "graduation_year",
                      "experience_years",
                      "target_salary_min",
                    ].includes(k)
                      ? "number"
                      : "text"
                  }
                  step={k === "experience_years" ? "0.1" : undefined}
                  defaultValue={String(p[k as keyof Profile] ?? "")}
                />
              </label>
            ))}
          </div>
        </section>
      ))}
      <div>
        <button className="primary" disabled={a.busy}>
          Save preferences
        </button>
      </div>
      <p role="status">{a.error || status}</p>
    </form>
  );
}
export default function Page() {
  return (
    <Frame
      cls="prefs"
      name="Preferences"
      sub="Set the requirements and preferences your career agent should remember."
    >
      <Gate>
        <Settings />
      </Gate>
    </Frame>
  );
}
