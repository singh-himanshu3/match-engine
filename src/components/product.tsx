"use client";
import { Search, Inbox, Info } from "lucide-react";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "./ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./ui/tooltip";
import { Input } from "./ui/input";
import { Skeleton } from "./ui/skeleton";
import type { ComponentProps, ReactNode } from "react";
export function Choice({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: readonly string[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((v) => (
          <SelectItem key={v} value={v}>
            {v}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export function SearchBox(props: ComponentProps<"input">) {
  return (
    <div className="searchbox">
      <Search size={18} />
      <Input type="search" {...props} />
    </div>
  );
}
export function Empty({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Inbox size={26} />
      <h2>{title}</h2>
      <p>{detail}</p>
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status" aria-label="Loading">
      <Skeleton />
      <Skeleton />
      <Skeleton />
    </div>
  );
}
export function Hint({ label, text }: { label: string; text: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button className="icononly" aria-label={label}>
            <Info size={15} />
          </button>
        </TooltipTrigger>
        <TooltipContent>{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
export const fieldLabels: Record<string, string> = {
  location: "Location",
  country: "Country code",
  workMode: "Work arrangement",
  graduationYear: "Graduation year",
  experienceYears: "Years of experience",
  minSalary: "Minimum annual salary",
  currency: "Currency",
  requiredSkills: "Required technologies",
  excludedSkills: "Excluded technologies",
  requireKnownExpiry: "Published closing date",
  preferredSkills: "Preferred skills",
  preferredRoles: "Preferred roles",
  preferredLocations: "Preferred locations",
  preferredWorkModes: "Preferred work arrangements",
  skills: "Skills",
  graduation_year: "Graduation year",
  experience_years: "Years of experience",
  target_salary_min: "Minimum annual salary",
  target_salary_currency: "Currency",
  required_technologies: "Required technologies",
  excluded_technologies: "Excluded technologies",
  preferred_roles: "Preferred roles",
  preferred_locations: "Preferred locations",
  preferred_work_modes: "Preferred work arrangements",
};
export function describeFields(fields: object) {
  return Object.entries(fields)
    .filter(([, v]) => v != null && String(v) !== "")
    .map(
      ([k, v]) =>
        (fieldLabels[k] ?? k) +
        " · " +
        (Array.isArray(v) ? v.join(", ") : v === true ? "Required" : String(v)),
    );
}
export function seekerText(text: string) {
  return text
    .replace(
      /Compare these listings: [0-9a-f-]{36} and [0-9a-f-]{36}/gi,
      "Compare the first two recommendations.",
    )
    .replace(
      /\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi,
      "the selected listing",
    )
    .replace(
      /Submit it with PATCH \/api\/preferences to save it\./g,
      "Review your saved preferences to make this change.",
    );
}
