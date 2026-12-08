import { createHash } from "node:crypto";

export interface JobTextFields {
  title: string;
  company: string;
  description: string;
  required_skills: string[];
}

function clean(text: string) {
  return text.normalize("NFC").trim().replace(/\s+/gu, " ");
}

export function jobText(job: JobTextFields) {
  const skills = job.required_skills.map((skill) => clean(skill).toLowerCase()).filter(Boolean);
  return [
    `Title: ${clean(job.title)}`,
    `Company: ${clean(job.company)}`,
    `Description: ${clean(job.description)}`,
    `Skills: ${[...new Set(skills)].sort().join(", ")}`,
  ].join("\n");
}

export function contentHash(text: string) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
