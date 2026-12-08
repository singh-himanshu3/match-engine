"use client";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api, Gate, Frame } from "./workspace";
import { Job, type Hit, useVotes } from "./job";
import type { SearchJob } from "@/lib/ranking/fusion";
import { Choice, SearchBox, Empty, Loading, describeFields } from "./product";
import { FilterDrawer, Chips, requestFields, type Filters } from "./filters";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import { Button } from "./ui/button";
type Result = {
  mode: string;
  results: Hit[];
  count: number;
  elapsedMs: number;
  error?: string;
};
type Spec = { query: string; filters: Filters; mode: string; dataset: string };
function Search({
  studio,
  initial,
  location,
  company,
}: {
  studio: boolean;
  initial: string;
  location: string;
  company: string;
}) {
  const [q, Q] = useState(initial),
    [mode, M] = useState("keyword"),
    [dataset, D] = useState("real"),
    [filters, F] = useState<Filters>(location ? { location } : {}),
    [open, O] = useState(false),
    [spec, S] = useState<Spec | null>(
      initial ? { query: initial, filters, mode, dataset } : null,
    ),
    [results, R] = useState<Result[]>([]),
    [jobs, J] = useState<SearchJob[]>([]),
    [busy, B] = useState(true),
    [error, E] = useState(""),
    [votes, V] = useVotes();
  useEffect(() => {
    const ctrl = new AbortController();
    async function read() {
      if (spec) {
        const rows: Result[] = [];
        for (const m of spec.mode === "compare"
          ? ["keyword", "semantic", "hybrid"]
          : [spec.mode]) {
          try {
            const r = await api<Result>(
              "search",
              "POST",
              {
                query: spec.query,
                mode: m,
                dataset: spec.dataset,
                ...requestFields(spec.filters),
              },
              ctrl.signal,
            );
            rows.push(r);
          } catch (e) {
            if (ctrl.signal.aborted) return;
            rows.push({
              mode: m,
              results: [],
              count: 0,
              elapsedMs: 0,
              error: e instanceof Error ? e.message : "Search failed",
            });
          }
          if (!ctrl.signal.aborted) R([...rows]);
        }
      } else if (!studio) {
        const params = new URLSearchParams();
        if (company) params.set("company", company);
        if (filters.location) params.set("location", filters.location);
        const j = await api<SearchJob[]>(
          "browse?" + params,
          undefined,
          undefined,
          ctrl.signal,
        );
        if (!ctrl.signal.aborted) J(j);
      }
    }
    read()
      .catch((e) => {
        if (!ctrl.signal.aborted) E(e.message);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) B(false);
      });
    return () => ctrl.abort();
  }, [spec, studio, company, filters.location]);
  function applyFilters(next: Filters) {
    F(next);
    if (q.trim()) {
      run(next);
      return;
    }
    S(null);
    R([]);
    E("");
    const refreshing =
      !studio && (spec !== null || next.location !== filters.location);
    if (refreshing) J([]);
    B(refreshing);
  }
  const browseLocation = filters.location ?? "";
  const awaitingQuery =
    !spec && Object.entries(filters).some(([key]) => key !== "location");
  function run(f = filters) {
    if (!q.trim()) return;
    B(true);
    E("");
    R([]);
    S({ query: q.trim(), mode, dataset, filters: f });
  }
  const draw = (j: SearchJob, hit?: Hit) => (
    <Job
      key={j.id}
      job={j}
      hit={studio ? hit : undefined}
      feedback={!studio}
      vote={votes[j.id]}
      onVote={V}
    />
  );
  return (
    <div className="stack">
      <form
        className="toolstrip"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <div className="toolbar">
          <SearchBox
            value={q}
            onChange={(e) => Q(e.target.value)}
            required
            maxLength={500}
            aria-label="Job search"
            placeholder="Job title, technology or keyword"
          />
          <FilterDrawer
            key={JSON.stringify(filters)}
            filters={filters}
            open={open}
            setOpen={O}
            apply={applyFilters}
          />
          <Button type="submit">
            {studio
              ? "Run search"
              : company
                ? "Search all companies"
                : "Search jobs"}
          </Button>
        </div>
        {studio && (
          <div className="row spread">
            <Tabs value={mode} onValueChange={M}>
              <TabsList aria-label="Retrieval mode">
                {["keyword", "semantic", "hybrid", "compare"].map((m) => (
                  <TabsTrigger key={m} value={m}>
                    {m}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Choice
              label="Dataset"
              value={dataset}
              items={["real", "synthetic"]}
              onChange={D}
            />
          </div>
        )}
      </form>
      <Chips filters={filters} apply={applyFilters} />
      {studio && dataset === "real" && mode !== "keyword" && (
        <p className="note">
          Semantic results require a current embedding.{" "}
          <Link href="/index-monitor">View catalog coverage</Link>.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <Loading />}
      {spec ? (
        <div className={spec.mode === "compare" ? "comparison" : "stack"}>
          {results.map((r) => (
            <section className="stack" key={r.mode}>
              <h2>
                {studio ? r.mode + " results" : "Search results"}{" "}
                <small>
                  {r.count} listings{studio ? " · " + r.elapsedMs + " ms" : ""}
                </small>
              </h2>
              {r.error ? (
                <p role="alert">
                  {studio
                    ? r.error
                    : "Search is unavailable. Please try again."}
                </p>
              ) : !r.count ? (
                <Empty
                  title="No matching openings"
                  detail={
                    "No listings matched “" +
                    spec.query +
                    "”" +
                    (describeFields(spec.filters).length
                      ? " with " + describeFields(spec.filters).join(", ")
                      : "") +
                    ". Listings must satisfy every hard requirement."
                  }
                >
                  <Button variant="outline" onClick={() => O(true)}>
                    Edit filters
                  </Button>
                </Empty>
              ) : (
                <div className={spec.mode === "compare" ? "stack" : "jobgrid"}>
                  {r.results.map((h) => draw(h.job, h))}
                </div>
              )}
            </section>
          ))}
        </div>
      ) : (
        !busy &&
        (awaitingQuery ? (
          <Empty
            title="Enter a role or skill"
            detail="Your filters are ready. Enter a search term to find openings that meet these requirements."
          />
        ) : studio ? (
          <Empty
            title="Run your first search"
            detail="Choose a retrieval method and enter a query to inspect the ranked results."
          />
        ) : (
          <>
            <h2>
              {company
                ? "Openings at " + company
                : browseLocation
                  ? "Openings in " + browseLocation
                  : "Recently published"}{" "}
              <small>{jobs.length} openings</small>
            </h2>
            <div className="jobgrid">{jobs.map((j) => draw(j))}</div>
            {!jobs.length && !error && (
              <Empty
                title="No active openings here"
                detail="Browse the full catalog or try a different search."
              >
                <Link href="/discover">Browse jobs</Link>
              </Empty>
            )}
          </>
        ))
      )}
    </div>
  );
}
function Linked({ studio }: { studio: boolean }) {
  const p = useSearchParams();
  return (
    <Search
      key={p.toString()}
      studio={studio}
      initial={p.get("q") ?? ""}
      company={p.get("company") ?? ""}
      location={p.get("location") ?? ""}
    />
  );
}
export function SearchWorkspace({ studio = false }: { studio?: boolean }) {
  return (
    <Frame
      name={studio ? "Search Playground" : "Discover jobs"}
      sub={
        studio
          ? "Experiment with retrieval methods and inspect their ranked results."
          : "Explore active engineering roles and keep the ones you like."
      }
      cls={studio ? "studioSearch" : "discover"}
    >
      <Gate>
        <Suspense fallback={<Loading />}>
          <Linked studio={studio} />
        </Suspense>
      </Gate>
    </Frame>
  );
}
