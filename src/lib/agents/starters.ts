import type {Plan} from "./contracts.ts";
import type {SearchRequest} from "../retrieval/request.ts";
interface Starter {message:string; query:string; filters:Plan["filters"]; mode:SearchRequest["mode"]; action:"search"|"compare"}
export const starters:Starter[]=[
  {message:"Find remote infrastructure roles",query:"infrastructure",filters:{workMode:"remote"},mode:"hybrid",action:"search"},
  {message:"Find software engineering jobs in Bengaluru",query:"software engineer",filters:{location:"Bengaluru"},mode:"hybrid",action:"search"},
  {message:"Compare two backend openings",query:"backend",filters:{},mode:"hybrid",action:"compare"},
  {message:"Search backend openings by keyword",query:"backend",filters:{},mode:"keyword",action:"search"},
];
export function freshStarter(message:string,history:unknown[]){
 return history.length===0?starters.find(s=>s.message===message):undefined;
}