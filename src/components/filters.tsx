"use client";
import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Choice, fieldLabels } from "./product";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "./ui/sheet";
export type Filters = Record<string, string>;
const groups = [
  ["Location & work arrangement", "location", "country", "workMode"],
  ["Experience & education", "experienceYears", "graduationYear"],
  ["Compensation", "minSalary", "currency"],
  ["Technologies", "requiredSkills", "excludedSkills", "preferredSkills"],
];
export function requestFields(f: Filters) {
  const filters: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) {
    if (!v || k === "preferredSkills") continue;
    filters[k] = k.endsWith("Skills")
      ? v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : ["minSalary", "experienceYears", "graduationYear"].includes(k)
        ? Number(v)
        : k === "requireKnownExpiry"
          ? true
          : v;
  }
  return {
    filters,
    preferences: {
      preferredSkills:
        f.preferredSkills
          ?.split(",")
          .map((s) => s.trim())
          .filter(Boolean) ?? [],
    },
  };
}
export function FilterDrawer({
  filters,
  apply,
  open,
  setOpen,
}: {
  filters: Filters;
  apply: (f: Filters) => void;
  open: boolean;
  setOpen: (b: boolean) => void;
}) {
  const [draft, D] = useState(filters),
    [err, E] = useState("");
  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        D(filters);
        E("");
        setOpen(v);
      }}
    >
      <SheetTrigger asChild>
        <Button variant="outline">
          <SlidersHorizontal />
          Filters {Object.keys(filters).length || ""}
        </Button>
      </SheetTrigger>
      <SheetContent className="filterdrawer">
        <SheetHeader>
          <SheetTitle>Search filters</SheetTitle>
          <SheetDescription>
            Apply requirements to this search only.
          </SheetDescription>
        </SheetHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (Boolean(draft.minSalary) !== Boolean(draft.currency)) {
              E("Enter both an annual salary and its currency.");
              return;
            }
            apply(
              Object.fromEntries(
                Object.entries(draft).filter(([, v]) => v.trim()),
              ),
            );
            setOpen(false);
          }}
        >
          {groups.map(([title, ...keys]) => (
            <fieldset key={title}>
              <legend>{title}</legend>
              <div className="formgrid">
                {keys.map((k) => (
                  <label key={k}>
                    {fieldLabels[k]}
                    {k === "workMode" ? (
                      <Choice
                        label="Work arrangement"
                        value={draft[k] || "Any"}
                        items={["Any", "remote", "hybrid", "onsite"]}
                        onChange={(v) =>
                          D({ ...draft, [k]: v === "Any" ? "" : v })
                        }
                      />
                    ) : (
                      <Input
                        value={draft[k] ?? ""}
                        onChange={(e) => D({ ...draft, [k]: e.target.value })}
                        type={
                          [
                            "minSalary",
                            "experienceYears",
                            "graduationYear",
                          ].includes(k)
                            ? "number"
                            : "text"
                        }
                        min={0}
                        step={k === "experienceYears" ? "any" : 1}
                        placeholder={
                          {
                            location: "e.g. Bengaluru",
                            country: "IN",
                            currency: "INR",
                            minSalary: "Annual amount",
                            requiredSkills: "Go, SQL",
                            excludedSkills: "Java",
                            preferredSkills: "Python",
                          }[k as "location"]
                        }
                      />
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={!!draft.requireKnownExpiry}
              onChange={(e) =>
                D({
                  ...draft,
                  requireKnownExpiry: e.target.checked ? "yes" : "",
                })
              }
            />
            Require a published closing date
          </label>
          <p role="alert">{err}</p>
          <div className="row">
            <Button type="button" variant="outline" onClick={() => D({})}>
              Clear filters
            </Button>
            <Button type="submit">Apply filters</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
export function Chips({
  filters,
  apply,
}: {
  filters: Filters;
  apply: (f: Filters) => void;
}) {
  return (
    <div className="chips">
      {Object.entries(filters).map(([k, v]) => (
        <button
          key={k}
          aria-label={"Remove " + fieldLabels[k]}
          onClick={() => {
            const next = { ...filters };
            delete next[k];
            if (k === "currency" || k === "minSalary") {
              delete next.currency;
              delete next.minSalary;
            }
            apply(next);
          }}
        >
          {fieldLabels[k]} · {v}
          <X size={12} />
        </button>
      ))}
    </div>
  );
}
