import { memoryEndpoint } from "@/lib/memory/http";
export function PUT(request:Request) { return memoryEndpoint(request,"feedback"); }
