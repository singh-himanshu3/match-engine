import "server-only";
import {EmbeddingFailure,RetrievalFailure,classified} from "../agents/failures.ts";
import {clock,timed} from "../agents/timing.ts";
import {readJson,memoryFailure,privateAccess} from "../memory/http.ts";
import { DOCUMENT_CONFIG, MODEL, embedSearchQuery } from "../ai/embeddings.ts";
import { createServerSupabase } from "../db/server.ts";
import { rankCandidates, rankingWeights, type Candidate, type RankingMemory } from "../ranking/fusion.ts";
import { searchRequest, type SearchRequest } from "./request.ts";

export async function retrieve(request: SearchRequest, vector: number[] | null, signal?: AbortSignal) {
  const { data, error } = await createServerSupabase().rpc("search_job_candidates", {
    p_query: request.query, p_mode: request.mode, p_filters: {...request.filters,dataset:request.dataset ?? "real"}, p_pool: request.candidatePool,
    p_embedding: vector ? JSON.stringify(vector) : null, p_model: MODEL, p_config: DOCUMENT_CONFIG,
  }).abortSignal(AbortSignal.any([AbortSignal.timeout(10_000), ...(signal ? [signal] : [])])).returns<Candidate[]>();
  if (error || !Array.isArray(data)) throw new RetrievalFailure("Retrieval failed");
  return data;
}



export async function searchJobs(input: SearchRequest, dependencies = { embedSearchQuery, retrieve }, signal?: AbortSignal,
  memory?: Omit<RankingMemory,"votes"> & {feedbackFor:(ids:string[])=>Promise<RankingMemory["votes"]>}) {
  let vector: number[] | null = null;
  if (input.mode !== "keyword") {
    try {
      vector = await timed("embedding",()=>dependencies.embedSearchQuery(input.query,signal));
    } catch (cause) {
      throw new EmbeddingFailure("Embedding failed",{cause});
    }
  }
  const rows=await timed("database",()=>dependencies.retrieve(input,vector,signal));
  const votes=memory && await memory.feedbackFor([...new Set(rows.map(r=>r.job.id))]);
  const stop=clock("ranking");
  try{return rankCandidates(rows,input.preferences,input.limit,rankingWeights,memory && votes ? {...memory,votes} : undefined);}finally{stop()}
}

export async function handleSearch(request: Request, dependencies = { embedSearchQuery, retrieve }, permitted = privateAccess) {
  const start = performance.now();
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    return memoryFailure(error);
  }
  const parsed = searchRequest.safeParse(body);
  if (!parsed.success) {
    return json({ error: "Invalid search request", issues: parsed.error.issues.map(i => ({ path: i.path, code: i.code })) }, 400);
  }
  const input = parsed.data;
  if (input.mode !== "keyword" && !permitted(request)) return json({ error: "Authorization required" }, 401);
  try {
    const results = await searchJobs(input, dependencies, request.signal);
    return json({ mode: input.mode, count: results.length, elapsedMs: Math.round(performance.now() - start), results });
  } catch (error) {
    const failure=classified(error);
    return json({error:failure?.error??"Job search unavailable"},failure?.status??503);
  }
}
