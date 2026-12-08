import "server-only";
import {RetrievalFailure} from "../agents/failures.ts";
import { createServerSupabase } from "./server.ts";
import type { SearchJob } from "../ranking/fusion.ts";

export interface JobDetails extends SearchJob {
  postedAt: string|null; source: string; sourceJobId: string; canonicalUrl: string | null;
}

export const jobColumns = "id,title,company,description,requiredSkills:required_skills,location,workMode:work_mode,remoteCountries:remote_countries," +
    "currency:salary_currency,salaryMin:salary_min,salaryMax:salary_max,experienceMin:min_experience_years," +
    "experienceMax:max_experience_years,graduationYearMin:graduation_year_min,graduationYearMax:graduation_year_max," +
    "expiresAt:expires_at,isSynthetic:is_synthetic,postedAt:posted_at,source,sourceJobId:source_job_id,canonicalUrl:canonical_url";

export async function readJobs(ids: string[], signal: AbortSignal,dataset:"real"|"synthetic"="real") {
  const { data, error } = await createServerSupabase().from("jobs").select(
    jobColumns
  ).eq("is_synthetic",dataset==="synthetic").eq("active",true).in("id", ids).abortSignal(AbortSignal.any([signal,AbortSignal.timeout(10_000)])).returns<JobDetails[]>();
  if (error || !Array.isArray(data)) throw new RetrievalFailure("Job details unavailable");
  return data;
}
