import assert from "node:assert/strict";
import { test } from "node:test";
import { DIMENSIONS, DOCUMENT_CONFIG, MODEL, vectorMagnitude } from "../src/lib/ai/embeddings.ts";
import { contentHash, jobText } from "../src/lib/ingestion/job-text.ts";
import { processJob, type EmbeddingJob } from "../src/lib/ingestion/process-job.ts";

const job: EmbeddingJob = {
  id: "job-1", title: "  Backend  Engineer ", company: "Cafe\u0301 Circuit",
  description: "Maintain\nAPIs.", required_skills: ["SQL ", "GO", "sql"],
  embedding_model: null, embedding_config: null, embedding_content_hash: null, embedding_revision: 0,
};
const stored = {
  ...job, embedding_model: MODEL, embedding_config: DOCUMENT_CONFIG,
  embedding_content_hash: contentHash(jobText(job)),
};
const unit: number[] = Array(DIMENSIONS).fill(0);
unit[0] = 1;

test("canonical text normalizes Unicode, whitespace, skill order and duplicates", () => {
  const expected = "Title: Backend Engineer\nCompany: Café Circuit\nDescription: Maintain APIs.\nSkills: go, sql";
  assert.equal(jobText(job), expected);
  const edited = { ...job, required_skills: ["go", "SQL"], salary_min: 123, graduation_year_min: 2027 };
  assert.equal(jobText(edited), expected);
});

test("hash uses UTF-8 SHA-256 and changes with the role description", () => {
  assert.equal(contentHash("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.notEqual(contentHash(jobText({ ...job, description: "Build SDKs." })), stored.embedding_content_hash);
});

test("rejects wrong length, zero, NaN and infinite vectors", () => {
  for (const invalid of [[], unit.slice(1), Array(DIMENSIONS).fill(0), [NaN, ...unit.slice(1)], [Infinity, ...unit.slice(1)]]) {
    assert.throws(() => vectorMagnitude(invalid), RangeError);
  }
  assert.equal(vectorMagnitude(unit), 1);
});

test("unchanged current job skips both the provider and database write", async () => {
  const unused = async (): Promise<never> => assert.fail("Unexpected call");
  assert.equal(await processJob(stored, unused, unused), "skipped");
});

test("missing embeddings, changed text, old model and old configuration each regenerate", async () => {
  for (const input of [job, { ...stored, description: "Build SDKs." },
    { ...stored, embedding_model: "older-model" }, { ...stored, embedding_config: "old-config" }]) {
    let writes = 0;
    const result = await processJob(input, async (text) => {
      assert.equal(text, jobText(input));
      return unit;
    }, async (snapshot, vector, hash) => {
      writes++;
      assert.equal(snapshot, input);
      assert.deepEqual(vector, unit);
      assert.equal(hash, contentHash(jobText(input)));
    });
    assert.equal(result, "generated");
    assert.equal(writes, 1);
  }
});

test("provider failures and invalid outputs leave previous embeddings intact", async () => {
  const changed = { ...stored, title: "Distributed systems engineer" };
  let writes = 0;
  const save = async () => { writes++; };
  await assert.rejects(processJob(changed, async () => { throw Error("rate limit"); }, save), /rate limit/);
  await assert.rejects(processJob(changed, async () => [], save), RangeError);
  await assert.rejects(processJob(changed, async () => unit.map(x => x * 2), save), RangeError);
  assert.equal(writes, 0);
});

test("a rejected conditional write is never reported as generated", async () => {
  await assert.rejects(processJob(job, async () => unit, async () => {
    throw Error("revision changed");
  }), /revision changed/);
});
