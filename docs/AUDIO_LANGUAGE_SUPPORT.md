# ALFAMVIES audio language selection

## What the player supports now

For an authorised HLS source, ALFAMVIES reads the alternate audio renditions advertised by the HLS master playlist through HLS.js. When the playlist exposes multiple audio tracks, the player displays an Audio language selector and changes the selected HLS audio rendition without changing the movie source.

A viewer's manual choice is stored in browser local storage under `alfamvies:preferred-audio-language`. The preference is reused on later HLS titles in that browser. HLS.js receives `audioPreference` during player creation so it can select a matching rendition during initial manifest selection; ALFAMVIES also rechecks the current audio group as it is updated. Language tags such as `it`, `ita` and `it-IT` are normalised to readable language names for matching and display.

The selector is conditional: it is shown only when the HLS manifest exposes two or more audio tracks. It does not create or download dubbed audio.

## Current source limits

| ALFAMVIES source | Audio choice |
| --- | --- |
| HLS partner stream with alternate audio renditions, played through HLS.js/MSE | Supported by the ALFAMVIES selector |
| HLS stream with only one audio rendition | No language selector is shown |
| Direct MP4/WebM file URL | Not supported by the custom selector yet |
| Third-party iframe/embed player | Controlled by that provider's own player, not ALFAMVIES |
| Series, episodes and anime | Same HLS support when the exact episode stream is an HLS source with alternate audio renditions |

On browsers that fall back to native HLS playback instead of HLS.js/MSE, the custom ALFAMVIES selector is not available yet. The existing catalogue often resolves to third-party embed players. Cross-origin browser security prevents ALFAMVIES from reading or changing the inside of those players. A title's metadata or its country availability does not prove that an audio dub exists.

## What is needed for direct files

FamilyFlix's completed implementation is a useful reference for the media-processing side: it probes each file's audio streams, selects the requested stream with FFmpeg, and remuxes or transcodes when the browser cannot play that track directly.

That architecture assumes a server which owns or can securely access the media files and has FFmpeg/ffprobe installed. ALFAMVIES is currently a Next.js application deployed on Vercel and does not have that managed media-processing server. To support multiple audio tracks in direct files, ALFAMVIES needs a separate authorised media backend (or a partner that supplies an HLS master playlist with alternate audio renditions). That backend must enforce the partner's playback rights and issue protected, short-lived stream URLs. It should not be simulated by a client-side dropdown or by trying to control an external iframe.

## Verification

The standalone `npm run test:audio` suite and the repository smoke test check:
- readable track labels, including ISO 639 two-letter/three-letter and regional language tags;
- duplicate track-label disambiguation;
- initial HLS audio preference construction;
- matching a saved viewer preference against equivalent language tags;
- wiring the saved preference into the HLS.js player and preserving the manual choice in browser storage.

A passing code/build test verifies these behaviours against the helper and app source. Testing a real title still requires an authorised HLS manifest that actually contains two or more audio renditions.
