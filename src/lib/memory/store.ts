import "server-only";
import { z } from "zod";
import { createServerSupabase } from "../db/server.ts";
import { preferencePatch, profileSchema } from "./preferences.ts";

export class MemoryError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status=status; }
}
const unavailable = () => new MemoryError(503,"Private memory unavailable");
export const feedbackSchema = z.strictObject({jobId:z.uuid(),preference:z.enum(["interested","not_interested","neutral"])});
export type Vote = "interested" | "not_interested";
export interface StoredMessage { id:number; role:"user"|"assistant"; content:string; job_ids:string[] }
export function demoStore() {
  const owner = z.uuid().safeParse(process.env.MATCHENGINE_DEMO_USER_ID);
  if (!owner.success) throw unavailable();
  const user = owner.data;
  const db = createServerSupabase();
  const columns = Object.keys(profileSchema.shape).join(",");
  const timeout = () => AbortSignal.timeout(8000);
  async function conversation(id:string) {
    const {data,error} = await db.from("conversations").select("id,title,created_at")
      .eq("user_id",user).eq("id",id).abortSignal(timeout()).maybeSingle();
    if (error) throw unavailable();
    if (!data) throw new MemoryError(404,"Conversation not found");
    return data;
  }
  return {
    async getUserPreferences() {
      const {data,error}=await db.from("user_profiles").select(columns).eq("user_id",user).abortSignal(timeout()).single();
      if (error) throw unavailable();
      return profileSchema.parse(data);
    },
    async updateUserPreferences(input:unknown) {
      const patch=preferencePatch.parse(input);
      const {data,error}=await db.from("user_profiles").update(patch).eq("user_id",user)
        .select(columns).abortSignal(timeout()).single();
      if (error) throw unavailable();
      return profileSchema.parse(data);
    },
    async createConversation(title:string|null) {
      const {data,error}=await db.from("conversations").insert({user_id:user,title})
        .select("id,title,created_at").abortSignal(timeout()).single();
      if (error || !data) throw unavailable();
      return data;
    },
    async history(id:string,limit:number,before?:number) {
      const thread=await conversation(id);
      let query=db.from("messages").select("id,role,content,job_ids,conversations!inner(user_id)")
        .eq("conversation_id",id).eq("conversations.user_id",user).in("role",["user","assistant"])
        .order("id",{ascending:false}).limit(limit);
      if (before!==undefined) query=query.lt("id",before);
      const {data,error}=await query.abortSignal(timeout()).returns<StoredMessage[]>();
      if (error || !data) throw unavailable();
      const messages=data.reverse().map(({id,role,content,job_ids})=>({id,role,content,job_ids}));
      return {conversation:thread,messages};
    },
    async appendTurn(id:string,after:number,message:string,answer:string,jobs:string[]) {
      const {data,error}=await db.rpc("append_demo_turn",{p_owner:user,p_conversation:id,p_after:after,
        p_user_text:message,p_answer:answer,p_jobs:jobs}).abortSignal(timeout());
      if (error) throw unavailable();
      if (data==="not_found") throw new MemoryError(404,"Conversation not found");
      if (data==="conflict") throw new MemoryError(409,"Another turn was saved. Reload this conversation and retry.");
      if (data!=="saved") throw unavailable();
    },
    async setFeedback(input:z.infer<typeof feedbackSchema>) {
      const {jobId,preference}=feedbackSchema.parse(input);
      if (preference==="neutral") {
        const {error}=await db.from("job_feedback").delete().eq("user_id",user).eq("job_id",jobId).abortSignal(timeout());
        if(error) throw unavailable();
      } else {
        const {error}=await db.from("job_feedback").insert({user_id:user,job_id:jobId,preference}).abortSignal(timeout());
        if(error?.code==="23503") throw new MemoryError(404,"Job or demo profile not found");
        if(error?.code==="23505") {
          const updated=await db.from("job_feedback").update({preference}).eq("user_id",user).eq("job_id",jobId)
            .select("job_id").abortSignal(timeout()).maybeSingle();
          if(updated.error) throw unavailable();
          if(!updated.data) throw new MemoryError(409,"Feedback changed concurrently. Retry the update.");
        } else if(error) throw unavailable();
      }
      return {jobId,preference};
    },
    async feedbackFor(ids:string[]) {
      if(!ids.length) return new Map<string,Vote>();
      const {data,error}=await db.from("job_feedback").select("job_id,preference")
        .eq("user_id",user).in("job_id",ids).abortSignal(timeout());
      if (error) throw unavailable();
      return new Map<string,Vote>(data.map(r=>[r.job_id,r.preference]));
    },
  };
}
export type DemoStore = ReturnType<typeof demoStore>;
