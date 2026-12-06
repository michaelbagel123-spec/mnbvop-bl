import { NextResponse } from "next/server";
import { regionCode } from "@/lib/tmdb";
import { getCategoryCoverage, getProviderDirectory } from "@/lib/streaming/registry";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    region: regionCode(),
    categories: getCategoryCoverage(),
    providers: getProviderDirectory(),
    excludedSources: ["YouTube", "Internet Archive", "Jellyfin"]
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
