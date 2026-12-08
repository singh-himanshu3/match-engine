"use client";
import Image from "next/image";
import { useState, useEffect, useRef, type ReactNode } from "react";
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch("/api/workspace/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) {
    const message = data.error ?? "Request failed";
    const next =
      res.status === 504
        ? " Retry later or run keyword search in the playground."
        : res.status === 503
          ? " Check the index monitor. If the model is unavailable, try keyword search."
          : "";
    throw Error(message + next);
  }
  return data;
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const ref = useRef<AbortController | null>(null);
  useEffect(() => () => ref.current?.abort(), []);
  async function run(fn: (s: AbortSignal) => Promise<void>) {
    if (ref.current) return;
    const c = new AbortController();
    ref.current = c;
    setBusy(true);
    setError("");
    try {
      await fn(c.signal);
    } catch (e) {
      setError(
        c.signal.aborted
          ? "Request canceled"
          : e instanceof Error
            ? e.message
            : "Request failed",
      );
    } finally {
      ref.current = null;
      setBusy(false);
    }
  }
  return { busy, error, run, cancel: () => ref.current?.abort() };
}
export function Frame({
  name,
  sub,
  cls,
  children,
}: {
  name: string;
  sub: string;
  cls: string;
  children: ReactNode;
}) {
  return (
    <section className={cls}>
      <header>
        <h1>{name}</h1>
        <p>{sub}</p>
      </header>
      {children}
    </section>
  );
}
export function Gate({ children }: { children: ReactNode }) {
  const [state, set] = useState("loading"),
    [code, C] = useState("");
  const a = useAction();
  useEffect(() => {
    api("session").then(
      () => set("open"),
      () => set("locked"),
    );
  }, []);
  if (state === "loading") return <p role="status">Opening workspace…</p>;
  if (state === "open") return <>{children}</>;
  return (
    <div className="hero">
      <Image src="/mark.svg" width="44" height="44" alt="" />
      <h2>Open your private workspace</h2>
      <p>
        Run <code>npm run workspace:access</code> in the project terminal and
        enter the five-minute access code.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void a.run(async () => {
            await api("login", "POST", { code });
            C("");
            set("open");
            window.dispatchEvent(new Event("workspace-change"));
          });
        }}
      >
        <label>
          Access code
          <input
            type="password"
            required
            value={code}
            onChange={(e) => C(e.target.value)}
          />
        </label>
        <div>
          <button className="primary" disabled={a.busy}>
            Unlock workspace
          </button>
        </div>
      </form>
      <p role="alert">{a.error}</p>
    </div>
  );
}
export function Fields({ data }: { data: object }) {
  return (
    <div className="row">
      {Object.entries(data)
        .filter(([, v]) => v != null && String(v) !== "")
        .map(([k, v]) => (
          <span className="pill" key={k}>
            {k.replace(/([A-Z])/g, " $1")} · {String(v)}
          </span>
        ))}
    </div>
  );
}
