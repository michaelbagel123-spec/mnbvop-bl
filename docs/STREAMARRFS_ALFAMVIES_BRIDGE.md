# Streamarrfs to ALFAMVIES: HTTP Range bridge

## What this adds

Streamarrfs presents a FUSE-mounted file tree to Plex/Jellyfin. ALFAMVIES's browser player needs a normal HTTPS media URL that supports byte ranges. The `services/streamarrfs-gateway` sidecar adapts the former to the latter and emits the partner-feed JSON schema ALFAMVIES already understands.

```text
Rights holder / authorised supplier
        | approved files + signed title/territory/audio avails
        v
Streamarrfs FUSE mount (persistent Linux host)
        | read-only mount into the sidecar
        v
ALFAMVIES Streamarrfs HTTP gateway
        | bearer-authenticated feed + expiring HMAC URLs
        v
ALFAMVIES partner-feed adapter -> existing Italian-only player
```

## Deployment steps

1. Run Streamarrfs on a persistent Linux x86_64 host where its documented FUSE mount is available. The gateway does not replace Streamarrfs or make its WebTorrent ingestion legal.
2. Create a catalogue JSON file using the schema in `services/streamarrfs-gateway/README.md`. Include only files with explicit distribution rights for the intended territory, a signed/traceable rights reference, and a supplier-confirmed Italian audio declaration. The gateway's flag is an operator attestation, not automatic legal or audio verification.
3. Run the sidecar with the mount read-only at `/media`, the catalogue mounted at `/config/catalog.json`, and the required secrets and HTTPS origins. The sidecar runs unprivileged and does not need FUSE privileges.
4. Configure ALFAMVIES's existing partner-feed environment variables as documented in the sidecar README. Allowlist the exact gateway, reference and poster hosts.
5. Test a permitted MP4/WebM film and an exact episode: feed authentication, HTTP 206 range response, seeking, browser CORS, Italian track exposure, expiry, and territory/date window behaviour.
6. Keep the gateway private to the app's signed playback URLs, rotate secrets, use TLS, monitor access, and remove entries immediately when rights windows expire.

## Limitations

- This is a media transport bridge, not a catalogue supplier, rights licence, title discovery service or torrent resolver.
- Streamarrfs's documented host requires x86_64, Docker and FUSE; its repository describes itself as experimental. The gateway does not make Streamarrfs ARM/Raspberry Pi compatible.
- Only MP4/WebM files are served. No HLS, DASH, MKV transcoding, torrent/magnet resolution, embeds, DRM bypass or provider-specific headers.
- A P2P/WebTorrent source may be used only when the applicable rights contract expressly permits P2P distribution and peer uploads. The public existence of a torrent or indexer listing is not permission.
- The gateway does not independently verify contracts or spoken audio. The operator must confirm both, and ALFAMVIES still checks browser-exposed audio tracks.
- No media catalogue, supplier credentials, title avails or licences are included. Until these are supplied, the provider appears as partner-required and no titles will be playable from this source.
