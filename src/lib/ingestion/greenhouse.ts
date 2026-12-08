import { Parser } from "htmlparser2";
import { decodeHTML } from "entities";
import { z } from "zod";
import { contentHash } from "./job-text.ts";

export const boards: Record<string,string> = {
  grafanalabs:"Grafana Labs", elastic:"Elastic", mongodb:"MongoDB", gitlab:"GitLab", cloudflare:"Cloudflare",
  datadog:"Datadog", rubrik:"Rubrik", cockroachlabs:"Cockroach Labs", twilio:"Twilio", okta:"Okta",
};
export function plainText(html:string) {
  const parts:string[]=[];
  let hidden=0;
  const block=/^(?:p|div|li|br|h[1-6]|section|tr)$/;
  const parser=new Parser({
    onopentag(tag){if(tag==="script"||tag==="style") hidden++; if(block.test(tag))parts.push("\n");},
    ontext(s){if(!hidden)parts.push(s);},
    onclosetag(tag){if(tag==="script"||tag==="style")hidden--;if(block.test(tag))parts.push("\n");},
  });
  parser.end(/&lt;\/?(?:p|div|span|h\d|ul|strong|br)\b/i.test(html)?decodeHTML(html):html);
  return parts.join("").split(/\n+/).map(s=>s.trim().replace(/\s+/g," ")).filter(Boolean).join("\n");
}
const job=z.object({id:z.number().int().positive(),title:z.string().min(1),absolute_url:z.url({protocol:/^https$/}),
  location:z.object({name:z.string()}).nullable(),content:z.string(),updated_at:z.iso.datetime({offset:true}),
  first_published:z.iso.datetime({offset:true}).nullish(),application_deadline:z.iso.datetime({offset:true}).nullish()});
const snapshot=z.object({jobs:z.array(job),meta:z.object({total:z.int().nonnegative()})});
const engineering=/\b(software|backend|back.end|frontend|front.end|full.stack|platform|infrastructure|site reliability|systems|machine learning|data|security|mobile|cloud|devops)\b/i;
export function normalize(j:z.infer<typeof job>,company:string) {
  const description=plainText(j.content);
  if(!description)throw Error("Empty selected description");
  const location=j.location?.name.trim()||"Unspecified";
  const modes=["remote","hybrid","onsite"].filter(m=>new RegExp("\\b"+(m==="onsite"?"on[- ]?site":m)+"\\b","i").test(location));
  const skills=new Set<string>();
  let qualifications=false;
  for(const line of description.split("\n")){
    if(line.length<100 && /^(?:what you(?:'|’)ll bring|what makes you a good fit|minimum qualifications|required qualifications|requirements|what you bring|what we.look for)\b/i.test(line)) qualifications=true;
    if(line.length<100 && /^(?:preferred|bonus|nice.to.have|about |benefits|what we offer|responsibilities|what you.ll do)/i.test(line)) qualifications=false;
    if(qualifications && /^(?:(?:solid|strong|demonstrated|hands.on) )?(?:experience (?:with|in)|proficien(?:t|cy) (?:with|in)|knowledge of)\b/i.test(line)
       && !/\bor\b|\bplus\b|ideally|prefer|such as|e\.g\.|nice to have|optional|\//i.test(line)) {
      for(const name of ["Go","Golang","Rust","Python","Java","TypeScript","JavaScript","React","SQL","PostgreSQL","Kubernetes","Terraform","Kafka","AWS","Linux"]) {
        if(new RegExp("\\b"+name+"\\b","i").test(line))skills.add(name==="Golang"?"Go":name);
      }
    }
    const list=/^(?:required (?:skills|technologies)|must[- ]have skills)\s*:\s*(.{1,180})$/i.exec(line);
    if(list && !/\bor\b/i.test(list[1])) for(const s of list[1].split(/[,;]/)) if(/^[\w.+# -]{1,26}$/.test(s.trim()))skills.add(s.trim());
  }
  const exp=description.match(/\b(?:at least|minimum (?:of )?)(\d+|\s+\d+)\+? years? (?:of )?(?:professional |relevant )?(?:software (?:engineering |development )?)?experience\b/i);
  const grad=description.match(/\bmust (?:have )?graduat(?:e|ed) in (20\d\d)\b/i);
  const pay=description.match(/\b(?:annual base salary|base salary per year)\s*:\s*(USD|CAD|GBP|EUR|INR)\s*([\d,]+)\s*[-–]\s*(?:\1\s*)?([\d,]+)(?![\d,.Kk])/i);
  const row={id:String(j.id),company,title:j.title.trim(),description,url:j.absolute_url,location,mode:modes.length===1?modes[0]:null,
    skills:[...skills],experience:exp?Number(exp[1]):null,grad:grad?Number(grad[1]):null,
    updated:j.updated_at,posted:j.first_published??null,expiry:j.application_deadline??null,
    sal_min:pay?Number(pay[2].replaceAll(",","")):null,sal_max:pay?Number(pay[3].replaceAll(",","")):null,currency:pay?pay[1].toUpperCase():null};
  return {...row,hash:contentHash(JSON.stringify(row))};
}
export function prepareSnapshot(raw:unknown, company:string,tracked:Set<string>,cap=35){
  const {jobs,meta}=snapshot.parse(raw);
  const seen=jobs.map(j=>String(j.id));
  if(seen.length!==meta.total||new Set(seen).size!==seen.length)throw Error("Incomplete or duplicate snapshot");
  const priority=(j:typeof jobs[number])=> /india|bengaluru|bangalore|hyderabad|pune|gurugram/i.test(j.location?.name??"")?2:/remote/i.test(j.location?.name??"")?1:0;
  const eligible=jobs.filter(j=>engineering.test(j.title)&&/\b(engineer|developer|sre)\b/i.test(j.title)&&!/\b(sales|solutions|support|manager|account|marketing)\b/i.test(j.title));
  eligible.sort((a,b)=>priority(b)-priority(a)||a.id-b.id);
  const existing=jobs.filter(j=>tracked.has(String(j.id)));
  const additions=eligible.filter(j=>!tracked.has(String(j.id))).slice(0,Math.max(0,cap-existing.length));
  return {seen,rows:[...existing,...additions].map(j=>normalize(j,company))};
}
export interface BoardProvider { fetchBoard(board:string):Promise<unknown> }
export const greenhouse:BoardProvider={
  async fetchBoard(board){
    for(let attempt=0;attempt<3;attempt++){
      const r=await fetch("https://boards-api.greenhouse.io/v1/boards/"+encodeURIComponent(board)+"/jobs?content=true",{signal:AbortSignal.timeout(25000)});
      if(r.ok)return r.json();
      if((r.status!==429&&r.status<500)||attempt===2)throw Error("Board HTTP "+r.status);
      const header=r.headers.get("retry-after");
      const retryAfter=header && !/^\d+$/.test(header) ? (Date.parse(header)-Date.now())/1000 : Number(header);
      const delay=Math.max(2**attempt,retryAfter||0);
      if(delay>30)throw Error("Board requested later retry");
      await new Promise(resolve=>setTimeout(resolve,delay*1000));
    }
    throw Error("Board unavailable");
  }
};
