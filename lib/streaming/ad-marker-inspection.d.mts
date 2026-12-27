export type AdMarkerConfidence = "signal" | "hint";
export type AdMarkerFinding = {
  code: string;
  confidence: AdMarkerConfidence;
  detail: string;
};
export type AdMarkerInspection = {
  status: "invalid-input" | "too-large" | "unsupported-format" | "markers-found" | "no-known-markers";
  format: "hls" | "dash" | "unknown";
  findings: AdMarkerFinding[];
  truncated: false;
};
/** Read-only diagnostic inspection. Does not fetch, rewrite, or block playback. */
export function inspectAdMarkers(manifestText: string, format?: "hls" | "m3u8" | "dash" | "mpd" | string): AdMarkerInspection;
