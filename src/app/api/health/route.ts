import { createServerSupabase } from "@/lib/db/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    // An empty but reachable jobs table is healthy. Read at most one ID.
    const { error } = await createServerSupabase()
      .from("jobs")
      .select("id")
      .limit(1)
      .abortSignal(AbortSignal.timeout(3000));
    if (!error) {
      return Response.json({ status: "ok" }, { headers });
    }
  } catch {
    // Configuration and transport failures share the same public response.
  }
  return Response.json({ status: "unavailable" }, { status: 503, headers });
}
