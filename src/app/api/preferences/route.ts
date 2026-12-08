import { memoryEndpoint } from "@/lib/memory/http";
export function GET(request:Request) { return memoryEndpoint(request,"preferences"); }
export function PATCH(request:Request) { return memoryEndpoint(request,"preferences"); }
