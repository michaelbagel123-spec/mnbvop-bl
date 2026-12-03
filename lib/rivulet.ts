import { randomUUID } from "node:crypto";

const DEFAULT_RIVULET_URL = "http://127.0.0.1:11470";

export function rivuletBaseUrl(): URL {
  const configured = process.env.RIVULET_BASE_URL?.trim() || DEFAULT_RIVULET_URL;
  const url = new URL(configured);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("RIVULET_BASE_URL must be an HTTP(S) URL without credentials");
  }
  return new URL(url.origin);
}

/**
 * Registers a server-side HLS transcode session for a source already verified by
 * the ALFAMVIES rights-aware resolver. Rivulet stays bound to loopback; the browser
 * only sees ALFAMVIES' same-origin playlist proxy.
 */
export async function createRivuletSession(mediaUrl: string): Promise<string | null> {
  const source = new URL(mediaUrl);
  if (source.protocol !== "https:" || source.hostname !== "archive.org") return null;

  const session = randomUUID();
  const endpoint = new URL(`/hlsv2/${session}/master.m3u8`, rivuletBaseUrl());
  endpoint.searchParams.set("mediaURL", source.toString());

  try {
    const response = await fetch(endpoint, {
      headers: { accept: "application/vnd.apple.mpegurl" },
      cache: "no-store",
      signal: AbortSignal.timeout(90000)
    });
    if (!response.ok) return null;
    const playlist = await response.text();
    return playlist.trimStart().startsWith("#EXTM3U") ? session : null;
  } catch {
    return null;
  }
}

export async function deleteRivuletSession(session: string): Promise<void> {
  if (!/^[a-f0-9-]{36}$/i.test(session)) return;
  try {
    await fetch(new URL(`/hlsv2/${session}`, rivuletBaseUrl()), {
      method: "DELETE",
      cache: "no-store",
      signal: AbortSignal.timeout(5000)
    });
  } catch {
    // Session expiry on the Rivulet server is the final cleanup fallback.
  }
}
