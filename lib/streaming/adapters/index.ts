import type {
  EntertainmentCategory,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter,
  PlaybackContext
} from "@/lib/streaming/contracts";
import { partnerFeedAdapter } from "@/lib/streaming/adapters/partner-feed";
import { stremioAddonAdapter } from "@/lib/streaming/adapters/stremio-addon";

export const playbackAdapters: readonly StreamingProviderAdapter[] = [
  // In-player sources must declare Italian audio before they enter this registry.
  partnerFeedAdapter,
  stremioAddonAdapter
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

export async function resolveProviderPlayback(id: string, context?: PlaybackContext): Promise<ResolvedPlayback | null> {
  const adapter = playbackAdapters.find((candidate) => {
    if (candidate.id === "stremio-addons") return id.startsWith("stremio:");
    return candidate.id === "partner-feed" && id.startsWith("partner:");
  });
  if (!adapter || !adapter.configured()) return null;
  try {
    return await adapter.resolve(id, context);
  } catch {
    return null;
  }
}
