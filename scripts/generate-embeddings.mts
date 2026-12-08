import { APICallError, RetryError } from "ai";
import { DOCUMENT_CONFIG, MODEL, embedDocument } from "../src/lib/ai/embeddings.ts";
import { createServerSupabase } from "../src/lib/db/server.ts";
import { processJob, type EmbeddingJob } from "../src/lib/ingestion/process-job.ts";

import { parseArgs } from "node:util";
const {values}=parseArgs({options:{limit:{type:"string",default:"50"},dataset:{type:"string",default:"real"}}});
const budget=Number(values.limit);
if(!Number.isSafeInteger(budget)||budget<1||!["synthetic","real"].includes(values.dataset!)) throw Error("Invalid embedding options");
let quotaLimited=false;
const started = performance.now();
const totals = { processed: 0, generated: 0, skipped: 0, failed: 0 };
const pageSize = 50;
const concurrency = 2;

class IngestionError extends Error {}

function dbError(operation: string, code: string) {
  const identifier = /^[A-Z0-9]{4,12}$/.test(code) ? code : "connection error";
  return new IngestionError(`Supabase ${operation} failed (${identifier})`);
}

function describe(error: unknown): string {
  if (RetryError.isInstance(error)) return describe(error.lastError);
  if (APICallError.isInstance(error)) return `Gemini request failed (HTTP ${error.statusCode ?? "unknown"})`;
  if (error instanceof IngestionError || error instanceof RangeError) return error.message;
  return error instanceof Error ? error.name : "Unknown failure";
}

async function generate() {
  const db = createServerSupabase();
  async function save(job: EmbeddingJob, vector: number[], hash: string) {
    const { data, error } = await db.from("jobs").update({
      embedding: JSON.stringify(vector),
      embedding_model: MODEL,
      embedding_config: DOCUMENT_CONFIG,
      embedding_current: true,
      embedding_content_hash: hash,
      embedding_generated_at: new Date().toISOString(),
    }).eq("id", job.id).eq("embedding_revision", job.embedding_revision)
      .select("id").abortSignal(AbortSignal.timeout(15_000)).maybeSingle();
    if (error) throw dbError("update", error.code);
    if (!data) throw new IngestionError("Job changed during generation. Rerun to reconcile.");
  }

  let cursor: string | undefined;
  while (true) {
    let query = db.from("jobs")
      .select("id,title,company,description,required_skills,embedding_revision,embedding_model,embedding_config,embedding_content_hash,embedding_current")
      .eq("active",true).eq("is_synthetic",values.dataset==="synthetic")
      .or("expires_at.is.null,expires_at.gt."+new Date().toISOString()).order("id").limit(pageSize);
    if (cursor) query = query.gt("id", cursor);
    const { data: jobs, error } = await query.abortSignal(AbortSignal.timeout(15_000)).returns<(EmbeddingJob & { embedding_current: boolean })[]>();
    if (error) throw dbError("read", error.code);
    if (!jobs.length) break;
    for (let i = 0; i < jobs.length;) {
      const remaining=budget-totals.generated-totals.failed;
      if(remaining<=0||quotaLimited)return;
      const batch=jobs.slice(i,i+Math.min(concurrency,remaining));
      i+=batch.length;
      await Promise.all(batch.map(async (job) => {
        totals.processed++;
        try {
          const result = await processJob(job, embedDocument, save);
          if (result === "skipped" && !job.embedding_current) {
            // processJob verified the current text hash, model and configuration.
            const { data, error } = await db.from("jobs").update({ embedding_current: true })
              .eq("id", job.id).eq("embedding_revision", job.embedding_revision)
              .select("id").abortSignal(AbortSignal.timeout(15_000)).maybeSingle();
            if (error) throw dbError("freshness check", error.code);
            if (!data) throw new IngestionError("Job changed during hash verification. Rerun to reconcile.");
          }
          totals[result]++;
        } catch (error) {
          totals.failed++;
          if(describe(error).includes("429"))quotaLimited=true;
          console.error(`Job ${job.id}: ${describe(error)}`);
        }
      }));
    }
    cursor = jobs[jobs.length - 1].id;
  }
}

try {
  await generate();
  if (totals.failed) process.exitCode = 1;
} catch (error) {
  console.error(describe(error));
  process.exitCode = 1;
} finally {
  console.log(JSON.stringify({ ...totals, elapsedSeconds: (performance.now() - started) / 1000 }));
}
