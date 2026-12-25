import { NextRequest, NextResponse } from "next/server";
import { getJustWatchOffers } from "@/lib/justwatch-offers";
import { regionCode, tmdbConfigured, tmdbRequest, ProviderRegion } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

type ProviderAvailabilityResponse = { results?: Record<string, ProviderRegion> };

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const title = (params.get("title") || "").trim().slice(0, 100);
  const mediaType = params.get("type");
  const year = (params.get("year") || "").trim().slice(0, 4);
  const tmdbId = params.get("tmdbId") || "";

  if (!title || (mediaType !== "movie" && mediaType !== "tv") ||
      (year && !/^\\d{4}$/.test(year)) ||
      (tmdbId && !/^\\d{1,12}$/.test(tmdbId))) {
    return NextResponse.json({ error: "Invalid availability request." }, {
      status: 400,
      headers: { "Cache-Control": "no-store" }
    });
  }

  const region = regionCode();
  const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
  const [justWatchOffers, availability] = await Promise.all([
    getJustWatchOffers(title, year, mediaType),
    tmdbId && tmdbConfigured()
      ? tmdbRequest<ProviderAvailabilityResponse>(endpoint + tmdbId + "/watch/providers")
      : Promise.resolve(null)
  ]);

  const regionProviders = availability?.results?.[region];
  const groups = [
    { label: "Free", items: regionProviders?.free || [] },
    { label: "With ads", items: regionProviders?.ads || [] },
    { label: "Subscription", items: regionProviders?.flatrate || [] },
    { label: "Rent", items: regionProviders?.rent || [] },
    { label: "Buy", items: regionProviders?.buy || [] }
  ];
  const providers = groups.flatMap((group) => group.items.map((provider) => ({
    id: provider.provider_id,
    name: provider.provider_name,
    logo: provider.logo_path ? "https://image.tmdb.org/t/p/w92" + provider.logo_path : null,
    type: group.label
  })));

  return NextResponse.json({ providers, justWatchOffers }, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900" }
  });
}
