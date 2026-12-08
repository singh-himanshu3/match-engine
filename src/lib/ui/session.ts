import { createHmac, timingSafeEqual } from "node:crypto";
export function ticket(
  kind: "login" | "session",
  expires: number,
  key: string,
) {
  if (!key) throw Error("Configure MATCHENGINE_API_TOKEN");
  return (
    expires +
    "." +
    createHmac("sha256", key)
      .update("workspace/" + kind + "/" + expires)
      .digest("hex")
  );
}
export function valid(value: string, kind: "login" | "session", key: string) {
  if (!key || !/^\d{13}\.[a-f0-9]{64}$/.test(value)) return false;
  const end = Number(value.split(".")[0]);
  return (
    end > Date.now() &&
    timingSafeEqual(Buffer.from(value), Buffer.from(ticket(kind, end, key)))
  );
}
