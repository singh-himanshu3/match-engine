import { memoryEndpoint } from "@/lib/memory/http";
export async function GET(request:Request,context:RouteContext<"/api/conversations/[id]">) {
  return memoryEndpoint(request,"conversations",(await context.params).id);
}
