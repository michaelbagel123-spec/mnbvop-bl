import { NextRequest, NextResponse } from "next/server";
import { getOpenFilm } from "@/lib/archive";
import { rivuletBaseUrl } from "@/lib/rivulet";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ session: string; file: string }> };

const SAFE_SESSION = /^[a-f0-9-]{36}$/i;
const SAFE_HLS_FILE = /^(?:master|playlist|video)\.m3u8$|^audio\d+\.m3u8$|^sub\d+\.(?:m3u8|vtt)$|^(?:a\d+)?seg\d+\.ts$/i;

function rewritePlaylist(text: string, session: string, rivulet: URL): string {
  const upstreamFolder = new URL(`/hlsv2/${session}/`, rivulet);
  const localFolder = `/api/rivulet/${session}/`;

  const rewriteUri = (raw: string): string => {
    try {
      const resolved = new URL(raw, upstreamFolder);
      if (resolved.origin !== rivulet.origin) return raw;
      const filename = decodeURIComponent(resolved.pathname.split("/").pop() || "");
      if (!SAFE_HLS_FILE.test(filename)) return raw;
      return localFolder + encodeURIComponent(filename) + resolved.search;
    } catch {
      return raw;
    }
  };

  return text.split(/\r?\n/).map((line) => {
    if (!line.trim()) return line;
    if (line.startsWith("#")) {
      return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => `URI="${rewriteUri(uri)}"`);
    }
    return rewriteUri(line.trim());
  }).join("\n");
}

function copyHeaders(upstream: Response, contentType?: string): Headers {
  const headers = new Headers({
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  if (contentType) headers.set("content-type", contentType);
  for (const name of ["content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

async function proxyFile(request: NextRequest, context: Context): Promise<NextResponse> {
  const { session, file } = await context.params;
  if (!SAFE_SESSION.test(session) || !SAFE_HLS_FILE.test(file)) {
    return new NextResponse("Invalid HLS session or file", { status: 400 });
  }

  const base = rivuletBaseUrl();
  const upstreamUrl = new URL(`/hlsv2/${session}/${encodeURIComponent(file)}`, base);

  if (file === "master.m3u8") {
    const archiveId = request.nextUrl.searchParams.get("id") || "";
    const film = await getOpenFilm(archiveId);
    if (!film) return new NextResponse("This source is not verified for playback", { status: 404 });
    upstreamUrl.searchParams.set("mediaURL", film.videoUrl);
  }

  const headers = new Headers();
  const range = request.headers.get("range");
  if (range) headers.set("range", range);

  try {
    const upstream = await fetch(upstreamUrl, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(180000)
    });
    if (!upstream.ok) {
      return new NextResponse("Rivulet could not produce this media segment", { status: upstream.status });
    }

    const contentType = upstream.headers.get("content-type") || "application/octet-stream";
    if (file.endsWith(".m3u8")) {
      const playlist = await upstream.text();
      if (!playlist.trimStart().startsWith("#EXTM3U")) {
        return new NextResponse("Invalid HLS playlist", { status: 502 });
      }
      return new NextResponse(rewritePlaylist(playlist, session, base), {
        status: upstream.status,
        headers: copyHeaders(upstream, "application/vnd.apple.mpegurl")
      });
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: copyHeaders(upstream, contentType)
    });
  } catch {
    return new NextResponse("Rivulet playback service is unavailable", { status: 502 });
  }
}

export async function GET(request: NextRequest, context: Context) {
  return proxyFile(request, context);
}

export async function HEAD(request: NextRequest, context: Context) {
  return proxyFile(request, context);
}
