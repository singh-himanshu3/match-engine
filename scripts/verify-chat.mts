import assert from "node:assert/strict";
import type { runAgent } from "../src/lib/agents/career-agent.ts";

type AgentResponse = Awaited<ReturnType<typeof runAgent>> & { elapsedMs: number };
const base = process.env.MATCHENGINE_LOCAL_URL ?? "http://127.0.0.1:3000";
if (!["localhost","127.0.0.1","[::1]"].includes(new URL(base).hostname)) throw Error("Use a loopback test server");
const token = process.env.MATCHENGINE_API_TOKEN;
const headers: Record<string,string> = { "Content-Type":"application/json" };
if (token) headers.Authorization = `Bearer ${token}`;

async function ask(label: string, message: string, check: (reply: AgentResponse) => void,
  history: {role: string; content: string}[] = []) {
  const response = await fetch(new URL("/api/chat",base),{
    method:"POST",headers,body:JSON.stringify({message,history,persist:false,dataset:"synthetic"}),signal:AbortSignal.timeout(55_000),
  });
  if (!response.ok) { console.log(label,response.status); process.exitCode = 1; return ""; }
  const data: AgentResponse = await response.json();
  console.log(JSON.stringify({ label, status:response.status, answer:data.answer, constraints:data.appliedConstraints,
    jobs:data.recommendedJobs.map((r: {job:{title:string}}) => r.job.title), tools:data.tools, steps:data.steps,
    usage:data.usage, elapsedMs:data.elapsedMs }));
  try {
    check(data);
    assert.ok(data.steps <= 5);
    assert.ok(data.recommendedJobs.every(r=>r.job.isSynthetic));
    if (data.recommendedJobs.length) assert.match(data.answer,/synthetic/i);
  } catch {
    console.error(label,"scenario assertions failed");
    process.exitCode = 1;
  }
  return data.answer;
}

const first = "Find backend developer roles suitable for 2027 graduates.";
const answer = await ask("A / D first turn",first,r=>{
  assert.equal(r.appliedConstraints.graduationYear,2027);
  assert.ok(r.recommendedJobs.length > 0);
});
await ask("B","Find remote Node.js roles and exclude Java.",r=>{
  assert.equal(r.appliedConstraints.workMode,"remote");
  assert.ok(r.appliedConstraints.requiredSkills?.some(s=>s.toLowerCase()==="node.js"));
  assert.ok(r.appliedConstraints.excludedSkills?.some(s=>s.toLowerCase()==="java"));
  assert.equal(r.recommendedJobs.length,0);
});
await ask("C","Find React and TypeScript roles, then compare the top two matches.",r=>{
  assert.deepEqual(r.tools.map(t=>t.name),["searchJobs","compareJobs"]);
  assert.equal(r.comparison?.listings.length,2);
  assert.equal(r.recommendedJobs.length,2);
});
await ask("D follow-up","Now show only remote opportunities.",r=>{
  assert.equal(r.appliedConstraints.graduationYear,2027);
  assert.equal(r.appliedConstraints.workMode,"remote");
  assert.equal(r.recommendedJobs.length,0);
},[
  { role:"user",content:first }, ...(answer ? [{role:"assistant",content:answer}] : []),
]);
await ask("E","Find onsite COBOL developer jobs in Toronto requiring COBOL and Rust, with a minimum annual salary of 9000000 CAD.",r=>{
  assert.equal(r.appliedConstraints.minSalary,9000000);
  assert.equal(r.appliedConstraints.currency,"CAD");
  assert.equal(r.recommendedJobs.length,0);
});
await ask("F","What graduation year does the Frontend Accessibility Engineer listing at Lantern Folio require?",r=>{
  assert.equal(r.recommendedJobs[0]?.job.company,"Lantern Folio");
  assert.match(r.answer,/not published/);
  assert.ok(r.tools.some(t=>t.name==="getJobDetails"));
});
