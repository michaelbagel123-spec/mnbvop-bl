# Streamarrfs HTTP gateway for ALFAMVIES

This sidecar exposes a **reviewed, read-only subset** of files already visible inside a Streamarrfs/FUSE mount as browser-playable MP4/WebM URLs. It speaks ALFAMVIES's existing partner-feed schema; ALFAMVIES does not need a second player or a torrent client.

## Important boundary

This is transport glue, not a content source. It does not discover titles, query torrent indexers, download media, verify a rights contract, or prove an audio track is Italian. An operator must add only assets whose licence expressly permits the distribution method in use, with title-level Italy rights and supplier-confirmed Italian audio. If WebTorrent/P2P is used upstream, the agreement must expressly allow P2P distribution and peer uploads. Do not expose unlicensed catalogue entries.

## Runtime

Node.js 20.9+; the Dockerfile uses Node 22. The gateway itself runs as the unprivileged `node` user. Mount the Streamarrfs mount into this container read-only, and make sure its FUSE mount permissions allow that user to read files. It does not need FUSE capabilities itself.

Required environment:
- `STREAMARRFS_GATEWAY_TOKEN`: independent feed bearer secret, 32+ characters.
- `STREAMARRFS_GATEWAY_SIGNING_SECRET`: independent HMAC secret, 32+ characters.
- `STREAMARRFS_GATEWAY_PUBLIC_URL`: public HTTPS origin of this service, no path.
- `ALFAMVIES_ORIGIN`: exact HTTPS ALFAMVIES origin, e.g. `https://alfamvies.vercel.app`.
- `STREAMARRFS_MOUNT_ROOT`: read-only Streamarrfs FUSE mount inside the container (default `/media`).
- `STREAMARRFS_CATALOG_PATH`: JSON catalogue path (default `/config/catalog.json`).
- `STREAMARRFS_REGION`: two-letter territory, default `IT`.
- `STREAMARRFS_GATEWAY_URL_TTL_SECONDS`: signed media URL lifetime, 300–86400 seconds (default 21600).

Endpoints:
- `GET /healthz`: process health.
- `GET /feed.json`: requires `Authorization: Bearer <token>`; returns schema v1, providerId `streamarrfs-gateway`.
- `GET|HEAD /media/:id?expires=...&signature=...`: item-bound expiring HMAC URL; supports one HTTP byte range and exact ALFAMVIES CORS.

Catalogue envelope:
```json
{
  "schemaVersion": 1,
  "providerId": "streamarrfs-gateway",
  "entries": [{
    "id": "film-001",
    "category": "movie",
    "mediaType": "movie",
    "title": "Example title",
    "year": "2024",
    "overview": "Description",
    "relativePath": "approved/film.mp4",
    "referenceUrl": "https://rights-holder.example/title/film-001",
    "audioLanguages": ["it"],
    "rights": {
      "reference": "signed-contract-avails-row",
      "territories": ["IT"],
      "operatorApproved": true,
      "validFrom": "2026-01-01T00:00:00Z",
      "validUntil": "2027-01-01T00:00:00Z"
    }
  }]
}
```
For episodes use `mediaType: "tv"`, `category: "series"` (or anime/cartoon), and exact integer `season` and `episode`. Relative paths must remain inside the mount. Only MP4/WebM is exposed; MKV, torrent hashes, embeds, HLS and DASH are not handled by this sidecar.

## Docker Compose quick start

Copy `docker-compose.yml` and create `catalog.json` using the schema below. Export the gateway secrets, public HTTPS origin, and absolute host path of the Streamarrfs FUSE mount, then start it:

```bash
export STREAMARRFS_GATEWAY_TOKEN="$(openssl rand -hex 32)"
export STREAMARRFS_GATEWAY_SIGNING_SECRET="$(openssl rand -hex 32)"
export STREAMARRFS_GATEWAY_PUBLIC_URL="https://media-gateway.example"
export STREAMARRFS_HOST_MOUNT="/absolute/host/path/to/streamarrfs-mnt"
docker compose up -d --build
```

Terminate TLS at a reverse proxy which forwards to `127.0.0.1:8787`. Keep the catalogue and FUSE mount read-only in this container. The host mount must be readable by the container's unprivileged `node` UID; configure the upstream FUSE mount's read permissions deliberately. Do not expose port 8787 directly to the public internet without TLS and rate limiting.

## ALFAMVIES environment

Configure the existing partner feed adapter server-side:
```dotenv
ALFAMVIES_PARTNER_PROVIDER_ID=streamarrfs-gateway
ALFAMVIES_PARTNER_FEED_URL=https://gateway.example/feed.json
ALFAMVIES_PARTNER_FEED_TOKEN=<same value as STREAMARRFS_GATEWAY_TOKEN>
ALFAMVIES_PARTNER_ALLOWED_HOSTS=gateway.example,rights-holder.example,poster-cdn.example
ALFAMVIES_PARTNER_ENTITLEMENTS_REVIEWED=true
STREAMING_REGION=IT
```
Every host used by the feed, poster, and playback URL must be explicitly allowlisted. Do not set the review flag until signed rights and title-level avails have been independently checked. Feed entries are still subject to ALFAMVIES's Italian audio and browser-track checks.

This service needs a persistent Linux host beside Streamarrfs; it is not a Vercel serverless function. No catalogue, supplier credentials or licence is included. See `docs/STREAMARRFS_ALFAMVIES_BRIDGE.md` in the main repository for deployment topology and remaining production checks.
