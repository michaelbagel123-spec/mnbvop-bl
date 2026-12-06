import {
  getWikimediaCommonsFilm,
  searchWikimediaCommonsFilms
} from "@/lib/wikimedia-commons";
import type { CommonsCategory } from "@/lib/wikimedia-commons";
import type {
  EntertainmentCategory,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter
} from "@/lib/streaming/contracts";

const categories = ["movie", "anime", "cartoon", "documentary"] as const satisfies readonly EntertainmentCategory[];

function isCommonsCategory(category: EntertainmentCategory): category is CommonsCategory {
  return categories.includes(category as (typeof categories)[number]);
}

export const commonsAdapter: StreamingProviderAdapter = {
  id: "wikimedia-commons",
  name: "Wikimedia Commons",
  categories,
  configured: () => true,

  async search(query, category, limit = 8): Promise<StreamingCatalogueItem[]> {
    if (!isCommonsCategory(category) || !query.trim()) return [];
    const films = await searchWikimediaCommonsFilms(query, category, limit);
    return films.map((film) => ({
      id: film.id,
      providerId: "wikimedia-commons",
      category,
      mediaType: "movie",
      title: film.title,
      year: film.year,
      overview: film.overview,
      poster: film.poster,
      playbackAvailable: true,
      rightsBasis: "open-license-declared"
    }));
  },

  async resolve(id): Promise<ResolvedPlayback | null> {
    const match = /^commons:(\d{1,12})$/.exec(id);
    if (!match) return null;
    const film = await getWikimediaCommonsFilm(match[1]);
    if (!film) return null;
    return {
      providerId: "wikimedia-commons",
      itemId: film.id,
      delivery: "file",
      url: film.videoUrl,
      mimeType: /\.webm(?:[?#]|$)/i.test(film.videoUrl) ? "video/webm" : "video/mp4",
      title: film.title,
      year: film.year,
      overview: film.overview,
      poster: film.poster,
      rightsBasis: "open-license-declared",
      referenceUrl: film.pageUrl,
      licenseName: film.licenseName,
      licenseUrl: film.licenseUrl,
      attribution: film.attribution
    };
  }
};
