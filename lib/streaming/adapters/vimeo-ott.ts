import {
  getVimeoPublicFilm,
  searchVimeoPublicFilms,
  vimeoOttConfigured
} from "@/lib/vimeo-ott";
import type {
  EntertainmentCategory,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter
} from "@/lib/streaming/contracts";

const categories = ["movie", "series"] as const satisfies readonly EntertainmentCategory[];

export const vimeoOttAdapter: StreamingProviderAdapter = {
  id: "vimeo-ott",
  name: "Vimeo OTT",
  categories,
  configured: vimeoOttConfigured,

  async search(query, category, limit = 8): Promise<StreamingCatalogueItem[]> {
    if (!vimeoOttConfigured() || !categories.includes(category as (typeof categories)[number]) || !query.trim()) {
      return [];
    }
    const videos = await searchVimeoPublicFilms(query, limit);
    return videos.map((video) => ({
      id: video.id,
      providerId: "vimeo-ott",
      category,
      mediaType: category === "series" ? "tv" : "movie",
      title: video.title,
      year: video.year,
      overview: video.overview,
      poster: video.poster,
      playbackAvailable: true,
      rightsBasis: "operator-managed-catalogue"
    }));
  },

  async resolve(id): Promise<ResolvedPlayback | null> {
    const match = /^vimeo:(\d{1,12})$/.exec(id);
    if (!match || !vimeoOttConfigured()) return null;
    const video = await getVimeoPublicFilm(match[1]);
    if (!video) return null;
    return {
      providerId: "vimeo-ott",
      itemId: video.id,
      delivery: "embed",
      url: video.embedUrl,
      title: video.title,
      year: video.year,
      overview: video.overview,
      poster: video.poster,
      rightsBasis: "operator-managed-catalogue"
    };
  }
};
