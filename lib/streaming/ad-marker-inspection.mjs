/**
 * Conservative, read-only ad-marker inspection for HLS and DASH manifests.
 * This module never rewrites manifests, fetches URLs, or participates in playback.
 */

const MAX_MANIFEST_CHARS = 2_000_000;
const AD_WORD = /(?:^|[^a-z0-9])(?:ad|ads|advert|advertising|commercial|scte35|scte-35)(?:$|[^a-z0-9])/i;

function finding(code, confidence, detail) {
  return Object.freeze({ code, confidence, detail });
}

function inspectHls(text) {
  const findings = [];
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith("#")) continue;

    if (/^#EXT-X-CUE-OUT(?:-CONT)?(?:[:=]|$)/i.test(line)) {
      findings.push(finding("hls-cue-out", "signal", "HLS cue-out marker indicates an ad-break boundary."));
      continue;
    }
    if (/^#EXT-X-CUE-IN(?:[:=]|$)/i.test(line)) {
      findings.push(finding("hls-cue-in", "signal", "HLS cue-in marker indicates the end of a marked break."));
      continue;
    }
    if (/^#EXT-OATCLS-SCTE35(?::|=)/i.test(line) || /^#EXT-X-SCTE35(?:[:=-]|$)/i.test(line) ||
        /^#EXT-X-SPLICEPOINT-SCTE35(?:[:=-]|$)/i.test(line)) {
      findings.push(finding("hls-scte35", "signal", "HLS manifest contains an SCTE-35 advertising/splice signal."));
      continue;
    }
    if (/^#EXT-X-ASSET(?:[:=]|$)/i.test(line)) {
      findings.push(finding("hls-asset", "hint", "HLS asset metadata can accompany an interstitial or ad insertion."));
      continue;
    }
    if (/^#EXT-X-DATERANGE:/i.test(line)) {
      const classValue = /(?:^|,)\s*CLASS\s*=\s*["']([^"']+)["']/i.exec(line)?.[1] || "";
      const hasSctePayload = /(?:^|,)\s*SCTE35-(?:OUT|IN|CMD)\s*=/i.test(line);
      if (AD_WORD.test(classValue) || hasSctePayload) {
        findings.push(finding("hls-ad-daterange", "signal", "HLS date range has an ad/SCTE-35-related class or payload."));
      }
    }
  }
  return findings;
}

function inspectDash(text) {
  const findings = [];
  const eventStreams = text.match(/<EventStream\b[^>]*>/gi) || [];
  for (const tag of eventStreams) {
    const scheme = /\bschemeIdUri\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] || "";
    const value = /\bvalue\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] || "";
    if (AD_WORD.test(scheme) || AD_WORD.test(value)) {
      findings.push(finding("dash-ad-eventstream", "signal", "DASH EventStream declares an ad/SCTE-related scheme or value."));
    }
  }

  const periods = text.match(/<Period\b[^>]*>/gi) || [];
  for (const tag of periods) {
    const id = /\bid\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] || "";
    const label = /\b(?:contentType|mimeType)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] || "";
    if (AD_WORD.test(id) || AD_WORD.test(label)) {
      findings.push(finding("dash-ad-period-hint", "hint", "DASH Period metadata contains an ad-related label; this alone does not prove the Period is an advert."));
    }
  }
  return findings;
}

/**
 * Inspect manifest text only. A result is diagnostic evidence, not a verdict
 * that playback should be blocked: SSAI can hide ads, and markers can be absent.
 */
export function inspectAdMarkers(manifestText, format) {
  if (typeof manifestText !== "string") {
    return { status: "invalid-input", format: "unknown", findings: [], truncated: false };
  }
  if (manifestText.length > MAX_MANIFEST_CHARS) {
    return { status: "too-large", format: "unknown", findings: [], truncated: false };
  }

  const normalized = String(format || "").toLowerCase();
  const detected = normalized === "hls" || normalized === "m3u8"
    ? "hls"
    : normalized === "dash" || normalized === "mpd"
      ? "dash"
      : manifestText.trimStart().startsWith("#EXTM3U")
        ? "hls"
        : /<MPD(?:\s|>)/i.test(manifestText)
          ? "dash"
          : "unknown";

  if (detected === "unknown") {
    return { status: "unsupported-format", format: detected, findings: [], truncated: false };
  }

  const findings = detected === "hls" ? inspectHls(manifestText) : inspectDash(manifestText);
  return {
    status: findings.length ? "markers-found" : "no-known-markers",
    format: detected,
    findings,
    truncated: false
  };
}
