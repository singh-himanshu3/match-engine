import { z } from "zod";
import type { Plan } from "../agents/contracts.ts";
import type { SearchRequest } from "../retrieval/request.ts";

const names = z.array(z.string().trim().min(1).max(100)).max(25);
export const profileSchema = z.strictObject({
  skills: names, graduation_year: z.int().min(1900).max(2200).nullable(),
  experience_years: z.number().min(0).max(100).multipleOf(0.1).nullable(),
  preferred_roles: names, preferred_locations: names,
  preferred_work_modes: z.array(z.enum(["remote","hybrid","onsite"])).max(3),
  target_salary_min: z.int().min(0).max(2147483647).nullable(),
  target_salary_currency: z.string().regex(/^[A-Za-z]{3}$/).toUpperCase().nullable(),
  required_technologies: names, excluded_technologies: names,
});
export const preferencePatch = profileSchema.partial().refine(p=>Object.keys(p).length>0,"Provide at least one field")
  .refine(p=>(p.target_salary_min === undefined) === (p.target_salary_currency === undefined) &&
    (p.target_salary_min === null) === (p.target_salary_currency === null),"Set or clear both salary fields together");
export type Profile = z.infer<typeof profileSchema>;

export const overridable = ["graduationYear","experienceYears","minSalary","requiredSkills","excludedSkills",
  "preferredRoles","preferredSkills","preferredLocations","preferredWorkModes"] as const;
export const overrideSchema = z.array(z.strictObject({
  field: z.enum(overridable), quote: z.string().trim().min(1).max(500),
})).max(overridable.length);
export type Overrides = z.infer<typeof overrideSchema>;

// The interpreter can remove an inherited field only with evidence from a user turn.
export function applyProfile(plan: Plan, profile: Profile, overrides: Overrides, userTurns: string[]) {
  const releaseIntent=/\b(ignore|skip|clear|remove|drop|any|allow|regardless|waive|forget|instead|fine|okay|ok|no longer|don't use|do not use)\b/i;
  const evidence=overrides.filter(o=>releaseIntent.test(o.quote) && userTurns.some(t=>t.includes(o.quote)));
  const scopeWords:Record<typeof overridable[number],RegExp>={
    graduationYear:/graduat|class of|cohort/i,experienceYears:/experience|seniority/i,minSalary:/salary|pay|compensation/i,
    requiredSkills:/required (skills|technologies)|technology requirements/i,excludedSkills:/excluded (skills|technologies)|exclusions/i,
    preferredRoles:/roles?|titles?/i,preferredSkills:/skills?|technologies/i,
    preferredLocations:/location|city|country/i,preferredWorkModes:/work.mode|remote|hybrid|onsite/i,
  };
  const omit=new Set(evidence.filter(o=>scopeWords[o.field].test(o.quote)).map(o=>o.field));
  function retainedSkills(field:"requiredSkills"|"excludedSkills",values:string[]) {
    const quotes=evidence.filter(o=>o.field===field).map(o=>o.quote.toLowerCase());
    const mentioned=values.filter(skill=>{
      const literal=skill.replace(/[.*+?^$(){}|[\]\\]/g,"\\$&");
      const pattern=new RegExp("(?:^|[^\\p{L}\\p{N}+#])"+literal+"(?![\\p{L}\\p{N}+#])","iu");
      return quotes.some(q=>pattern.test(q));
    });
    if(mentioned.length) return values.filter(s=>!mentioned.includes(s));
    return omit.has(field) ? [] : values;
  }
  const saved: SearchRequest["filters"] = {};
  if (!omit.has("graduationYear") && profile.graduation_year !== null) saved.graduationYear=profile.graduation_year;
  if (!omit.has("experienceYears") && profile.experience_years !== null) saved.experienceYears=profile.experience_years;
  if (!omit.has("minSalary") && profile.target_salary_min !== null && profile.target_salary_currency) {
    saved.minSalary=profile.target_salary_min; saved.currency=profile.target_salary_currency;
  }
  const filters = {...saved,...plan.filters};
  const mergeSkills = (savedSkills: string[], requested: string[] = [], opposite: string[] = []) =>
    [...new Set([...savedSkills.filter(s=>!opposite.some(t=>s.toLowerCase()===t.toLowerCase())),...requested])];
  const required = mergeSkills(retainedSkills("requiredSkills",profile.required_technologies),filters.requiredSkills,filters.excludedSkills);
  const excluded = mergeSkills(retainedSkills("excludedSkills",profile.excluded_technologies),filters.excludedSkills,filters.requiredSkills);
  if (required.length) filters.requiredSkills=required;
  if (excluded.length) filters.excludedSkills=excluded;
  const preferences = {
    preferredRoles:plan.preferences.preferredRoles ?? (omit.has("preferredRoles") ? [] : profile.preferred_roles),
    preferredSkills:plan.preferences.preferredSkills ?? (omit.has("preferredSkills") ? [] : profile.skills),
  };
  return {plan:{...plan,filters,preferences}, locations:omit.has("preferredLocations") ? [] : profile.preferred_locations,
    modes:omit.has("preferredWorkModes") ? [] : profile.preferred_work_modes};
}
