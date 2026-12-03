import { NextRequest, NextResponse } from "next/server";
import { deleteRivuletSession } from "@/lib/rivulet";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ session: string }> };

export async function DELETE(_request: NextRequest, context: Context) {
  const { session } = await context.params;
  if (!/^[a-f0-9-]{36}$/i.test(session)) {
    return new NextResponse(null, { status: 400 });
  }
  await deleteRivuletSession(session);
  return new NextResponse(null, { status: 204 });
}
