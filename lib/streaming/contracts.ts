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

export type PlaybackContext = {
  season?: number;
  episode?: number;
  preferredAudioLanguage?: string;
};
export type RightsBasis = "open-license-declared" | "operator-managed-catalogue";

export type DrmPlayback = {
  system: "widevine";
  licenseUrl: string;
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

export type CaptionTrack = {
  language: string;
  label: string;
  format: "vtt";
  url: string;
};

/**
 * A supplier-attested, rights-cleared human-recorded dub.
 * renditionName must identify the corresponding audio track in the media.
 */
export type HumanDubTrack = {
  language: string;
  label: string;
  renditionName: string;
  recordingType: "human-recorded";
  rightsReference: string;
};

export type ResolvedPlayback = {
  /** Supplier/operator attestation that this exact rendition contains no inserted advertising. */
  adPolicy?: "ad-free-attested";
  providerId: string;
  itemId: string;
  delivery: PlaybackDelivery;
  url: string;
  mimeType?: string;
  drm?: DrmPlayback;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  rightsBasis: RightsBasis;
  referenceUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  attribution?: string;
  captions?: CaptionTrack[];
  humanDubs?: HumanDubTrack[];
  mediaType?: "movie" | "tv" | "live";
  /** Provider-declared audio languages for this exact media item. */
  audioLanguages?: string[];
};

export interface StreamingProviderAdapter {
  id: string;
  name: string;
  categories: readonly EntertainmentCategory[];
  configured(): boolean;
  search(query: string, category: EntertainmentCategory, limit?: number): Promise<StreamingCatalogueItem[]>;
  resolve(id: string, context?: PlaybackContext): Promise<ResolvedPlayback | null>;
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
