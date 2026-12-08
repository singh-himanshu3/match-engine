import { randomBytes, randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { z } from "zod";
import { createServerSupabase } from "../src/lib/db/server.ts";

// This CLI provisions a backend identity. It does not send email or retain a password.
try {
  const db = createServerSupabase();
  let owner = process.env.MATCHENGINE_DEMO_USER_ID?.trim();
  if (!owner) {
    const { data,error } = await db.auth.admin.createUser({
      email: `matchengine-${randomUUID()}@example.invalid`, email_confirm: true,
      password: randomBytes(48).toString("base64url"), app_metadata: { matchengine_demo: true },
    });
    if (error || !data.user) throw Error("Supabase Auth provisioning failed");
    owner = data.user.id;
    await appendFile(".env.local",`\nMATCHENGINE_DEMO_USER_ID=${owner}\n`,{mode:0o600});
  }
  const identity = await db.auth.admin.getUserById(z.uuid().parse(owner));
  if (identity.error || !identity.data.user?.app_metadata.matchengine_demo) throw Error("Expected a dedicated MatchEngine demo identity");
  if (!process.env.MATCHENGINE_API_TOKEN?.trim()) {
    await appendFile(".env.local",`\nMATCHENGINE_API_TOKEN=${randomBytes(32).toString("base64url")}\n`,{mode:0o600});
  }
  const result = await db.from("user_profiles").upsert({user_id:owner},{onConflict:"user_id",ignoreDuplicates:true});
  if (result.error) throw Error("Profile provisioning failed. Apply the Phase 5 migration, then rerun.");
  console.log("Dedicated Auth identity, profile and private access configuration verified.");
} catch (error) {
  console.error(error instanceof Error && error.constructor === Error ? error.message : "Demo setup failed.");
  process.exitCode=1;
}
