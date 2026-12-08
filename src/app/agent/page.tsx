"use client";
import { Suspense, useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowUp,
  Square,
  Sparkles,
  ArrowUpRight,
  Compass,
  MapPin,
  Columns2,
  Search,
} from "lucide-react";
import { api, Gate, useAction } from "@/components/workspace";
import { Job, useVotes } from "@/components/job";
import { Button } from "@/components/ui/button";
import {
  Empty,
  Loading,
  seekerText,
  describeFields,
} from "@/components/product";
import {
  recordDiagnostic,
  type Diagnostic,
} from "@/components/diagnostic-data";
import { starters } from "@/lib/agents/starters";
import type { runAgent } from "@/lib/agents/career-agent";
type Reply = Awaited<ReturnType<typeof runAgent>> &
  Diagnostic & {
    conversationId: string;
    profile?: object;
    proposedPreferenceUpdate?: object;
  };
function ProfileConfirmation({ patch }: { patch: object }) {
  const action = useAction(),
    [saved, setSaved] = useState(false);
  return (
    <div>
      <Button
        variant="outline"
        disabled={saved || action.busy}
        onClick={() =>
          action.run(async (signal) => {
            await api("preferences", "PATCH", patch, signal);
            setSaved(true);
          })
        }
      >
        {saved ? "Preferences saved" : "Save proposed changes"}
      </Button>
      {action.error && (
        <p role="alert">Could not save these changes. Please try again.</p>
      )}
    </div>
  );
}
function chatError(error: string) {
  if (!error) return "";
  if (/cancel/i.test(error))
    return "Request canceled. Your draft is ready to edit.";
  if (/timeout|deadline|timed out/i.test(error))
    return "The search took too long. Try again or browse Discover jobs.";
  if (/unlock|unauthor/i.test(error))
    return "Unlock your workspace to continue.";
  return "The career agent is temporarily unavailable. Try again or browse Discover jobs.";
}
type Msg = { role: string; content: string; result?: Reply };
const icons = [Compass, MapPin, Columns2, Search];
function Thread({ thread }: { thread: string | null }) {
  const [messages, M] = useState<Msg[]>([]),
    [draft, D] = useState(""),
    [pending, P] = useState(""),
    [error, H] = useState(""),
    [loading, L] = useState(!!thread),
    [votes, V] = useVotes();
  const id = useRef(thread),
    a = useAction(),
    text = useRef<HTMLTextAreaElement>(null),
    stream = useRef<HTMLDivElement>(null),
    follow = useRef(true);
  useEffect(() => {
    if (!thread) return;
    let live = true;
    const ctrl = new AbortController();
    api<{ messages: Msg[] }>(
      "threads/" + thread + "?limit=50",
      "GET",
      undefined,
      ctrl.signal,
    )
      .then((r) => {
        if (live) M(r.messages);
      })
      .catch(() => {
        if (live) H("Could not open this conversation.");
      })
      .finally(() => {
        if (live) L(false);
      });
    return () => {
      live = false;
      ctrl.abort();
    };
  }, [thread]);
  useEffect(() => {
    if (follow.current && stream.current)
      stream.current.scrollTop = stream.current.scrollHeight;
  }, [messages, pending]);
  function edit(s: string) {
    D(s);
    text.current?.focus();
  }
  function send(message: string, shown = message) {
    if (!message.trim() || a.busy || loading || error) return;
    void a.run(async (signal) => {
      P(shown);
      follow.current = true;
      try {
        const r = await api<Reply>(
          "chat",
          "POST",
          {
            message,
            persist: true,
            ...(id.current ? { conversationId: id.current } : {}),
          },
          signal,
        );
        id.current = r.conversationId;
        M((old) => [
          ...old,
          { role: "user", content: shown },
          { role: "assistant", content: r.answer, result: r },
        ]);
        D("");
        recordDiagnostic(r);
        window.dispatchEvent(
          new CustomEvent("workspace-change", {
            detail: { thread: r.conversationId },
          }),
        );
      } finally {
        P("");
      }
    });
  }
  return (
    <section className="chatcanvas">
      <div
        ref={stream}
        className="chatstream"
        onScroll={(e) => {
          const t = e.currentTarget;
          follow.current = t.scrollHeight - t.scrollTop - t.clientHeight < 100;
        }}
      >
        {loading ? (
          <Loading />
        ) : error ? (
          <p role="alert">{error}</p>
        ) : !messages.length && !pending ? (
          <div className="welcome">
            <div className="assistant-icon">
              <Sparkles size={27} />
            </div>
            <h1>Where would you like to work?</h1>
            <p>Share a role, skill or location to find openings that fit.</p>
            <div className="startergrid">
              {starters.map((s, i) => {
                const I = icons[i];
                return (
                  <button key={s.message} onClick={() => edit(s.message)}>
                    <I size={18} />
                    {s.message.replace(" by keyword", "")}
                    <ArrowUpRight size={14} />
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          messages.map((m, i) => {
            const r = m.result;
            if (m.role === "user")
              return (
                <div key={i} className="bubble">
                  {seekerText(m.content)}
                </div>
              );
            const zero = r?.tools?.some(
              (t) =>
                t.name === "searchJobs" && t.status === "ok" && t.count === 0,
            );
            const constraints = describeFields(r?.appliedConstraints ?? {});
            return (
              <section key={i} className="assistantTurn">
                <div className="byline">
                  <Sparkles size={15} /> Career agent
                </div>
                {zero ? (
                  <Empty
                    title="No openings meet this search"
                    detail={
                      constraints.length
                        ? "The search required " +
                          constraints.join("; ") +
                          ". Unpublished details cannot confirm eligibility."
                        : "There were no results for the requested role and requirements."
                    }
                  >
                    <Button
                      variant="outline"
                      onClick={() => edit("Change my search requirements: ")}
                    >
                      Revise requirements
                    </Button>
                    <Link href="/preferences">Review preferences</Link>
                  </Empty>
                ) : r?.recommendedJobs.length ? (
                  <>
                    {r.tools?.some(
                      (t) =>
                        t.name === "getJobDetails" || t.name === "compareJobs",
                    ) && (
                      <p className="message">
                        {seekerText(m.content).replace(
                          / Apply: https?:\/\/\S+/g,
                          "",
                        )}
                      </p>
                    )}
                    <p>
                      {r.comparison
                        ? "Compare the published details below."
                        : "I found " +
                          r.recommendedJobs.length +
                          " current opening" +
                          (r.recommendedJobs.length === 1 ? "" : "s") +
                          " for your request."}
                    </p>
                    <div className={r.comparison ? "jobgrid" : "stack"}>
                      {r.recommendedJobs.map((h) => (
                        <Job
                          key={h.job.id}
                          job={h.job}
                          vote={votes[h.job.id]}
                          onVote={V}
                          feedback
                          reason={
                            h.scoreBreakdown?.roleMatch
                              ? "Matches your preferred role."
                              : h.scoreBreakdown?.skillCoverage
                                ? "Includes skills you prefer."
                                : constraints.length
                                  ? "Meets your applied requirements."
                                  : undefined
                          }
                        />
                      ))}
                    </div>
                    {r.recommendedJobs.length >= 2 && !r.comparison && (
                      <Button
                        variant="outline"
                        onClick={() =>
                          send(
                            "Compare these listings: " +
                              r.recommendedJobs
                                .slice(0, 2)
                                .map((h) => h.job.id)
                                .join(" and "),
                            "Compare the first two recommendations.",
                          )
                        }
                      >
                        <Columns2 />
                        Compare first two roles
                      </Button>
                    )}
                  </>
                ) : (
                  <p className="message">{seekerText(m.content)}</p>
                )}
                {r && (
                  <div className="chips">
                    {[
                      ...constraints,
                      ...describeFields(r.preferences ?? {}).map(
                        (s) => "Preference · " + s,
                      ),
                      ...describeFields(
                        r.profile ?? r.proposedPreferenceUpdate ?? {},
                      ),
                    ].map((s) => (
                      <span className="pill" key={s}>
                        {s}
                      </span>
                    ))}
                  </div>
                )}
                {r?.proposedPreferenceUpdate && (
                  <ProfileConfirmation patch={r.proposedPreferenceUpdate} />
                )}
              </section>
            );
          })
        )}
        {pending && (
          <>
            <div className="bubble">{pending}</div>
            <p role="status">Looking for an answer…</p>
          </>
        )}
      </div>
      <div className="composerZone">
        <p role="alert">{chatError(a.error)}</p>
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <textarea
            ref={text}
            value={draft}
            onChange={(e) => D(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                send(draft);
              }
            }}
            aria-label="Message the career agent"
            placeholder="Ask about a role, skill or location…"
            maxLength={2000}
          />
          {a.busy ? (
            <Button
              type="button"
              aria-label="Cancel request"
              onClick={(event) => {
                event.preventDefault();
                a.cancel();
              }}
            >
              <Square size={16} />
            </Button>
          ) : (
            <Button
              disabled={!draft.trim() || loading || !!error}
              aria-label="Send message"
            >
              <ArrowUp />
            </Button>
          )}
        </form>
        <small>Enter to send · Shift + Enter for a new line</small>
      </div>
    </section>
  );
}
function Conversation() {
  const p = useSearchParams();
  return <Thread key={p.toString()} thread={p.get("thread")} />;
}
export default function Page() {
  return (
    <Gate>
      <Suspense fallback={<Loading />}>
        <Conversation />
      </Suspense>
    </Gate>
  );
}
