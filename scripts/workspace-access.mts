import { ticket } from "../src/lib/ui/session.ts";
console.log(
  "Private workspace access code (valid for 5 minutes):\n" +
    ticket(
      "login",
      Date.now() + 300000,
      process.env.MATCHENGINE_API_TOKEN ?? "",
    ),
);
