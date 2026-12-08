import { catalog,failure,report,selection } from "./eval-common.mts";
import { MODEL,DOCUMENT_CONFIG,embedSearchQuery } from "../src/lib/ai/embeddings.ts";
import { cases } from "../src/lib/evaluation/cases.ts";
import { aggregate,cutoffs,distribution,measure } from "../src/lib/evaluation/metrics.ts";
import { rankCandidates,rankingWeights } from "../src/lib/ranking/fusion.ts";
import { retrieve } from "../src/lib/retrieval/search.ts";

const selected=selection(cases);
const configs=[
  {name:"baseline",pool:50,weights:rankingWeights},
  {name:"compact",pool:12,weights:{...rankingWeights,k:20}},
  {name:"preferences",pool:50,weights:{...rankingWeights,role:.25,skills:.25}}
];
async function evaluate(){
  const corpus=await catalog();
  const refs=new Map(corpus.map(j=>[j.id,j.source_job_id as string]));
  const outcomes:{id:string;category:string;split:string;mode:string;config:string;results:{id:string;ref:string;score:number;breakdown:ReturnType<typeof rankCandidates>[number]["breakdown"]}[];metrics:ReturnType<typeof measure>[];dbMs:number;rankMs:number;componentTotalMs:number}[]=[];
  const issues=[];
  const embeddingTimes:number[]=[];
  let blocked=false;
  for(const c of selected){
    let vector:number[]|null=null;
    let embedMs=0;
    for(const mode of ["keyword","semantic","hybrid"] as const){
      if(mode!=="keyword"&&!vector){
        if(blocked){issues.push({id:c.id,mode,status:"skipped",reason:"Embedding provider unavailable"});continue;}
        const start=performance.now();
        try{vector=await embedSearchQuery(c.query,undefined,0);embedMs=performance.now()-start;embeddingTimes.push(embedMs);}
        catch(e){blocked=true;issues.push({id:c.id,mode,status:"failed",reason:failure(e)});continue;}
      }
      const start=performance.now();
      try{
        const rows=await retrieve({...c,mode,dataset:"synthetic",candidatePool:50,limit:10},mode==="keyword"?null:vector);
        const dbMs=performance.now()-start;
        for(const config of mode==="hybrid"?configs:configs.slice(0,1)){
          const rankStart=performance.now();
          const candidates=config.pool>=50?rows:["keyword","semantic"].flatMap(channel=>rows.filter(r=>r.method===channel)
            .sort((a,b)=>b.relevance-a.relevance||(a.job.id<b.job.id?-1:1)).slice(0,config.pool));
          const hits=rankCandidates(candidates,c.preferences,10,config.weights);
          const rankMs=performance.now()-rankStart;
          const results=hits.map(h=>({id:h.job.id,ref:refs.get(h.job.id)??"outside-corpus",score:h.score,breakdown:h.breakdown}));
          const metrics=cutoffs.map(k=>measure(results.map(r=>r.ref),c.grades,c.eligible,k));
          outcomes.push({id:c.id,category:c.category,split:c.split,mode,config:config.name,results,metrics,
            dbMs,rankMs,componentTotalMs:(mode==="keyword"?0:embedMs)+dbMs+rankMs});
        }
      }catch(e){issues.push({id:c.id,mode,status:"failed",reason:failure(e)});}
    }
  }
  function summarize(rows:typeof outcomes){
    return {at:Object.fromEntries(cutoffs.map((k,i)=>[k,aggregate(rows.map(r=>r.metrics[i]))])),
      dbMs:distribution(rows.map(r=>r.dbMs)),rankMs:distribution(rows.map(r=>r.rankMs)),
      componentTotalMs:distribution(rows.map(r=>r.componentTotalMs))};
  }
  const summaries=[];
  for(const mode of ["keyword","semantic","hybrid"])for(const cfg of mode==="hybrid"?configs:configs.slice(0,1)){
    const rows=outcomes.filter(r=>r.mode===mode&&r.config===cfg.name);
    const groups=["all","development","held-out",...new Set(selected.map(c=>c.category))];
    for(const group of groups)summaries.push({mode,config:cfg.name,group,...summarize(rows.filter(r=>group==="all"||r.split===group||r.category===group))});
  }
  await report("retrieval",{model:MODEL,documentConfig:DOCUMENT_CONFIG,corpus,cases:selected,configs,cutoffs,
    embeddingMs:distribution(embeddingTimes),outcomes,issues,summaries});
  console.table(summaries.filter(s=>s.group==="all").map(s=>({mode:s.mode,config:s.config,...s.at[5]})));
  if(issues.length){console.log(issues.length,"failed/skipped method runs",issues[0]);process.exitCode=1;}
}
try{await evaluate();}catch(e){await report("retrieval",{cases:selected,status:"blocked",reason:e instanceof Error?e.message:"Setup failed"});process.exitCode=1;}

