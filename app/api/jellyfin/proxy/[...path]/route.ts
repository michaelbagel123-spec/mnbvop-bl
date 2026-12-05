import { NextRequest, NextResponse } from "next/server";
import {
  jellyfinBasePathname,
  jellyfinProxyRequest
} from "@/lib/jellyfin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ path: string[] }> };

function rewrittenPath(raw: string, playlistUrl: URL): string | null {
  try {
    const resolved = new URL(raw, playlistUrl);
    if (resolved.origin !== playlistUrl.origin) return null;
    let pathname = resolved.pathname;
    const basePath = jellyfinBasePathname();
    if (basePath && (pathname === basePath || pathname.startsWith(basePath + "/"))) {
      pathname = pathname.slice(basePath.length) || "/";
    }
    return "/api/jellyfin/proxy" + pathname +
      (resolved.search ? resolved.search : "");
  } catch {
    return null;
  }
}

function rewritePlaylist(text: string, playlistUrl: URL): string {
  return text.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith("#")) {
      return line.replace(/URI="([^"]+)"/g, (match, uri: string) => {
        const rewritten = rewrittenPath(uri, playlistUrl);
        return rewritten ? 'URI="' + rewritten + '"' : match;
      });
    }
    return rewrittenPath(trimmed, playlistUrl) || line;
  }).join("\n");
}

async function handle(request: NextRequest, context: Context) {
  const { path } = await context.params;
  const proxy = jellyfinProxyRequest(path, request.nextUrl.searchParams, request.headers.get("range"));
  if (!proxy) {
    return new NextResponse("Jellyfin proxy is not configured or the requested path is invalid.", { status: 404 });
  }

  const method = request.method === "HEAD" ? "HEAD" : "GET";
  let upstream: Response;
  try {
    upstream = await fetch(proxy.url, {
      method,
      headers: proxy.headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(120000)
    });
  } catch {
    return new NextResponse("Could not reach the configured Jellyfin server.", { status: 502 });
  }

  const headers = new Headers();
  for (const name of [
    "content-type", "content-length", "content-range", "accept-ranges",
    "etag", "last-modified"
  ]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("Cache-Control", "no-store");

  const contentType = upstream.headers.get("content-type") || "";
  const isPlaylist = method === "GET" &&
    (contentType.toLowerCase().includes("mpegurl") || path[path.length - 1]?.toLowerCase().endsWith(".m3u8"));

  if (isPlaylist) {
    const text = await upstream.text();
    if (!upstream.ok) return new NextResponse(text, { status: upstream.status, headers });
    headers.set("Content-Type", "application/vnd.apple.mpegurl");
    headers.delete("Content-Length");
    return new NextResponse(rewritePlaylist(text, proxy.url), {
      status: upstream.status,
      headers
    });
  }

  return new NextResponse(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers
  });
}

export async function GET(request: NextRequest, context: Context) {
  return handle(request, context);
}

export async function HEAD(request: NextRequest, context: Context) {
  return handle(request, context);
}
