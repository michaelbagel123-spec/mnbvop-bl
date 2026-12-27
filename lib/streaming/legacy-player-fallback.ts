import { NextResponse } from "next/server";
import { partnerFeedConfigured } from "@/lib/streaming/adapters/partner-feed";
import { stremioAddonConfigured } from "@/lib/streaming/adapters/stremio-addon";
import { buildStreamlyServers } from "@/lib/streamly-servers";

type LegacyFallbackInput = {
  id: string;
  title: string;
  region: string;
  mediaType?: "movie" | "tv";
  tmdbMediaId?: string | null;
  onlyWhenNoConfiguredAdapters: boolean;
};

function justWatchSearchUrl(title: string, region: string): string | null {
  if (!title) return null;
  const country = /^[A-Z]{2}$/.test(region) ? region.toLowerCase() : "it";
  const url = new URL("https://www.justwatch.com/" + country + "/search");
  url.searchParams.set("q", title);
  return url.toString();
}

/**
 * Restores the historical external-player handoff without changing the
 * configured server catalogue, endpoints, or ordering. External embeds are
 * not attested direct streams; the UI handles them through its existing
 * Streamly player path.
 */
export function getLegacyPlayerFallback(input: LegacyFallbackInput) {
  const tmdbMatch = /^tmdb:(movie|tv):(\d+)$/.exec(input.id) || /^tmdb:(\d+)$/.exec(input.id);
  const tmdbId = input.tmdbMediaId || (tmdbMatch ? tmdbMatch[2] || tmdbMatch[1] : null);
  if (!tmdbId) return null;

  const mediaType = input.mediaType || (tmdbMatch?.[1] === "tv" ? "tv" : "movie");
  if (!tmdbId || buildStreamlyServers(mediaType, tmdbId).length === 0) return null;

  if (input.onlyWhenNoConfiguredAdapters && (partnerFeedConfigured() || stremioAddonConfigured())) {
    return null;
  }

  const title = input.title.trim().slice(0, 100);
  if (!title) return null;

  return NextResponse.json({
    kind: "streamly",
    title,
    mediaType,
    region: input.region,
    tmdbId,
    providerPage: justWatchSearchUrl(title, input.region),
    providers: [],
    justWatchOffers: [],
    message: "Choose an available playback server. External players are provided by their respective hosts."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
