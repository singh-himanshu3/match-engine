import { handleChat } from "@/lib/agents/chat";

export function POST(request: Request) {
  return handleChat(request);
}
