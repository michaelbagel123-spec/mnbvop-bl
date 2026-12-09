export type StreamlyServerChoice = { id: number };

export const DEFAULT_PLAYER_VOLUME: number;
export function normalizePlayerVolume(value: string | number | null | undefined): number;
export function resolvePreferredStreamlyServer(
  servers: StreamlyServerChoice[],
  preferredServerId: string | number | null | undefined
): number | null;
