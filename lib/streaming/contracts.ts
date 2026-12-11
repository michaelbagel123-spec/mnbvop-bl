export type EntertainmentCategory =
  | "movie"
  | "series"
  | "anime"
  | "cartoon"
  | "documentary"
  | "live-tv"
  | "sports"
  | "music"
  | "games";

export type StreamingMediaType = "movie" | "tv" | "live" | "audio" | "game";
export type PlaybackDelivery = "file" | "hls" | "dash" | "embed";
export type RightsBasis = "open-license-declared" | "operator-managed-catalogue";

export type PlaybackAudioVariant = {
  language: string;
  label: string;
  delivery: "file" | "hls";
  url: string;
  mimeType: string;
  default: boolean;
};

export type StreamingCatalogueItem = {
  id: string;
  providerId: string;
  category: EntertainmentCategory;
  mediaType: StreamingMediaType;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  playbackAvailable: boolean;
  rightsBasis: RightsBasis;
};

export type ResolvedPlayback = {
  providerId: string;
  itemId: string;
  delivery: PlaybackDelivery;
  url: string;
  mimeType?: string;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  rightsBasis: RightsBasis;
  referenceUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  attribution?: string;
  audioVariants?: PlaybackAudioVariant[];
};

export interface StreamingProviderAdapter {
  id: string;
  name: string;
  categories: readonly EntertainmentCategory[];
  configured(): boolean;
  search(query: string, category: EntertainmentCategory, limit?: number): Promise<StreamingCatalogueItem[]>;
  resolve(id: string): Promise<ResolvedPlayback | null>;
}

export type ProviderStatus =
  | "integrated"
  | "needs-configuration"
  | "metadata-only"
  | "partner-required"
  | "review-required"
  | "connected-unverified";

export type ProviderDescriptor = {
  id: string;
  name: string;
  status: ProviderStatus;
  configured: boolean;
  categories: EntertainmentCategory[];
  capabilities: Array<"catalogue" | "playback" | "live" | "on-demand">;
  description: string;
  nextStep: string;
  website?: string;
};

export type CategoryCoverage = {
  id: EntertainmentCategory;
  title: string;
  status: "limited-playback" | "catalogue-only" | "partner-required";
  summary: string;
  playbackProviders: string[];
  metadataProviders: string[];
  partnerTargets: string[];
};
