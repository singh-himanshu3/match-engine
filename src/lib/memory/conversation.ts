import { z } from "zod";
import { runAgent } from "../agents/career-agent.ts";
import { chatRequest } from "../agents/contracts.ts";
import { demoStore, MemoryError, type StoredMessage } from "./store.ts";
import { profileCommand } from "./profile-command.ts";

export const persistentRequest=chatRequest.extend({conversationId:z.uuid().optional(),persist:z.boolean().optional()})
  .refine(r=>!(r.conversationId && r.persist===false),"A conversation ID requires persistent mode");
export function recentContext(messages:StoredMessage[]) {
  return messages.slice(-8).map(m=>{
    const refs=m.job_ids.length ? "\nVerified listing IDs in displayed order: "+m.job_ids.join(", ") : "";
    return {role:m.role,content:m.content.slice(0,2000-refs.length)+refs};
  });
}

export async function persistentChat(input:z.infer<typeof persistentRequest>,signal:AbortSignal,run=runAgent,store=demoStore()) {
  if(input.history.length) throw new MemoryError(400,"Resume with conversationId instead of client history");
  const [profile,page]=await Promise.all([store.getUserPreferences(),
    input.conversationId ? store.history(input.conversationId,8) : Promise.resolve(null)]);
  const history=recentContext(page?.messages ?? []);
  const result=await profileCommand(input.message,profile,signal)
    ?? await run({message:input.message,history,dataset:input.dataset},signal,undefined,undefined,{profile,feedbackFor:store.feedbackFor});
  const id=page?.conversation.id ?? (await store.createConversation(input.message.slice(0,120))).id;
  await store.appendTurn(id,page?.messages.at(-1)?.id ?? 0,input.message,result.answer,result.recommendedJobs.map(j=>j.job.id));
  return {...result,conversationId:id};
}
