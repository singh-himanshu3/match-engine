import { mkdir,writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { APICallError } from "ai";
import { createServerSupabase } from "../src/lib/db/server.ts";
import { MODEL,DOCUMENT_CONFIG } from "../src/lib/ai/embeddings.ts";
import { activeRefs } from "../src/lib/evaluation/cases.ts";

export function selection<T extends {id:string}>(cases:T[]) {
  const {values}=parseArgs({options:{cases:{type:"string"}}});
  const ids=values.cases?.split(",");
  if(ids?.some(id=>!cases.some(c=>c.id===id)))throw Error("Unknown case ID");
  return cases.filter(c=>!ids||ids.includes(c.id));
}
export function failure(e:unknown) {
  return APICallError.isInstance(e)?`Provider HTTP ${e.statusCode}`:e instanceof Error?e.name:"Unknown failure";
}
export async function catalog(){
  const {data,error}=await createServerSupabase().from("jobs")
    .select("id,source_job_id,active,expires_at,embedding_current,embedding_model,embedding_config,embedding_content_hash,embedding_revision")
    .eq("is_synthetic",true).order("source_job_id").abortSignal(AbortSignal.timeout(15000));
  if(error||!data)throw Error("Synthetic corpus unavailable");
  const active=data.filter(j=>j.active&&(!j.expires_at||Date.parse(j.expires_at)>Date.now()));
  if(data.length!==32||active.length!==activeRefs.length||activeRefs.some(ref=>!active.some(j=>j.source_job_id===ref))
    ||active.some(j=>!j.embedding_current||j.embedding_model!==MODEL||j.embedding_config!==DOCUMENT_CONFIG))
    throw Error("Synthetic roster or embedding coverage changed; review benchmark before running");
  return data;
}
export async function report(name:string,contents:object){
  await mkdir("reports",{recursive:true});
  const file="reports/"+name+"-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
  await writeFile(file,JSON.stringify({schemaVersion:1,benchmark:"synthetic-v1",createdAt:new Date().toISOString(),...contents},null,2));
  console.log(file);
}


