import { DOCUMENT_CONFIG, MODEL, vectorMagnitude } from "../ai/embeddings.ts";
import { contentHash, jobText, type JobTextFields } from "./job-text.ts";

export interface EmbeddingJob extends JobTextFields {
  id: string;
  embedding_revision: number;
  embedding_content_hash: string | null;
  embedding_model: string | null;
  embedding_config: string | null;
}

export async function processJob(
  job: EmbeddingJob,
  embed: (text: string) => Promise<number[]>,
  save: (job: EmbeddingJob, vector: number[], hash: string) => Promise<void>,
) {
  const text = jobText(job);
  const hash = contentHash(text);
  // The database enforces complete metadata and a unit vector together.
  if (job.embedding_model === MODEL && job.embedding_config === DOCUMENT_CONFIG &&
      job.embedding_content_hash === hash) {
    return "skipped";
  }
  const vector = await embed(text);
  if (Math.abs(vectorMagnitude(vector) - 1) >= 0.0001) {
    throw new RangeError("Embedding must be unit length");
  }
  await save(job, vector, hash);
  return "generated";
}
