import { NextRequest, NextResponse } from "next/server";
import { getMyDubListAvailability } from "@/lib/mydublist";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const rawId = request.nextUrl.searchParams.get("anilistId") || "";
  if (!/^\d{1,10}$/.test(rawId)) {
    return NextResponse.json(
      { error: "A valid AniList anime ID is required." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const anilistId = Number(rawId);
  if (!Number.isSafeInteger(anilistId) || anilistId <= 0) {
    return NextResponse.json(
      { error: "A valid AniList anime ID is required." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const availability = await getMyDubListAvailability(anilistId);
  return NextResponse.json(availability, {
    headers: {
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400"
    }
  });
}
