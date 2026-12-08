import {test} from "node:test";
import assert from "node:assert/strict";
import {measure,mean,distribution,aggregate} from "../src/lib/evaluation/metrics.ts";
import {cases,activeRefs} from "../src/lib/evaluation/cases.ts";
import {searchRequest} from "../src/lib/retrieval/request.ts";

test("graded gains use logarithmic discounts; missing ranks count against precision",()=>{
  const row=measure(["x","b","a"],{a:3,b:1},["a","b"],5);
  assert.equal(row.precision,.4);assert.equal(row.recall,1);assert.equal(row.rr,.5);
  assert.equal(row.violations,1);assert.equal(row.returned,3);
  assert.ok(Math.abs(row.ndcg!-(1/Math.log2(3)+7/2)/(7+1/Math.log2(3)))<1e-12);
  const cut=measure(["b","a"],{a:3,b:1},["a","b"],1);
  assert.equal(cut.recall,.5);assert.equal(cut.ndcg,1/7);
});
test("abstentions, misses, failed abstentions and empty groups have defined denominators",()=>{
  const miss=measure([],{a:3},["a"],1),zero=measure([],{},[],1),bad=measure(["x"],{},[],1);
  assert.equal(miss.rr,0);assert.equal(miss.ndcg,0);assert.equal(zero.recall,null);
  assert.deepEqual(aggregate([zero,miss,bad]),{n:3,precision:0,recall:0,mrr:0,ndcg:0,zeroAccuracy:.5,violationRate:1});
  assert.equal(aggregate([]).violationRate,null);assert.equal(mean([]),null);
  assert.equal(aggregate([bad,measure(["a","b"],{a:1},["a","b"],5)]).violationRate,1/3);
  assert.throws(()=>measure(["a","a"],{},[],1));assert.throws(()=>measure([],{},[],0));
});
test("latency reports empty, single and even samples and nearest-rank p95",()=>{
  assert.deepEqual(distribution([]),{n:0,median:null,p95:null});
  assert.deepEqual(distribution([4]),{n:1,median:4,p95:4});
  assert.deepEqual(distribution(Array.from({length:20},(_,i)=>20-i)),{n:20,median:10.5,p95:19});
});
test("judgments have unique IDs, production-valid inputs and grade only eligible fixtures",()=>{
  assert.equal(new Set(cases.map(c=>c.id)).size,cases.length);
  for(const c of cases){
    searchRequest.parse({query:c.query,filters:c.filters,preferences:c.preferences,dataset:"synthetic"});
    assert.ok(c.eligible.every(id=>activeRefs.includes(id)));
    assert.ok(Object.entries(c.grades).every(([id,g])=>c.eligible.includes(id)&&[1,3].includes(g)));
  }
});

