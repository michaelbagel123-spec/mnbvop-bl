import { NextRequest } from "next/server";
import { jellyfinItemId, jellyfinProxyConfig } from "@/lib/jellyfin";

export const dynamic = "force-dynamic";

async function proxyStream(request: NextRequest, itemId: string, method: "GET" | "HEAD") {
  const id = jellyfinItemId(itemId);
  const config = jellyfinProxyConfig();
  if (!id || !config) {
    return new Response("Media server is not configured.", { status: 404 });
  }

  const upstreamUrl = new URL(config.base + "/Videos/" + encodeURIComponent(id) + "/stream");
  upstreamUrl.searchParams.set("static", "true");
  upstreamUrl.searchParams.set("api_key", config.apiKey);

  const headers = new Headers();
  const range = request.headers.get("range");
  if (range) headers.set("Range", range);
  const ifRange = request.headers.get("if-range");
  if (ifRange) headers.set("If-Range", ifRange);

  try {
    const upstream = await fetch(upstreamUrl, {
      method,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    });

    const responseHeaders = new Headers();
    for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    responseHeaders.set("Cache-Control", "private, no-store");
    responseHeaders.set("X-Content-Type-Options", "nosniff");

    return new Response(method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers: responseHeaders
    });
  } catch {
    return new Response("Media server could not be reached.", { status: 502 });
  }
}

type RouteContext = { params: Promise<{ itemId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const { itemId } = await context.params;
  return proxyStream(request, itemId, "GET");
}

export async function HEAD(request: NextRequest, context: RouteContext) {
  const { itemId } = await context.params;
  return proxyStream(request, itemId, "HEAD");
}
