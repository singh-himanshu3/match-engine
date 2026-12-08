"use client";
import { useState, useEffect } from "react";
import {
  Bookmark,
  ArrowUpRight,
  MapPin,
  BriefcaseBusiness,
  ThumbsDown,
  Check,
  Info,
} from "lucide-react";
import type { SearchJob, rankCandidates } from "@/lib/ranking/fusion";
import { api, useAction } from "./workspace";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";
export type Hit = ReturnType<typeof rankCandidates>[number];
export type Votes = Record<string, string>;
export function useVotes() {
  const [v, V] = useState<Votes>({});
  useEffect(() => {
    let live = true;
    api<Votes>("votes")
      .then((v) => {
        if (live) V(v);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return [
    v,
    (id: string, value: string) => V((s) => ({ ...s, [id]: value })),
  ] as const;
}
function range(a: number | null, b: number | null) {
  if (a == null && b == null) return "";
  if (a == null) return "Up to " + b?.toLocaleString();
  if (b == null) return "From " + a.toLocaleString();
  return a === b
    ? a.toLocaleString()
    : a.toLocaleString() + "–" + b.toLocaleString();
}
export const initials = (company: string) =>
  company
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
export function Mark({ company }: { company: string }) {
  return (
    <span
      className={"companyMark tint" + (company.charCodeAt(0) % 4)}
      aria-hidden
    >
      {initials(company)}
    </span>
  );
}
export function Job({
  job: j,
  hit,
  feedback,
  reason,
  vote = "",
  onVote,
}: {
  job: SearchJob;
  hit?: Hit;
  feedback?: boolean;
  reason?: string;
  vote?: string;
  onVote?: (id: string, v: string) => void;
}) {
  const a = useAction();
  const salary = range(j.salaryMin, j.salaryMax),
    exp = range(j.experienceMin, j.experienceMax),
    grad = range(j.graduationYearMin, j.graduationYearMax);
  const update = (v: string) =>
    a.run(async () => {
      const preference = vote === v ? "neutral" : v;
      await api("feedback", "PUT", { jobId: j.id, preference });
      onVote?.(j.id, preference);
    });
  return (
    <article className="rolecard">
      <div className="rolehead">
        <Mark company={j.company} />
        <div>
          <small>
            {j.company}
            {j.isSynthetic ? " · Demo listing" : ""}
          </small>
          <h3>{j.title}</h3>
        </div>
        {feedback && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={
              vote === "interested"
                ? "Remove from interested jobs"
                : "Save to interested jobs"
            }
            aria-pressed={vote === "interested"}
            disabled={a.busy}
            onClick={() => update("interested")}
          >
            <Bookmark fill={vote === "interested" ? "currentColor" : "none"} />
          </Button>
        )}
      </div>
      <div className="rolemeta">
        <span>
          <MapPin />
          {j.location}
        </span>
        {j.workMode && <Badge variant="secondary">{j.workMode}</Badge>}
        {exp && (
          <span>
            <BriefcaseBusiness />
            {exp} years
          </span>
        )}
      </div>
      {salary && (
        <strong>
          {j.currency} {salary} / year
        </strong>
      )}
      {j.requiredSkills.length > 0 && (
        <div className="chips">
          {j.requiredSkills.map((s) => (
            <Badge key={s} variant="secondary">
              {s}
            </Badge>
          ))}
        </div>
      )}
      {reason && (
        <p className="reason">
          <Check size={14} />
          {reason}
        </p>
      )}
      <div className="rolefoot">
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm">
              <Info />
              Role details
            </Button>
          </PopoverTrigger>
          <PopoverContent>
            <h3>Published requirements</h3>
            <dl>
              {Object.entries({
                Compensation: salary ? j.currency + " " + salary : "Not stated",
                Experience: exp ? exp + " years" : "Not stated",
                "Graduation years": grad || "Not stated",
                Technologies: j.requiredSkills.join(", ") || "Not stated",
                "Work arrangement": j.workMode || "Not stated",
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </PopoverContent>
        </Popover>
        {feedback && (
          <Button
            variant="ghost"
            size="sm"
            disabled={a.busy}
            aria-pressed={vote === "not_interested"}
            onClick={() => update("not_interested")}
          >
            <ThumbsDown />
            Not interested
          </Button>
        )}
        {j.canonicalUrl && /^https?:\/\//i.test(j.canonicalUrl) && (
          <a href={j.canonicalUrl} target="_blank" rel="noreferrer">
            Apply <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      {hit && (
        <details>
          <summary>Ranking details · {hit.score.toFixed(5)}</summary>
          {(["keyword", "semantic"] as const).map((ch) => {
            const h = hit.breakdown[ch];
            return (
              <p key={ch}>
                {ch === "keyword" ? "Keyword relevance" : "Cosine similarity"} ·{" "}
                {h
                  ? h.relevance.toFixed(5) +
                    " · rank " +
                    h.rank +
                    " · RRF +" +
                    h.contribution.toFixed(5)
                  : "No channel hit"}
              </p>
            );
          })}
          <p>Personalization +{hit.breakdown.personalization.toFixed(5)}</p>
        </details>
      )}
      <p role="alert">{a.error}</p>
    </article>
  );
}
