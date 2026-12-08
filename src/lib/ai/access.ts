import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export function canUsePaidApi(request: Request, secret = process.env.MATCHENGINE_API_TOKEN, environment = process.env.NODE_ENV) {
  if (secret) {
    const digest = (value: string) => createHash("sha256").update(value).digest();
    return timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
  }
  const url = new URL(request.url);
  return environment === "development" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    && (!request.headers.has("origin") || request.headers.get("origin") === url.origin);
}
