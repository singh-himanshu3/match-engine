import { NextRequest, NextResponse } from "next/server";
import { valid, ticket } from "@/lib/ui/session";
import { handleChat } from "@/lib/agents/chat";
import { handleSearch } from "@/lib/retrieval/search";
import { memoryEndpoint, memoryFailure, readJson } from "@/lib/memory/http";
import { jobColumns } from "@/lib/db/job-details";
import { createServerSupabase } from "@/lib/db/server";
import { boards } from "@/lib/ingestion/greenhouse";
import { MODEL, DOCUMENT_CONFIG } from "@/lib/ai/embeddings";
async function route(
  req: NextRequest,
  ctx: RouteContext<"/api/workspace/[...path]">,
) {
  const path = (await ctx.params).path.join("/"),
    key = process.env.MATCHENGINE_API_TOKEN ?? "";
  const reject = (status: number, error: string) =>
    Response.json({ error }, { status });
  if (
    req.method !== "GET" &&
    req.headers.get("origin") !==
      req.nextUrl.protocol + "//" + req.headers.get("host")
  )
    return reject(403, "Invalid origin");
  if (path === "login" && req.method === "POST") {
    const data = await readJson(req).catch(() => null);
    if (
      !data ||
      typeof data !== "object" ||
      !("code" in data) ||
      !valid(String(data.code), "login", key)
    )
      return reject(401, "Invalid or expired access code");
    const res = NextResponse.json({ ok: true });
    res.cookies.set(
      "me_session",
      ticket("session", Date.now() + 8 * 3600000, key),
      {
        httpOnly: true,
        sameSite: "strict",
        secure: req.nextUrl.protocol === "https:",
        path: "/api/workspace",
        maxAge: 28800,
      },
    );
    return res;
  }
  if (!valid(req.cookies.get("me_session")?.value ?? "", "session", key))
    return reject(401, "Unlock the private workspace");
  if (path === "logout" && req.method === "POST") {
    const res = NextResponse.json({ ok: true });
    res.cookies.set("me_session", "", { path: "/api/workspace", maxAge: 0 });
    return res;
  }
  try {
    if (req.method === "GET" && path === "session")
      return Response.json({ open: true });
    const db = createServerSupabase();
    if (req.method === "GET" && path === "votes") {
      const { data, error } = await db
        .from("job_feedback")
        .select("job_id,preference")
        .eq("user_id", process.env.MATCHENGINE_DEMO_USER_ID)
        .abortSignal(req.signal);
      if (error) throw error;
      return Response.json(
        Object.fromEntries(data.map((row) => [row.job_id, row.preference])),
      );
    }
    if (req.method === "GET" && (path === "browse" || path === "interested")) {
      const saved = path === "interested";
      let query = db
        .from("jobs")
        .select(
          jobColumns + (saved ? ",job_feedback!inner(preference,user_id)" : ""),
        )
        .eq("active", true)
        .eq("is_synthetic", false)
        .or("expires_at.is.null,expires_at.gt." + new Date().toISOString())
        .order("posted_at", { ascending: false, nullsFirst: false })
        .order("id");
      if (saved)
        query = query
          .eq("job_feedback.preference", "interested")
          .eq("job_feedback.user_id", process.env.MATCHENGINE_DEMO_USER_ID);
      for (const key of ["company", "location", "work_mode"]) {
        const value = req.nextUrl.searchParams.get(key);
        if (value) query = query.eq(key, value.slice(0, 150));
      }
      const { data, error } = await query
        .limit(saved ? 1000 : 24)
        .abortSignal(req.signal);
      if (error) throw error;
      return Response.json(
        data.map((row) => {
          const clean = { ...(row as unknown as Record<string, unknown>) };
          delete clean.job_feedback;
          return clean;
        }),
      );
    }
    if (req.method === "GET" && path === "threads") {
      const { data, error } = await db
        .from("conversations")
        .select("id,title")
        .eq("user_id", process.env.MATCHENGINE_DEMO_USER_ID)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return Response.json(data);
    }
    if (req.method === "GET" && path === "index") {
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await db
          .from("jobs")
          .select(
            "id,title,location,posted_at,canonical_url,company,is_synthetic,embedding_current,embedding_model,embedding_config,active,expires_at,last_seen_at,salary_min,min_experience_years,work_mode,required_skills",
          )
          .order("id")
          .range(offset, offset + 499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) break;
      }
      const real = rows.filter(
        (j) =>
          !j.is_synthetic &&
          j.active &&
          (!j.expires_at || Date.parse(j.expires_at) > Date.now()),
      );
      const current = real.filter(
        (j) =>
          j.embedding_current &&
          j.embedding_model === MODEL &&
          j.embedding_config === DOCUMENT_CONFIG,
      ).length;
      const counts = new Map<string, number>();
      for (const job of real)
        if (
          !/^(hybrid|remote|in[- ]office|on[- ]?site|unspecified|distributed)$/i.test(
            job.location.trim(),
          )
        )
          counts.set(job.location, (counts.get(job.location) ?? 0) + 1);
      const locations = [...counts]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 6)
        .map(([name, count]) => ({ name, count }));
      const recent = real
        .filter((j) => j.posted_at)
        .sort((a, b) => Date.parse(b.posted_at) - Date.parse(a.posted_at))
        .slice(0, 6)
        .map(({ id, title, company, location, posted_at, canonical_url }) => ({
          id,
          title,
          company,
          location,
          posted_at,
          canonical_url,
        }));
      return Response.json({
        locations,
        recent,
        active: real.length,
        current,
        pending: real.length - current,
        synthetic: rows.filter((j) => j.is_synthetic).length,
        sources: Object.entries(boards).map(([board, company]) => ({
          board,
          company,
          count: real.filter((j) => j.company === company).length,
          modes: ["remote", "hybrid", "onsite", null].map(
            (mode) =>
              real.filter((j) => j.company === company && j.work_mode === mode)
                .length,
          ),
        })),
        seen:
          real
            .map((j) => j.last_seen_at)
            .filter(Boolean)
            .sort()
            .at(-1) ?? null,
        missing: {
          salary: real.filter((j) => j.salary_min == null).length,
          experience: real.filter((j) => j.min_experience_years == null).length,
          workMode: real.filter((j) => !j.work_mode).length,
          skills: real.filter((j) => !j.required_skills?.length).length,
        },
      });
    }
    const internal = new Request(req.url, {
      method: req.method,
      signal: req.signal,
      body:
        req.method === "GET" ? undefined : JSON.stringify(await readJson(req)),
      headers: { authorization: "Bearer " + key },
    });
    if (req.method === "POST" && path === "chat") return handleChat(internal);
    if (req.method === "POST" && path === "search")
      return handleSearch(internal);
    if (path === "preferences" && ["GET", "PATCH"].includes(req.method))
      return memoryEndpoint(internal, "preferences");
    if (path === "feedback" && req.method === "PUT")
      return memoryEndpoint(internal, "feedback");
    if (req.method === "GET" && /^threads\/[a-f0-9-]{36}$/.test(path))
      return memoryEndpoint(internal, "conversations", path.split("/")[1]);
    return reject(404, "Unknown workspace operation");
  } catch (error) {
    return memoryFailure(error);
  }
}
export { route as POST, route as GET, route as PATCH, route as PUT };
