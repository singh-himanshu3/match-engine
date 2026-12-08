import { memoryEndpoint } from "@/lib/memory/http";
export function POST(request:Request) { return memoryEndpoint(request,"conversations"); }
