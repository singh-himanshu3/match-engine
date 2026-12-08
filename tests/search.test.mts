import assert from "node:assert/strict";
import { test } from "node:test";
import { rankCandidates, type Candidate, type SearchJob } from "../src/lib/ranking/fusion.ts";
import { handleSearch } from "../src/lib/retrieval/search.ts";

const job: SearchJob = { id: "a", title: "Frontend Engineer", company: "Fixture", requiredSkills: ["TypeScript"],
  description: "", location: "", workMode: "remote", remoteCountries: [], currency: null, salaryMin: null,
  salaryMax: null, experienceMin: null, experienceMax: null, graduationYearMin: null, graduationYearMax: null,
  expiresAt: null, isSynthetic: true };
const row = (id: string, method: Candidate["method"], relevance: number): Candidate => ({ job: { ...job, id }, method, relevance });
const request = (body: unknown) => new Request("http://localhost/api/search", { method: "POST", body: JSON.stringify(body) });

test("RRF uses one-based ranks, deduplicates repeated IDs and preserves single-channel hits", () => {
  const rows = [row("b","semantic",0.7),row("a","keyword",4),row("b","keyword",2),row("a","keyword",3),row("c","semantic",0.5)];
  const results = rankCandidates(rows, {}, 10);
  assert.deepEqual(results.map(r => r.job.id), ["b","a","c"]);
  assert.equal(results[0].score,1/61 + 1/62);
  assert.equal(results[1].breakdown.semantic,null);
  assert.equal(results[2].score,1/62);
});

test("score ties and source ties are deterministic across input order", () => {
  const rows = [row("c","semantic",1),row("b","keyword",2),row("a","keyword",2)];
  assert.deepEqual(rankCandidates(rows,{},3).map(r=>r.job.id), ["a","c","b"]);
  assert.deepEqual(rankCandidates(rows,{},3),rankCandidates(rows.reverse(),{},3));
  assert.deepEqual(rankCandidates([],{},10),[]);
});

test("soft preferences rerank within the candidate set and expose their contribution", () => {
  const rows = [row("a","keyword",4),row("b","keyword",3)];
  rows[0].job = { ...job,title:"Backend Engineer",requiredSkills:["SQL"] };
  const [top] = rankCandidates(rows,{ preferredRoles:["frontend"], preferredSkills:["typescript","Go"] },2);
  assert.equal(top.job.id,"b");
  assert.equal(top.breakdown.skillCoverage,0.5);
  assert.equal(top.breakdown.roleMatch,true);
  assert.equal(top.breakdown.personalization,(0.1+0.05)/61);
});

test("invalid requests fail before calling external services", async () => {
  const unused = async (): Promise<never> => { throw Error("unexpected I/O"); };
  for (const body of [{query:" "},{query:"?!?"},{query:"go",limit:26},{query:"go",filters:{minSalary:50000}},
    {query:"go",mode:"other"},{query:"go",limit:10,candidatePool:2},{query:"go",filters:{allowExpired:true}}]) {
    assert.equal((await handleSearch(request(body), { embedSearchQuery:unused, retrieve:unused })).status,400);
  }
  assert.equal((await handleSearch(new Request("http://localhost",{method:"POST",body:"{"}))).status,400);
});

test("keyword mode skips Gemini and returns a successful empty result", async () => {
  const response = await handleSearch(request({query:"quasar",mode:"keyword"}),{
    embedSearchQuery: async () => { throw Error("unused"); },
    retrieve: async (_,v) => { assert.equal(v,null); return []; },
  });
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.count,0);
  assert.deepEqual(body.results,[]);
});

test("provider and database failures return sanitized 503 responses", async () => {
  const fail = async (): Promise<never> => { throw Error("private diagnostic"); };
  const response = await handleSearch(request({query:"engineer"}),{ embedSearchQuery:fail,retrieve:fail }, () => true);
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:"Query embedding unavailable"});
  const dbFailure = await handleSearch(request({query:"engineer",mode:"keyword"}),{ embedSearchQuery:fail,retrieve:fail });
  assert.equal(dbFailure.status,503);
  assert.deepEqual(await dbFailure.json(),{error:"Job search unavailable"});
});
