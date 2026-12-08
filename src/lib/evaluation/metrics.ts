export const cutoffs = [1,3,5,10] as const;
export function measure(ids:string[], grades:Record<string,number>, eligible:string[], k:number) {
  if (!Number.isInteger(k)||k<1||new Set(ids).size!==ids.length) throw new Error("Invalid cutoff or duplicate result");
  const top=ids.slice(0,k);
  const values=top.map(id=>grades[id]??0);
  const ideal=Object.values(grades).filter(x=>x>0).sort((a,b)=>b-a);
  const hits=values.filter(v=>v>0).length;
  const dcg=(v:number[])=>v.reduce((s,g,i)=>s+(2**g-1)/Math.log2(i+2),0);
  const first=values.findIndex(g=>g>0);
  const violations=top.filter(id=>!eligible.includes(id)).length;
  return {precision:ideal.length?hits/k:null, recall:ideal.length?hits/ideal.length:null,
    rr:ideal.length?(first<0?0:1/(first+1)):null, ndcg:ideal.length?dcg(values)/dcg(ideal.slice(0,k)):null,
    violations, returned:top.length, zeroCorrect:ideal.length?null:Number(ids.length===0)};
}
export function mean(values:(number|null)[]) {
  const known=values.filter(v=>v!==null);
  return known.length?known.reduce((s,v)=>s+v,0)/known.length:null;
}
export function distribution(values:number[]) {
  const sorted=[...values].sort((a,b)=>a-b), n=sorted.length;
  return {n,median:n?(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2:null,p95:n?sorted[Math.ceil(n*.95)-1]:null};
}
export function aggregate(rows:ReturnType<typeof measure>[]) {
  const returned=rows.reduce((s,r)=>s+r.returned,0);
  return {n:rows.length, precision:mean(rows.map(r=>r.precision)),recall:mean(rows.map(r=>r.recall)),
    mrr:mean(rows.map(r=>r.rr)),ndcg:mean(rows.map(r=>r.ndcg)),zeroAccuracy:mean(rows.map(r=>r.zeroCorrect)),
    violationRate:returned?rows.reduce((s,r)=>s+r.violations,0)/returned:null};
}

