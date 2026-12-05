import { NextResponse } from "next/server";
import { getJellyfinPublicStatus } from "@/lib/jellyfin";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await getJellyfinPublicStatus();
  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store" }
  });
}
