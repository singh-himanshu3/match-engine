import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { preferencePatch, profileSchema, type Profile } from "./preferences.ts";

// Chat may propose an edit. Only an explicit validated PATCH commits it.
export async function profileCommand(message:string,profile:Profile,signal:AbortSignal) {
  const show=/^(?:\/preferences|(?:please )?(?:show|list|read|what are) my (?:saved )?(?:preferences|profile))[.?! ]*$/i.test(message);
  const edit=/^(?:please\s+)?(?:remember\b|forget my\b|(?:save|update|change|remove|clear) my (?:saved |permanent |profile |preferences?\b))/i.test(message);
  if (!show && !edit) return null;
  const base={recommendedJobs:[],appliedConstraints:{},preferences:{},comparison:null,
    tools:[{name:"getUserPreferences",count:1,status:"ok"}]};
  if(show) return {...base,answer:"Here are your saved career preferences.",profile,steps:0,usage:null};
  const generated=await generateText({model:google(process.env.GEMINI_GENERATION_MODEL || "gemini-3.1-flash-lite"),
    instructions:"Propose a partial career-profile update for explicit confirmation. Use only the current user message. Omit unrelated keys. For removal use [] for lists, null for scalars. Salary minimum and currency must be provided or cleared together. Do not infer salary currency. If ambiguous, return an empty object for clarification.",
    prompt:message,output:Output.object({schema:profileSchema.partial()}),abortSignal:signal,maxRetries:0,maxOutputTokens:600});
  const patch=preferencePatch.safeParse(generated.output);
  return {...base,answer:patch.success ? "Review this proposed profile change. Submit it with PATCH /api/preferences to save it."
    : "Which saved field and value should change?", proposedPreferenceUpdate:patch.success ? patch.data : null,
    steps:1,usage:{inputTokens:generated.totalUsage.inputTokens,outputTokens:generated.totalUsage.outputTokens,
      totalTokens:generated.totalUsage.totalTokens}};
}
