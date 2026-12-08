import {AsyncLocalStorage} from "node:async_hooks";
type Stage = "intent"|"toolLoop"|"embedding"|"database"|"ranking"|"render"|"tools";
export type Timings=Partial<Record<Stage,number>>;
export const measurements=new AsyncLocalStorage<Timings>();
export function clock(stage:Stage) {
  const metrics=measurements.getStore(),start=performance.now();
  return ()=>{if(metrics)metrics[stage]=(metrics[stage]??0)+Math.round((performance.now()-start)*100)/100;};
}
export async function timed<T>(stage:Stage,fn:()=>Promise<T>):Promise<T>{
  const stop=clock(stage);try{return await fn()}finally{stop()}
}