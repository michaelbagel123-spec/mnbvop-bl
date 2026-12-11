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


export type NativeVideoAudioTrack = {
  language?: string | null;
  label?: string | null;
  enabled: boolean;
};

export type NativeVideoAudioTrackList = {
  length: number;
  [index: number]: NativeVideoAudioTrack | undefined;
};

export type NativeVideoAudioElement = {
  audioTracks?: NativeVideoAudioTrackList | null;
} | null | undefined;

export type NativeAudioTrackOption = AudioTrackOption & {
  active: boolean;
};

export function buildNativeAudioTrackOptions(
  videoElement: NativeVideoAudioElement
): NativeAudioTrackOption[];

export function selectNativeAudioTrack(
  videoElement: NativeVideoAudioElement,
  trackId: number
): boolean;
