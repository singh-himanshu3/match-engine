import "server-only";
import { google } from "@ai-sdk/google";
import { embed } from "ai";

export const MODEL = "gemini-embedding-001";
export const DIMENSIONS = 768;
const DOCUMENT_TASK = "RETRIEVAL_DOCUMENT";
export const DOCUMENT_CONFIG = `${DOCUMENT_TASK}:${DIMENSIONS}:l2:v1`;

export function vectorMagnitude(values: number[]): number {
  if (values.length !== DIMENSIONS) throw new RangeError("Incorrect embedding length");
  const magnitude = Math.hypot(...values);
  if (!Number.isFinite(magnitude) || magnitude === 0 || !values.every(Number.isFinite)) {
    throw new RangeError("Invalid embedding values");
  }
  return magnitude;
}

async function embedForRetrieval(text: string, taskType: typeof DOCUMENT_TASK | "RETRIEVAL_QUERY", signal?: AbortSignal, maxRetries = 2) {
  if (!text.trim()) throw new RangeError("Empty embedding text");
  const { embedding } = await embed({
    model: google.embeddingModel(MODEL),
    value: text,
    providerOptions: { google: { taskType, outputDimensionality: DIMENSIONS } },
    // SDK retries transient transport errors, 429s and retryable server errors.
    maxRetries,
    abortSignal: AbortSignal.any([AbortSignal.timeout(45_000), ...(signal ? [signal] : [])]),
  });
  const magnitude = vectorMagnitude(embedding);
  return embedding.map((value) => value / magnitude);
}

export function embedDocument(text: string) {
  return embedForRetrieval(text, DOCUMENT_TASK);
}

export function embedSearchQuery(text: string, signal?: AbortSignal, maxRetries = 2) {
  return embedForRetrieval(text, "RETRIEVAL_QUERY", signal, maxRetries);
}
