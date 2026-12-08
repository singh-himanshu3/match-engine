import { z } from "zod";
import { eligibilityFilters, preferencesSchema, searchRequest } from "../retrieval/request.ts";

const message = z.string().trim().min(1).max(2000);
export const chatRequest = z.strictObject({
  message,
  dataset: z.enum(["real","synthetic"]).optional(),
  history: z.array(z.strictObject({ role: z.enum(["user","assistant"]), content: message })).max(8).default([]),
});
export type ChatRequest = z.infer<typeof chatRequest>;
export const planSchema = z.strictObject({
  action: z.enum(["search","details","compare","clarify"]).describe("The final deliverable. For 'find jobs then compare', choose compare; search is its first step. For a fact about one named listing, choose details."),
  query: z.string().trim().min(1).max(500),
  filters: eligibilityFilters,
  preferences: preferencesSchema,
  focus: z.enum(["overview","salary","graduation","experience","skills","workMode"]),
  clarification: z.enum(["none","currency","location","listing","requirements","unsupported"]),
});
export type Plan = z.infer<typeof planSchema>;
export const searchArgs = searchRequest.safeExtend({ limit: z.int().min(1).max(8).default(5) });
export const detailsArgs = z.strictObject({ id: z.uuid() });
export const compareArgs = z.strictObject({ ids: z.array(z.uuid()).min(2).max(5)
  .refine(ids => new Set(ids).size === ids.length, "Select distinct jobs") });
export const presentArgs = z.strictObject({ ids: z.array(z.uuid()).max(8) });
