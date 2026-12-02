import { NextRequest } from "next/server";
import { jellyfinItemId, jellyfinProxyConfig } from "@/lib/jellyfin";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ itemId: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { itemId } = await context.params;
  const id = jellyfinItemId(itemId);
  const config = jellyfinProxyConfig();
  if (!id || !config) return new Response(null, { status: 404 });

  const url = new URL(config.base + "/Items/" + encodeURIComponent(id) + "/Images/Primary");
  url.searchParams.set("maxWidth", "500");

  try {
    const upstream = await fetch(url, {
      headers: { "X-Emby-Token": config.apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    if (!upstream.ok || !upstream.body) return new Response(null, { status: upstream.status || 404 });

    return new Response(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
