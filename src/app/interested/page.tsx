"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { Frame, Gate, api } from "@/components/workspace";
import { Empty, Loading } from "@/components/product";
import { Job } from "@/components/job";
import type { SearchJob } from "@/lib/ranking/fusion";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
function Library() {
  const [jobs, J] = useState<SearchJob[]>(),
    [error, E] = useState(""),
    [selected, S] = useState<string[]>([]);
  useEffect(() => {
    api<SearchJob[]>("interested")
      .then(J)
      .catch((e) => E(e.message));
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!jobs) return <Loading />;
  if (!jobs.length)
    return (
      <Empty
        title="Build your shortlist"
        detail="Save an opening with the bookmark button. Active jobs you’re interested in will appear here."
      >
        <Link className="primary button" href="/discover">
          Discover jobs
        </Link>
      </Empty>
    );
  return (
    <div className="stack">
      <div className="row spread">
        <h2>{jobs.length} saved openings</h2>
        <Dialog>
          <DialogTrigger asChild>
            <Button disabled={selected.length !== 2}>
              Compare selected ({selected.length}/2)
            </Button>
          </DialogTrigger>
          <DialogContent className="compareDialog">
            <DialogTitle>Compare openings</DialogTitle>
            <DialogDescription>
              Published details from your shortlist.
            </DialogDescription>
            <div className="jobgrid">
              {jobs
                .filter((j) => selected.includes(j.id))
                .map((j) => (
                  <Job key={j.id} job={j} />
                ))}
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <div className="jobgrid">
        {jobs.map((j) => (
          <div key={j.id}>
            <Job
              job={j}
              feedback
              vote="interested"
              onVote={() => {
                J((current) => current?.filter((x) => x.id !== j.id));
                S((current) => current.filter((x) => x !== j.id));
              }}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={selected.includes(j.id)}
                disabled={selected.length === 2 && !selected.includes(j.id)}
                onChange={(e) =>
                  S(
                    e.target.checked
                      ? [...selected, j.id]
                      : selected.filter((x) => x !== j.id),
                  )
                }
              />
              Select for comparison
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}
export default function Page() {
  return (
    <Frame
      name="Interested jobs"
      sub="Revisit saved roles and compare your options."
      cls="library"
    >
      <Gate>
        <Library />
      </Gate>
    </Frame>
  );
}
