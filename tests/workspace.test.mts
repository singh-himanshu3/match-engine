import test from "node:test";
import assert from "node:assert/strict";
import { ticket, valid } from "../src/lib/ui/session.ts";
test("workspace tickets enforce purpose, expiration, integrity and configured secret", () => {
  const end = Date.now() + 30000,
    key = "test-only",
    code = ticket("login", end, key);
  assert.ok(valid(code, "login", key));
  assert.ok(!valid(code, "session", key));
  assert.ok(!valid(code, "login", ""));
  assert.ok(!valid(code, "login", "other"));
  assert.ok(!valid(ticket("login", end - 60000, key), "login", key));
  assert.ok(!valid(code.slice(1), "login", key));
  assert.throws(() => ticket("session", end, ""));
});
