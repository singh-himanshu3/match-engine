import { z } from "zod";

const label = z.string().trim().min(1).max(100);
const labels = z.array(label).max(25);
export const eligibilityFilters = z.strictObject({
  graduationYear: z.int().min(1900).max(2200).optional(),
  experienceYears: z.number().min(0).max(100).optional(),
  requiredSkills: labels.optional(),
  excludedSkills: labels.optional(),
  country: z.string().trim().regex(/^[a-z]{2}$/i).toUpperCase().optional(),
  location: label.optional(),
  workMode: z.enum(["remote", "hybrid", "onsite"]).optional(),
  minSalary: z.int().min(0).max(2147483647).optional(),
  currency: z.string().trim().regex(/^[a-z]{3}$/i).toUpperCase().optional(),
  requireKnownExpiry: z.boolean().optional(),
}).refine(f => (f.minSalary === undefined) === (f.currency === undefined), {
  message: "Supply minSalary and currency together",
});

export const preferencesSchema = z.strictObject({ preferredRoles: labels.optional(), preferredSkills: labels.optional() });
export const searchRequest = z.strictObject({
  dataset: z.enum(["real","synthetic"]).optional(),
  query: z.string().trim().min(1).max(500).regex(/[\p{L}\p{N}]/u, "Enter a word or number"),
  mode: z.enum(["keyword", "semantic", "hybrid"]).default("hybrid"),
  filters: eligibilityFilters.default({}),
  preferences: preferencesSchema.default({}),
  limit: z.int().min(1).max(25).default(10),
  candidatePool: z.int().min(1).max(100).default(50),
}).refine(r => r.candidatePool >= r.limit, { message: "candidatePool must cover limit", path: ["candidatePool"] });

export type SearchRequest = z.infer<typeof searchRequest>;
