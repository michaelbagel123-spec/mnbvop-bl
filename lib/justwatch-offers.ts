export type JustWatchOffer = {
  provider: string;
  url: string;
  availability: "Gratis" | "Con pubblicità" | "Abbonamento" | "Noleggio" | "Acquisto";
};

type JustWatchContent = {
  title?: string | null;
  originalTitle?: string | null;
  originalReleaseYear?: number | null;
};

type JustWatchRawOffer = {
  monetizationType?: string | null;
  standardWebURL?: string | null;
  package?: { clearName?: string | null } | null;
};

type JustWatchNode = {
  content?: JustWatchContent | null;
  offers?: JustWatchRawOffer[] | null;
};

type JustWatchResponse = {
  data?: {
    popularTitles?: {
      edges?: Array<{ node?: JustWatchNode | null }>;
    };
  };
  errors?: unknown[];
};

const ENDPOINT = "https://apis.justwatch.com/graphql";
const REQUEST_TIMEOUT_MS = 3_000;
const CACHE_TTL_MS = 15 * 60_000;
const cache = new Map<string, { expiresAt: number; offers: JustWatchOffer[] }>();

function searchQuery(mediaType: "movie" | "tv"): string {
  const objectType = mediaType === "tv" ? "SHOW" : "MOVIE";
  const fragment = mediaType === "tv" ? "Show" : "Movie";
  return [
    "query SearchItalianTitleOffers($country: Country!, $language: Language!, $search: String!) {",
    `popularTitles(country: $country, first: 12, filter: { searchQuery: $search, objectTypes: [${objectType}] }) {`,
    `edges { node { ... on ${fragment} {`,
    "content(country: $country, language: $language) { title originalTitle originalReleaseYear }",
    "offers(country: $country, platform: WEB) { monetizationType standardWebURL package { clearName } }",
    "} } } }",
    "}"
  ].join(" ");
}

function normalizeTitle(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2_048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Returns the official Italian viewing offers listed by JustWatch for a
 * movie or series. Links open the provider's own site; they are never treated
 * as playable stream URLs. The public GraphQL interface is undocumented, so
 * failures intentionally degrade to an empty list.
 */
export async function getJustWatchOffers(
  title: string,
  year = "",
  mediaType: "movie" | "tv" = "movie"
): Promise<JustWatchOffer[]> {
  const cleanTitle = title.trim().slice(0, 100);
  if (!cleanTitle) return [];

  const cacheKey = mediaType + "|" + normalizeTitle(cleanTitle) + "|" + year;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.offers.map((offer) => ({ ...offer }));

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; ALFAMVIES availability lookup)"
      },
      body: JSON.stringify({
        query: searchQuery(mediaType),
        variables: { country: "IT", language: "it", search: cleanTitle }
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (!response.ok) return [];

    const payload = await response.json() as JustWatchResponse;
    if (payload.errors?.length) return [];

    const wantedTitle = normalizeTitle(cleanTitle);
    const wantedYear = Number.parseInt(year, 10);
    const candidates = (payload.data?.popularTitles?.edges || [])
      .map((edge) => edge.node)
      .filter((node): node is JustWatchNode => Boolean(node?.content))
      .filter((node) => {
        const content = node.content!;
        const titles = [content.title, content.originalTitle]
          .filter((value): value is string => Boolean(value))
          .map(normalizeTitle);
        if (!titles.includes(wantedTitle)) return false;
        const candidateYear = Number(content.originalReleaseYear || 0);
        return !wantedYear || !candidateYear || Math.abs(candidateYear - wantedYear) <= 1;
      })
      .sort((a, b) => {
        const aYear = Number(a.content?.originalReleaseYear || 0);
        const bYear = Number(b.content?.originalReleaseYear || 0);
        const aDistance = wantedYear && aYear ? Math.abs(aYear - wantedYear) : 99;
        const bDistance = wantedYear && bYear ? Math.abs(bYear - wantedYear) : 99;
        return aDistance - bDistance;
      });

    const match = candidates[0];
    const byProvider = new Map<string, JustWatchOffer>();
    for (const offer of match?.offers || []) {
      const packageName = offer.package?.clearName?.trim() || "";
      const url = safeHttpsUrl(offer.standardWebURL);
      const monetization = (offer.monetizationType || "").toUpperCase();
      if (!packageName || !url) continue;

      const provider = packageName;
      const availability: JustWatchOffer["availability"] | null =
        monetization === "FREE" ? "Gratis"
          : monetization === "ADS" ? "Con pubblicità"
          : monetization === "FLATRATE" ? "Abbonamento"
          : monetization === "RENT" ? "Noleggio"
          : monetization === "BUY" ? "Acquisto"
          : null;
      if (!availability || byProvider.has(provider)) continue;
      byProvider.set(provider, { provider, url, availability });
    }

    const order: Record<JustWatchOffer["availability"], number> = {
      Gratis: 0,
      "Con pubblicità": 1,
      Abbonamento: 2,
      Noleggio: 3,
      Acquisto: 4
    };
    const offers = [...byProvider.values()]
      .sort((a, b) => order[a.availability] - order[b.availability] || a.provider.localeCompare(b.provider))
      .slice(0, 8);

    if (cache.size > 200) cache.clear();
    cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, offers });
    return offers.map((offer) => ({ ...offer }));
  } catch {
    return [];
  }
}
