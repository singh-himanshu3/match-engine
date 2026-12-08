import { z } from "zod";
import { canUsePaidApi } from "../ai/access.ts";
import { demoStore, feedbackSchema, MemoryError } from "./store.ts";
import { preferencePatch } from "./preferences.ts";

export const privateAccess = (request:Request) =>
  Boolean(process.env.MATCHENGINE_API_TOKEN?.trim()) && canUsePaidApi(request);
export const reply = (data:unknown,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function readJson(request:Request) {
  const reader=request.body?.getReader();
  if (!reader) throw new MemoryError(400,"Expected a JSON body");
  const chunks:Uint8Array[]=[];
  let size=0;
  while(true) {
    const {done,value}=await reader.read();
    if(done) break;
    size+=value.length;
    if(size>65536) { await reader.cancel(); throw new MemoryError(413,"Request too large"); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown; }
  catch { throw new MemoryError(400,"Expected a JSON body"); }
}
export function memoryFailure(error:unknown) {
  if(error instanceof MemoryError) return reply({error:error.message},error.status);
  if(error instanceof z.ZodError) return reply({error:"Invalid request"},400);
  return reply({error:"Private memory unavailable"},503);
}
export async function memoryEndpoint(request:Request,resource:"preferences"|"conversations"|"feedback",id?:string) {
  if(!privateAccess(request)) return reply({error:"Authorization required"},401);
  try {
    const store=demoStore();
    const params=Object.fromEntries(new URL(request.url).searchParams);
    if(!id) z.strictObject({}).parse(params);
    if(resource==="preferences") {
      const profile=request.method==="GET" ? await store.getUserPreferences()
        : await store.updateUserPreferences(preferencePatch.parse(await readJson(request)));
      return reply({profile});
    }
    if(resource==="feedback") return reply(await store.setFeedback(feedbackSchema.parse(await readJson(request))));
    if(id) {
      const query=z.strictObject({before:z.coerce.number().int().positive().optional(),
        limit:z.coerce.number().int().min(1).max(50).default(20)}).parse(params);
      return reply(await store.history(z.uuid().parse(id),query.limit,query.before));
    }
    const {title}=z.strictObject({title:z.string().trim().min(1).max(120).optional()}).parse(await readJson(request));
    return reply({conversation:await store.createConversation(title ?? null)},201);
  } catch(error) { return memoryFailure(error); }
}
