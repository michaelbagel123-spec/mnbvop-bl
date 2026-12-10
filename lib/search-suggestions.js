/**
 * Returns a small set of single-character deletion candidates for one-word
 * search typos. These are only queried after an exact title suggestion misses.
 */
export function createTypoSearchVariants(query, maxVariants = 4) {
  const clean = typeof query === "string" ? query.trim() : "";
  if (!clean || /\s/.test(clean) || clean.length < 7 || clean.length > 32) return [];

  const midpoint = Math.floor(clean.length / 2);
  const offsets = [-1, 0, 1, -2, 2, -3, 3, -4, 4];
  const variants = [];
  const seen = new Set([clean.toLocaleLowerCase()]);

  for (const offset of offsets) {
    const index = midpoint + offset;
    if (index < 1 || index >= clean.length - 1) continue;
    const candidate = clean.slice(0, index) + clean.slice(index + 1);
    const normalized = candidate.toLocaleLowerCase();
    if (candidate.length < 5 || seen.has(normalized)) continue;
    seen.add(normalized);
    variants.push(candidate);
    if (variants.length >= Math.max(1, maxVariants)) break;
  }

  return variants;
}
