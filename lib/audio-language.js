/**
 * Small, browser-safe helpers for HLS alternate audio tracks.
 * HLS manifests are the source of truth: these helpers label and match tracks
 * that a stream actually advertises; they do not create dubbed audio.
 */

function displayLanguage(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const base = value.trim().replace(/_/g, "-").split("-")[0].toLowerCase();
  // Reject display names such as "English": HLS language tags use 2–3 letter codes.
  if (!/^[a-z]{2,3}$/.test(base) || ["und", "mul", "zxx", "mis"].includes(base)) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(base) || null;
  } catch {
    return null;
  }
}

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

/** Return a readable label, retaining useful manifest names such as "5.1". */
export function formatAudioTrackLabel(track, index) {
  const language = displayLanguage(track.lang);
  const name = clean(track.name);
  if (!language) {
    return displayLanguage(name) || name || `Audio ${index + 1}`;
  }
  if (!name || displayLanguage(name) === language || name.toLowerCase() === clean(track.lang).toLowerCase()) {
    return language;
  }
  if (name.toLowerCase().includes(language.toLowerCase())) return name;
  return `${language} · ${name}`;
}

/** Map manifest tracks to stable UI rows and disambiguate duplicate names. */
export function buildAudioTrackOptions(tracks) {
  const options = tracks.map((track, index) => ({
    id: track.id,
    name: formatAudioTrackLabel(track, index),
    language: clean(track.lang) || undefined
  }));
  return options.map((option, index) =>
    options.some((other, otherIndex) => otherIndex !== index && other.name === option.name)
      ? { ...option, name: `${option.name} · Track ${index + 1}` }
      : option
  );
}

/** HLS.js applies this preference during initial manifest selection. */
export function createHlsAudioPreference(value) {
  const preferred = clean(value);
  if (!preferred) return undefined;
  const language = displayLanguage(preferred);
  return language ? { lang: preferred.replace(/_/g, "-") } : { name: preferred };
}

/** Match two-letter/three-letter and regional variants as the same language. */
export function matchesAudioTrackPreference(track, preferredValue) {
  const preferred = clean(preferredValue);
  if (!preferred) return false;

  const preferredLanguage = displayLanguage(preferred);
  const trackLanguage = displayLanguage(track.lang);
  if (preferredLanguage && trackLanguage && preferredLanguage === trackLanguage) return true;

  const preferredText = preferred.toLocaleLowerCase();
  const trackName = clean(track.name).toLocaleLowerCase();
  if (trackName && trackName === preferredText) return true;
  if (preferredLanguage && trackName === preferredLanguage.toLocaleLowerCase()) return true;
  if (trackLanguage && preferredText === trackLanguage.toLocaleLowerCase()) return true;
  return false;
}
