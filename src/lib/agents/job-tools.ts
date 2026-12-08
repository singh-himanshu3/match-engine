import {clock} from "./timing.ts";
import { tool } from "ai";
import { readJobs, type JobDetails } from "../db/job-details.ts";
import type { SearchJob } from "../ranking/fusion.ts";
import { searchJobs } from "../retrieval/search.ts";
import { searchArgs, detailsArgs, compareArgs, presentArgs, type Plan } from "./contracts.ts";

export const active = (job: SearchJob) => job.expiresAt === null || Date.parse(job.expiresAt) > Date.now();
export function facts(job: SearchJob) {
  return {
    id: job.id, title: job.title, company: job.company, isSynthetic: job.isSynthetic,
    salaryMin: job.salaryMin, salaryMax: job.salaryMax, currency: job.currency,
    experienceMin: job.experienceMin, experienceMax: job.experienceMax,
    graduationYearMin: job.graduationYearMin, graduationYearMax: job.graduationYearMax,
    workMode: job.workMode, location: job.location, remoteCountries: job.remoteCountries,
    requiredSkills: job.requiredSkills, expiresAt: job.expiresAt,
  };
}
export function compareFacts(jobs: SearchJob[]) {
  const commonSkills = jobs[0]?.requiredSkills.filter(skill =>
    jobs.every(job => job.requiredSkills.some(s => s.toLowerCase() === skill.toLowerCase()))) ?? [];
  return { listings: jobs.map(facts), commonSkills,
    sameCurrency: jobs.length >= 2 && !!jobs[0].currency && jobs.every(job => job.currency === jobs[0].currency) };
}

type ToolName = "searchJobs" | "getJobDetails" | "compareJobs";
type Event = { name: ToolName; durationMs: number; count: number; status: "ok" | "failed" | "cached" };
type RankedJob = Awaited<ReturnType<typeof searchJobs>>[number];
export function createJobTools(plan: Plan, references: string, signal: AbortSignal,
  db = { search: searchJobs, details: readJobs },dataset:"real"|"synthetic"="real") {
  const trace: Event[] = [];
  const verified = new Map<string, SearchJob | JobDetails>();
  const ranked = new Map<string, RankedJob>();
  const cache = new Map<string, { value: unknown; count: number }>();
  let searched = false;
  let failure:unknown;
  let comparison: ReturnType<typeof compareFacts> | null = null;
  let lookupStatus: "available" | "expired" | "not_found" = "not_found";
  let detailId: string | undefined;

  async function run<T>(name: ToolName, key: string, work: () => Promise<{ value: T; count: number }>): Promise<T> {
    signal.throwIfAborted();
    if (trace.length >= 6) throw new Error("Tool budget exhausted");
    const start = performance.now();
    const stop=clock("tools");
    const event: Event = { name, durationMs: 0, count: 0, status: "failed" };
    trace.push(event);
    try {
      const prior = cache.get(key);
      if (prior) {
        Object.assign(event, { count: prior.count, status: "cached" });
        return prior.value as T;
      }
      const result = await work();
      cache.set(key,result);
      Object.assign(event, { count: result.count, status: "ok" });
      return result.value;
    } catch(error){ failure=error;throw error; } finally {
      stop();
      event.durationMs = Math.round(performance.now() - start);
    }
  }
  // With eligibility constraints, Phase 3 must admit every exposed candidate.
  const allowed = (id: string) => ranked.has(id) ||
    (!searched && !Object.keys(plan.filters).length && references.toLowerCase().includes(id.toLowerCase()));
  function stillEligible(job: SearchJob) {
    const previous = ranked.get(job.id);
    // A concurrent edit can change eligibility between search and detail lookup.
    return active(job) && (!previous || JSON.stringify(facts(previous.job)) === JSON.stringify(facts(job)));
  }
  const tools = {
    searchJobs: tool({
      description: "Find active listings using natural-language role text, search mode, filters, preferences and limit (1–8). The server enforces the interpreted user constraints. Use before inspecting or comparing matches.",
      inputSchema: searchArgs,
      execute: async args => {
        // Freeze eligibility and preferences from the user-only interpretation for this turn.
        const input = { ...args, dataset, filters: plan.filters, preferences: plan.preferences };
        return run("searchJobs", "search:" + JSON.stringify(input), async () => {
          if (searched) throw new Error("A second search would change the candidate set");
          searched = true;
          const rows = await db.search(input, undefined, signal);
          for (const row of rows) {
            if (active(row.job)) { ranked.set(row.job.id,row); verified.set(row.job.id,row.job); }
          }
          const value = Array.from(ranked.values(), r => ({ ...facts(r.job), score: r.score,
            keywordRank: r.breakdown.keyword?.rank ?? null, semanticRank: r.breakdown.semantic?.rank ?? null }));
          return { value, count: value.length };
        });
      },
    }),
    getJobDetails: tool({
      description: "Fetch one exact listing by its UUID. Use for factual salary or eligibility questions. A null field is unpublished. Expired or missing IDs have no current listing.",
      inputSchema: detailsArgs,
      execute: ({ id }) => run("getJobDetails","details:" + id,async () => {
        const [job] = allowed(id) ? await db.details([id],signal,dataset) : [];
        lookupStatus = !job ? "not_found" : !active(job) ? "expired" : stillEligible(job) ? "available" : "not_found";
        detailId = id;
        if (job && lookupStatus === "available") verified.set(id,job);
        else verified.delete(id);
        return { count: lookupStatus === "available" ? 1 : 0,
          value: { status: lookupStatus, job: job && lookupStatus === "available" ? job : null } };
      }),
      // The application retains the complete record. Free-text descriptions and URLs
      // do not enter the model context and cannot become instructions in its next turn.
      toModelOutput: ({ output }) => ({ type: "text", value: JSON.stringify({
        status: output.status, job: output.job ? facts(output.job) : null,
      }) }),
    }),
    compareJobs: tool({
      description: "Compare two to five distinct current job UUIDs side by side. Use the actual IDs from search or the request. Keep each salary in its own currency.",
      inputSchema: compareArgs,
      execute: ({ ids }) => run("compareJobs","compare:" + ids.join(","), async () => {
        const rows = await db.details(ids.filter(allowed),signal,dataset);
        const jobs = ids.flatMap(id => rows.filter(j => j.id === id && stillEligible(j)));
        for (const id of ids) if (!jobs.some(j => j.id === id)) verified.delete(id);
        for (const job of jobs) verified.set(job.id,job);
        comparison = compareFacts(jobs);
        return { value: { ...comparison, unavailableIds: ids.filter(id => !jobs.some(job => job.id === id)) }, count: jobs.length };
      }),
    }),
    present: tool({
      description: "Finish this turn. Select only suitable verified UUIDs from this turn in display order. For zero matches or unavailable listings pass an empty array. The server renders the verified facts.",
      inputSchema: presentArgs,
    }),
  };
  return { tools, trace, verified, ranked, get failure(){return failure}, get searched() { return searched; }, get comparison() { return comparison; },
    get detailId() { return detailId; }, get lookupStatus() { return lookupStatus; } };
}
export type JobSession = ReturnType<typeof createJobTools>;
