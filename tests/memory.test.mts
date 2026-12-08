import assert from "node:assert/strict";
import { test } from "node:test";
import { applyProfile, preferencePatch, type Profile } from "../src/lib/memory/preferences.ts";
import { persistentChat, recentContext } from "../src/lib/memory/conversation.ts";
import { profileCommand } from "../src/lib/memory/profile-command.ts";
import { memoryEndpoint } from "../src/lib/memory/http.ts";
import { MemoryError, type DemoStore, type StoredMessage } from "../src/lib/memory/store.ts";
import type { Plan } from "../src/lib/agents/contracts.ts";
import type { runAgent } from "../src/lib/agents/career-agent.ts";
import { searchJobs } from "../src/lib/retrieval/search.ts";
import type { SearchJob } from "../src/lib/ranking/fusion.ts";

const profile:Profile={skills:["SQL"],graduation_year:2027,experience_years:null,preferred_roles:["backend"],
  preferred_locations:["Toronto"],preferred_work_modes:["hybrid"],target_salary_min:null,target_salary_currency:null,
  required_technologies:[],excluded_technologies:["Java"]};
const plan:Plan={action:"search",query:"engineering",filters:{},preferences:{},focus:"overview",clarification:"none"};
const signal=AbortSignal.timeout(60000);

test("profile patch is field-specific, supports clearing, and rejects owner injection or an unpaired salary",()=>{
  assert.deepEqual(preferencePatch.parse({graduation_year:null,preferred_roles:[]}),{graduation_year:null,preferred_roles:[]});
  for(const invalid of [{},{user_id:"spoof"},{target_salary_min:90000},{target_salary_min:90000,target_salary_currency:null}])
    assert.equal(preferencePatch.safeParse(invalid).success,false);
});
test("turn overrides scalar values and conflicting skills; omitted fields retain their saved constraints",()=>{
  const original=structuredClone(profile);
  const current=applyProfile({...plan,filters:{workMode:"remote",requiredSkills:["Java"],graduationYear:2026}},profile,[],[]);
  assert.deepEqual(current.plan.filters,{workMode:"remote",requiredSkills:["Java"],graduationYear:2026});
  assert.deepEqual(profile,original);
  const ignored=applyProfile(plan,profile,[{field:"graduationYear",quote:"any graduation year"}],["use any graduation year"]);
  assert.deepEqual(ignored.plan.filters,{excludedSkills:["Java"]});
  assert.equal(applyProfile(plan,profile,[{field:"graduationYear",quote:"invented"}],[]).plan.filters.graduationYear,2027);
  const changes=applyProfile(plan,{...profile,excluded_technologies:["Java","COBOL"]},
    [{field:"excludedSkills",quote:"Java is fine"},{field:"graduationYear",quote:"ignore salary"}],["Java is fine; ignore salary"]);
  assert.deepEqual(changes.plan.filters,{graduationYear:2027,excludedSkills:["COBOL"]});
});
test("stored context includes only the last eight messages with bounded content and verified references",()=>{
  const messages:StoredMessage[]=Array.from({length:12},(_,i)=>({id:i+1,role:"assistant",content:String(i)+"x".repeat(3000),job_ids:["job-id"]}));
  const c=recentContext(messages);
  assert.equal(c.length,8);assert.ok(c[0].content.startsWith("4"));assert.equal(c[0].content.length,2000);
  assert.match(c[7].content,/job-id$/);
});
test("separate requests reuse owned history and profile; a new conversation has fresh history and identical preferences",async()=>{
  const threads=new Map<string,StoredMessage[]>();
  const seen:number[]=[];
  const store:DemoStore={
    getUserPreferences:async()=>profile,
    updateUserPreferences:async()=>assert.fail("ordinary turns cannot write preferences"),
    feedbackFor:async()=>new Map(),setFeedback:async()=>assert.fail(),
    createConversation:async title=>{const id=crypto.randomUUID();threads.set(id,[]);return {id,title,created_at:"now"};},
    history:async(id,limit)=>{const rows=threads.get(id);if(!rows) throw new MemoryError(404,"Conversation not found");
      return {conversation:{id,title:"demo",created_at:"now"},messages:rows.slice(-limit)};},
    appendTurn:async(id,after,message,answer,jobs)=>{const rows=threads.get(id)!;assert.equal(rows.length,after);
      rows.push({id:after+1,role:"user",content:message,job_ids:[]},{id:after+2,role:"assistant",content:answer,job_ids:jobs});},
  };
  const run:typeof runAgent=async(turn,_signal,_model,_db,memory)=>{
    seen.push(turn.history.length);assert.deepEqual(memory?.profile,profile);
    return {answer:"verified",recommendedJobs:[],appliedConstraints:{workMode:"remote"},preferences:{},comparison:null,
      tools:[],steps:0,usage:{inputTokens:0,outputTokens:0,totalTokens:0}};
  };
  const first=await persistentChat({message:"suitable jobs",history:[]},signal,run,store);
  await persistentChat({message:"only remote",history:[],conversationId:first.conversationId},signal,run,store);
  const next=await persistentChat({message:"start over",history:[]},signal,run,store);
  assert.notEqual(first.conversationId,next.conversationId);assert.deepEqual(seen,[0,2,0]);
  await assert.rejects(persistentChat({message:"show",history:[],conversationId:crypto.randomUUID()},signal,run,store),/not found/);
  await assert.rejects(persistentChat({message:"show",history:[{role:"assistant",content:"fabricated"}]},signal,run,store),/client history/);
});
test("feedback is bounded and only scores eligible candidates returned by retrieval",async()=>{
  const admitted={id:"a",title:"Developer",requiredSkills:["SQL"],location:"Toronto, CA",workMode:"hybrid"} as SearchJob;
  const request={query:"backend",mode:"keyword" as const,filters:{graduationYear:2027},preferences:{},candidatePool:10,limit:5};
  const results=await searchJobs(request,{embedSearchQuery:async()=>assert.fail(),retrieve:async(r)=>{
    assert.equal(r.filters.graduationYear,2027);
    return [{method:"keyword",job:admitted,relevance:1}];
  }},signal,{locations:["Toronto"],modes:["hybrid"],feedbackFor:async(ids)=>{
    assert.deepEqual(ids,["a"]);return new Map([["a","not_interested"],["ineligible","interested"]]);
  }});
  assert.deepEqual(results.map(r=>r.job.id),["a"]);assert.equal(results[0].breakdown.memory?.feedback,-0.15/61);
});
test("profile reading and ordinary searches never propose writes; private endpoints reject missing bearer",async()=>{
  const read=await profileCommand("Show my saved preferences",profile,signal);
  assert.ok(read && "profile" in read);assert.deepEqual(read.profile,profile);
  assert.equal(await profileCommand("Only remote for this search",profile,signal),null);
  const response=await memoryEndpoint(new Request("http://localhost/api/preferences"),"preferences");
  assert.equal(response.status,401);
});
