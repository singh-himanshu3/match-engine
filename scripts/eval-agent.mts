import { isDeepStrictEqual } from "node:util";
import { catalog,failure,report,selection } from "./eval-common.mts";
import { runAgent } from "../src/lib/agents/career-agent.ts";
import { readJobs } from "../src/lib/db/job-details.ts";
import { searchJobs,retrieve } from "../src/lib/retrieval/search.ts";
import { embedSearchQuery } from "../src/lib/ai/embeddings.ts";
import { distribution } from "../src/lib/evaluation/metrics.ts";
import type { ChatRequest } from "../src/lib/agents/contracts.ts";
import type { SearchRequest } from "../src/lib/retrieval/request.ts";

interface Scenario {id:string;message:string;history?:ChatRequest["history"]; tools:string[];refs:string[];
  count:number; phrases?:string[];filters?:SearchRequest["filters"];preferences?:SearchRequest["preferences"]}
async function evaluate(){
  const corpus=await catalog();
  const uuid=(ref:string)=>corpus.find(j=>j.source_job_id===ref)!.id;
  const definitions:Scenario[]=[
    {id:"unknown-pay",message:`What salary is published for listing ${uuid("acre-02")}?`,tools:["getJobDetails"],
      refs:["acre-02"],count:1,phrases:["USD 135000","upper bound not published"]},
    {id:"compare",message:`Compare listings ${uuid("silt-01")} and ${uuid("birch-02")} including salary and graduation years.`,
      tools:["compareJobs"],refs:["silt-01","birch-02"],count:2,phrases:["INR 900000","SGD 30000","2025","2028"]},
    {id:"follow-up",history:[{role:"user",content:"Find backend jobs for 2027 graduates. I prefer Python."}],
      message:"Keep my requirements and preference, but only show remote opportunities now.",tools:["searchJobs"],refs:[],count:0,
      filters:{workMode:"remote",graduationYear:2027},preferences:{preferredSkills:["Python"]},phrases:["No current listings"]},
    {id:"skills",message:"Find jobs requiring Rust. I prefer TypeScript.",tools:["searchJobs"],refs:["acre-02","loom-01"],count:1,
      filters:{requiredSkills:["Rust"]},preferences:{preferredSkills:["TypeScript"]}}
  ];
  const selected=selection(definitions);
  const inputPrice=process.env.EVAL_INPUT_USD_PER_MILLION, outputPrice=process.env.EVAL_OUTPUT_USD_PER_MILLION;
  const priced=[inputPrice,outputPrice].every(p=>p?.trim()&&Number.isFinite(Number(p))&&Number(p)>=0);
  const rows=[];
  let blocked=false;
  for(const c of selected){
    if(blocked){rows.push({id:c.id,status:"skipped",reason:"Provider rate limit"});continue;}
    const start=performance.now();
    let embeddingFailure:string|undefined;
    try{
      const r=await runAgent({message:c.message,history:c.history??[],dataset:"synthetic"},AbortSignal.timeout(65000),undefined,{
        details:readJobs,search:(req,_deps,signal)=>searchJobs(req,{retrieve,embedSearchQuery:async(q,s)=>{
          try{return await embedSearchQuery(q,s,0);}catch(e){embeddingFailure=failure(e);throw e;}
        }},signal)
      });
      const elapsedMs=performance.now()-start;
      const refs=r.recommendedJobs.map(h=>corpus.find(j=>j.id===h.job.id)?.source_job_id??"outside-corpus");
      const checks={tools:c.tools.every(t=>r.tools.some(x=>x.name===t&&x.status==="ok")),
        hard:isDeepStrictEqual(r.appliedConstraints,c.filters??{}),soft:isDeepStrictEqual(r.preferences,c.preferences??{}),
        grounded:refs.every(ref=>c.refs.includes(ref))&&refs.length>=c.count&&(!c.count?refs.length===0:true),
        facts:(c.phrases??[]).every(p=>r.answer.includes(p)), bounded:r.steps<=5};
      const {inputTokens,outputTokens}=r.usage;
      rows.push({id:c.id,status:Object.values(checks).every(Boolean)?"pass":"assertion-failed",checks,refs,
        answer:r.answer,filters:r.appliedConstraints,preferences:r.preferences,tools:r.tools,catalogToolCalls:r.tools.length,
        elapsedMs,nonToolMs:elapsedMs-r.tools.reduce((s,t)=>s+t.durationMs,0),usage:r.usage,
        estimatedUsd:priced&&inputTokens!=null&&outputTokens!=null?(inputTokens*Number(inputPrice)+outputTokens*Number(outputPrice))/1e6:null});
    }catch(e){const reason=embeddingFailure??failure(e);blocked=reason.includes("429");
      rows.push({id:c.id,status:"failed",reason,elapsedMs:performance.now()-start});}
  }
  const completed=rows.filter(r=>r.usage);
  await report("agent",{model:process.env.GEMINI_GENERATION_MODEL||"gemini-3.1-flash-lite",cases:selected,rows,
    pricing:{inputPrice,outputPrice},elapsedMs:distribution(completed.map(r=>r.elapsedMs!)),nonToolMs:distribution(completed.map(r=>r.nonToolMs!))});
  console.table(rows.map(({id,status,reason,elapsedMs})=>({id,status,reason,elapsedMs})));
  if(rows.some(r=>r.status!=="pass"))process.exitCode=1;
}
try{await evaluate();}catch(e){await report("agent",{status:"blocked",reason:e instanceof Error?e.message:"Setup failed"});process.exitCode=1;}

