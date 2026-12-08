import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const config = z.object({
  SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  SUPABASE_SECRET_KEY: z.string().trim().min(1),
});

export function createServerSupabase() {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = config.parse(process.env);
  return createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
