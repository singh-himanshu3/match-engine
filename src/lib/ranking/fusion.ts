import type { SearchRequest } from "../retrieval/request.ts";

type Method = "keyword" | "semantic";
export interface SearchJob {
  id: string; title: string; company: string; description: string; requiredSkills: string[];
  location: string; source?:string; canonicalUrl?:string|null; workMode: string|null; remoteCountries: string[]; currency: string | null;
  salaryMin: number | null; salaryMax: number | null; experienceMin: number | null; experienceMax: number | null;
  graduationYearMin: number | null; graduationYearMax: number | null; expiresAt: string | null; isSynthetic: boolean;
}
export interface Candidate { method: Method; job: SearchJob; relevance: number }

export const rankingWeights = { k: 60, keyword: 1, semantic: 1, role: 0.10, skills: 0.10 };
export interface RankingMemory {
  locations: string[]; modes: string[];
  votes: ReadonlyMap<string,"interested" | "not_interested">;
}
type Hit = { rank: number; relevance: number; contribution: number };
const compareIds = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const normalize = (s: string) => s.trim().toLowerCase();

export function rankCandidates(rows: Candidate[], preferences: SearchRequest["preferences"], limit: number, weights = rankingWeights, memory?: RankingMemory) {
  const merged = new Map<string, { job: SearchJob; keyword: Hit | null; semantic: Hit | null }>();
  for (const method of ["keyword", "semantic"] as const) {
    const ordered = rows.filter(r => r.method === method).sort((a, b) =>
      b.relevance - a.relevance || compareIds(a.job.id, b.job.id));
    let rank = 0;
    for (const { job, relevance } of ordered) {
      const entry = merged.get(job.id) ?? { job, keyword: null, semantic: null };
      if (entry[method]) continue;
      rank++;
      entry[method] = { rank, relevance, contribution: weights[method] / (weights.k + rank) };
      merged.set(job.id, entry);
    }
  }
  const skills = [...new Set(preferences.preferredSkills?.map(normalize))];
  const roles = preferences.preferredRoles?.map(normalize) ?? [];
  const results = Array.from(merged.values(), ({ job, keyword, semantic }) => {
    const titleWords = new Set(normalize(job.title).split(/[\s/-]+/));
    const roleMatch = roles.some(role => role.split(/[\s/-]+/).every(word => titleWords.has(word)));
    const jobSkills = new Set(job.requiredSkills.map(normalize));
    const skillCoverage = skills.length ? skills.filter(s => jobSkills.has(s)).length / skills.length : 0;
    const personalization = (weights.role * Number(roleMatch) + weights.skills * skillCoverage) / (weights.k + 1);
    const rrf = (keyword?.contribution ?? 0) + (semantic?.contribution ?? 0);
    const vote=memory?.votes.get(job.id);
    const feedback=(vote==="interested" ? 0.15 : vote==="not_interested" ? -0.15 : 0)/(weights.k+1);
    const location=memory?.locations.some(s=>normalize(job.location).includes(normalize(s))) ? 0.05/(weights.k+1) : 0;
    const workMode=job.workMode && memory?.modes.includes(job.workMode) ? 0.05/(weights.k+1) : 0;
    return { job, score: rrf + personalization + feedback + location + workMode,
      breakdown: { keyword, semantic, rrf, roleMatch, skillCoverage, personalization,
        ...(memory ? {memory:{ feedback, vote:vote ?? "neutral", location, workMode }} : {}) } };
  });
  return results.sort((a,b) => b.score - a.score || compareIds(a.job.id,b.job.id)).slice(0,limit);
}
