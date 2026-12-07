import type {
  EntertainmentCategory,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter
} from "@/lib/streaming/contracts";
import { commonsAdapter } from "@/lib/streaming/adapters/commons";
import { vimeoOttAdapter } from "@/lib/streaming/adapters/vimeo-ott";
import { partnerFeedAdapter } from "@/lib/streaming/adapters/partner-feed";

export const playbackAdapters: readonly StreamingProviderAdapter[] = [
  commonsAdapter,
  vimeoOttAdapter,
  partnerFeedAdapter
];

export async function searchPlayableCatalogue(
  query: string,
  category: EntertainmentCategory,
  limitPerProvider = 8
): Promise<StreamingCatalogueItem[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean) return [];

  const results = await Promise.all(playbackAdapters
    .filter((adapter) => adapter.configured() && adapter.categories.includes(category))
    .map(async (adapter) => {
      try {
        return await adapter.search(clean, category, limitPerProvider);
      } catch {
        return [];
      }
    }));

  const seen = new Set<string>();
  return results.flat().filter((item) => {
    const key = item.providerId + "|" + item.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function resolveProviderPlayback(id: string): Promise<ResolvedPlayback | null> {
  const adapter = playbackAdapters.find((candidate) => {
    if (candidate.id === "wikimedia-commons") return id.startsWith("commons:");
    if (candidate.id === "vimeo-ott") return id.startsWith("vimeo:");
    return candidate.id === "partner-feed" && id.startsWith("partner:");
  });
  if (!adapter || !adapter.configured()) return null;
  try {
    return await adapter.resolve(id);
  } catch {
    return null;
  }
}
