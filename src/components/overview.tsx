"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  MapPin,
  BriefcaseBusiness,
  Building2,
  Bookmark,
  Compass,
} from "lucide-react";
import { Gate, api } from "./workspace";
import { Loading, SearchBox } from "./product";
import { Button } from "./ui/button";
import { Mark } from "./job";
interface Index {
  active: number;
  sources: { company: string; count: number; modes: number[] }[];
  locations: { name: string; count: number }[];
  recent: {
    id: string;
    title: string;
    company: string;
    location: string;
    posted_at: string;
    canonical_url: string | null;
  }[];
}
function Home() {
  const [data, D] = useState<Index>(),
    [saved, S] = useState(0),
    [error, E] = useState(""),
    [q, Q] = useState("");
  const router = useRouter();
  useEffect(() => {
    Promise.all([api<Index>("index"), api<unknown[]>("interested")])
      .then(([i, s]) => {
        D(i);
        S(s.length);
      })
      .catch((e) => E(e.message));
  }, []);
  if (!data) return error ? <p role="alert">{error}</p> : <Loading />;
  const companies = data.sources.slice().sort((a, b) => b.count - a.count);
  const counts = [0, 1, 2, 3].map((i) =>
    companies.reduce((sum, c) => sum + c.modes[i], 0),
  );
  return (
    <div className="seek-home">
      <header className="homehead">
        <div>
          <h1>Career overview</h1>
          <p>Your openings, companies and shortlist in one place.</p>
        </div>
        <Link className="button" href="/agent">
          Ask career agent <ArrowUpRight size={15} />
        </Link>
      </header>
      <section className="launch">
        <div>
          <span className="op-icon">
            <Compass />
          </span>
          <h2>Find your next engineering role</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              router.push(
                "/discover" +
                  (q.trim() ? "?q=" + encodeURIComponent(q.trim()) : ""),
              );
            }}
          >
            <SearchBox
              aria-label="Find an opening"
              placeholder="Search roles, skills or technologies"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            <Button>
              Discover jobs <ArrowRight />
            </Button>
          </form>
        </div>
        <div className="landscape">
          <h3>Work arrangements</h3>
          <div className="distribution">
            {counts.map((n, i) => (
              <i
                key={i}
                className={"color" + i}
                style={{ flex: n, display: n ? "block" : "none" }}
              />
            ))}
          </div>
          <div className="distlabels">
            {["Remote", "Hybrid", "Onsite", "Unspecified"].map((s, i) => (
              <span key={s}>
                <i className={"color" + i} />
                {s}
                <b>{counts[i]}</b>
              </span>
            ))}
          </div>
        </div>
      </section>
      <div className="snapshot">
        {[
          { v: data.active, s: "Active openings", I: BriefcaseBusiness },
          {
            v: companies.filter((c) => c.count).length,
            s: "Hiring companies",
            I: Building2,
          },
          { v: saved, s: "Interested jobs", I: Bookmark },
        ].map(({ v, s, I }) => (
          <div key={s}>
            <I />
            <div>
              <small>{s}</small>
              <strong>{v}</strong>
            </div>
          </div>
        ))}
      </div>
      <div className="homecols">
        <section className="module">
          <div className="modulehead">
            <h2>Latest openings</h2>
            <Link href="/discover">
              View all <ArrowRight size={14} />
            </Link>
          </div>
          {data.recent.map((j) => (
            <div className="opening" key={j.id}>
              <Mark company={j.company} />
              <div>
                <h3>{j.title}</h3>
                <small>
                  {j.company} · {j.location}
                </small>
              </div>
              {j.canonical_url && /^https?:\/\//i.test(j.canonical_url) && (
                <a
                  aria-label={"Apply for " + j.title}
                  href={j.canonical_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ArrowUpRight size={17} />
                </a>
              )}
            </div>
          ))}
        </section>
        <section className="module">
          <div className="modulehead">
            <h2>Hiring companies</h2>
            <small>Open roles</small>
          </div>
          {companies.map((c) => (
            <Link
              key={c.company}
              href={"/discover?company=" + encodeURIComponent(c.company)}
              className="companyrow"
            >
              <span>{c.company}</span>
              <i>
                <b
                  style={{
                    width:
                      (c.count / Math.max(1, companies[0].count)) * 100 + "%",
                  }}
                />
              </i>
              <strong>{c.count}</strong>
            </Link>
          ))}
        </section>
      </div>
      <section>
        <h2>Explore by location</h2>
        <div className="locationlinks">
          {data.locations.map((l) => (
            <Link
              key={l.name}
              href={"/discover?location=" + encodeURIComponent(l.name)}
            >
              <MapPin size={15} />
              {l.name}
              <b>{l.count}</b>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
export function Overview() {
  return (
    <Gate>
      <Home />
    </Gate>
  );
}
