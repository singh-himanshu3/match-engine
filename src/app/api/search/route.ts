import { handleSearch } from "@/lib/retrieval/search";

export function POST(request: Request) {
  return handleSearch(request);
}
