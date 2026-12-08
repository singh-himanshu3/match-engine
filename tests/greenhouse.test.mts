import {test} from "node:test";
import assert from "node:assert/strict";
import {plainText,prepareSnapshot} from "../src/lib/ingestion/greenhouse.ts";
const job={id:42,title:"Remote Software Engineer",absolute_url:"https://example.com/job/42",content:"&lt;p&gt;Build APIs.&lt;/p&gt;",location:{name:"India"},updated_at:"2026-01-01T00:00:00Z"};
test("escaped HTML becomes inert text without script or style contents",()=>{
  assert.equal(plainText("&lt;p&gt;A &amp;amp; B&lt;/p&gt;&lt;script&gt;bad()&lt;/script&gt;"),"A & B");
});
test("normalization preserves unknowns, source URL and stable content fingerprints",()=>{
  const raw={jobs:[job],meta:{total:1}};
  const [row]=prepareSnapshot(raw,"Example",new Set()).rows;
  assert.equal(row.mode,null);assert.equal(row.sal_min,null);assert.equal(row.experience,null);assert.equal(row.grad,null);
  assert.equal(row.url,job.absolute_url);assert.deepEqual(row.skills,[]);assert.equal(row.description,"Build APIs.");
  assert.equal(prepareSnapshot(raw,"Example",new Set(["42"])).rows[0].hash,row.hash);
  assert.notEqual(prepareSnapshot({...raw,jobs:[{...job,content:"Changed"}]},"Example",new Set()).rows[0].hash,row.hash);
});
test("missing records, malformed records and duplicate source IDs reject the whole snapshot",()=>{
  for(const raw of [{jobs:[],meta:{total:1}},{jobs:[job,job],meta:{total:2}},{jobs:[{}],meta:{total:1}}])
    assert.throws(()=>prepareSnapshot(raw,"Example",new Set()));
});
test("coverage cap never truncates the published ID set used for closure",()=>{
  const raw={jobs:[job,{...job,id:51,title:"Account Executive"}],meta:{total:2}};
  assert.deepEqual(prepareSnapshot(raw,"Example",new Set(),1).seen,["42","51"]);
});
