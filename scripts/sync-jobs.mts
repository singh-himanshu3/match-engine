import {parseArgs} from "node:util";
import {boards,greenhouse,prepareSnapshot} from "../src/lib/ingestion/greenhouse.ts";
import {createServerSupabase} from "../src/lib/db/server.ts";
const {values}=parseArgs({options:{boards:{type:"string"},"dry-run":{type:"boolean"}}});
const selected=[...new Set(values.boards?.split(",")??Object.keys(boards))];
if(selected.some(b=>!Object.hasOwn(boards,b)))throw Error("Unknown board");
const db=createServerSupabase();
const start=Date.now();
const report={attempted:selected.length,fetchedBoards:0,fetched:0,inserted:0,updated:0,unchanged:0,closed:0,failed:[] as string[]};
for(const board of selected){
  const started=new Date().toISOString();
  try{
    const tracked=new Set<string>();
    let cursor:string|undefined;
    while(true){
      let query=db.from("jobs").select("source_job_id").eq("source","greenhouse:"+board)
        .eq("is_synthetic",false).order("source_job_id").limit(500);
      if(cursor)query=query.gt("source_job_id",cursor);
      const {data,error}=await query.abortSignal(AbortSignal.timeout(15000));
      if(error)throw Error("Database read "+error.code);
      if(!data.length)break;
      for(const row of data)tracked.add(row.source_job_id);
      cursor=data[data.length-1].source_job_id;
    }
    const {seen,rows}=prepareSnapshot(await greenhouse.fetchBoard(board),boards[board],tracked);
    report.fetchedBoards++;report.fetched+=seen.length;
    if(values["dry-run"]){console.log(board,{published:seen.length,selected:rows.length});continue;}
    const result=await db.rpc("sync_greenhouse",{p_board:board,p_started:started,p_total:seen.length,p_seen:seen,p_rows:rows})
      .abortSignal(AbortSignal.timeout(30000));
    if(result.error)throw Error("Database sync "+result.error.code);
    for(const k of ["inserted","updated","unchanged","closed"] as const)report[k]+=result.data[k];
    console.log(board,result.data);
  }catch(e){report.failed.push(board);console.error(board,e instanceof Error?e.message.slice(0,220):"Failed");}
}
const pending=await db.from("jobs").select("id",{count:"exact",head:true}).eq("active",true).eq("is_synthetic",false).eq("embedding_current",false);
console.log({...report,pendingEmbeddings:pending.count,elapsedSeconds:(Date.now()-start)/1000,dryRun:!!values["dry-run"]});
if(report.failed.length||pending.error)process.exitCode=1;
