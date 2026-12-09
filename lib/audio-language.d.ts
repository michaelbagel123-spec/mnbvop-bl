export type HlsAudioTrackInput = {
  id: number;
  name?: string | null;
  lang?: string | null;
};

export type AudioTrackOption = {
  id: number;
  name: string;
  language?: string;
};

export type HlsAudioPreference = { lang: string } | { name: string };

export function formatAudioTrackLabel(track: HlsAudioTrackInput, index: number): string;
export function buildAudioTrackOptions(tracks: HlsAudioTrackInput[]): AudioTrackOption[];
export function createHlsAudioPreference(value: string | null | undefined): HlsAudioPreference | undefined;
export function matchesAudioTrackPreference(track: HlsAudioTrackInput, preferredValue: string): boolean;
