export const DEFAULT_PLAYER_VOLUME = 0.8;

/** Use a saved volume when valid; otherwise start at 80%. */
export function normalizePlayerVolume(value) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return DEFAULT_PLAYER_VOLUME;
  }
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_PLAYER_VOLUME;
  return Math.min(1, Math.max(0, parsed));
}

/** Start with the viewer's previously selected server if it still exists. */
export function resolvePreferredStreamlyServer(servers, preferredServerId) {
  if (!Array.isArray(servers) || servers.length === 0) return null;
  const preferredId = Number(preferredServerId);
  const preferred = servers.find((server) => server.id === preferredId);
  return preferred?.id ?? servers[0].id;
}
