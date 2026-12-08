import {measurements,type Timings} from "./timing.ts";
import {classified} from "./failures.ts";
import { GroundingError, runAgent } from "./career-agent.ts";
import { persistentChat, persistentRequest } from "../memory/conversation.ts";
import { readJson, privateAccess, memoryFailure, reply as json } from "../memory/http.ts";
import { MemoryError } from "../memory/store.ts";

export async function handleChat(request: Request, run = runAgent, permitted = privateAccess) {
  const start = performance.now();
  const persistent=Boolean(process.env.MATCHENGINE_DEMO_USER_ID);
  if (!permitted(request) || (persistent && !privateAccess(request))) return json({ error: "Authorization required" },401);
  let body: unknown;
  try { body=await readJson(request); } catch(error) { return memoryFailure(error); }
  const parsed = persistentRequest.safeParse(body);
  if (!parsed.success) return json({ error: "Invalid conversation" },400);
  const signal = AbortSignal.any([request.signal,AbortSignal.timeout(45_000)]);
  const stages:Timings={};
  try {
    const useMemory=parsed.data.persist ?? (!!parsed.data.conversationId || (persistent && !parsed.data.history.length));
    if (useMemory && !persistent) throw new MemoryError(503,"Private memory is not configured");
    const response = await measurements.run(stages,async()=>useMemory ? await persistentChat(parsed.data,signal,run)
      : await run({message:parsed.data.message,history:parsed.data.history,dataset:parsed.data.dataset},signal));
    return json({ ...response, timings:stages, elapsedMs: Math.round(performance.now() - start) });
  } catch (error) {
    // Only fixed categories and durations enter operational logs.
    const failure=classified(error);
    console.warn("chat_failure",{status:signal.aborted?504:error instanceof MemoryError?error.status:error instanceof GroundingError?502:failure?.status??503,
      category:signal.aborted?"deadline":error instanceof MemoryError?"memory":error instanceof GroundingError?"grounding":failure?.error??"unclassified",stages});
    if (signal.aborted) return json({ error: "Agent request timed out" },504);
    if (error instanceof MemoryError) return memoryFailure(error);
    if (error instanceof GroundingError) return json({ error: "Could not verify the agent response" },502);
    return json({error:failure?.error??"Career agent unavailable"},failure?.status??503);
  }
}
