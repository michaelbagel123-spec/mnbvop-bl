# ALFAMVIES audio language selection

## What the player supports now

For an authorised HLS source, ALFAMVIES uses HLS.js **1.7.5 or newer** to read the alternate audio renditions advertised by the HLS master playlist. The Dub selector is built from `hls.allAudioTracks`, so it can list renditions across all advertised media groups rather than only the audio group attached to the current quality level.

When a viewer selects a rendition, ALFAMVIES passes that manifest track to `hls.setAudioOption()`. HLS.js can select the matching track in the active group or move to a quality level with the requested audio group. The normal selection path is scheduled rather than forcing an immediate buffer flush, reducing the chance of a playback interruption. The UI updates its active-track indicator when HLS.js emits `AUDIO_TRACK_SWITCHED`.

A viewer's manual choice is stored in browser local storage under `alfamvies:preferred-audio-language`. The preference is reused on later HLS titles in that browser. HLS.js receives `audioPreference` during player creation so it can select a matching rendition during initial manifest selection; ALFAMVIES also rechecks all advertised audio renditions as track groups are updated. Language tags such as `it`, `ita` and `it-IT` are normalised to readable language names for matching and display.

The Dub button is positioned near the lower-right captions/settings area of the player. It lists selectable options only when an HLS manifest actually advertises alternate audio renditions. It does not create or download dubbed audio.

## Additional resolver path: AniFlow (movies and TV)

For a movie or an exact TV episode, the server can query the configurable AniFlow API after the ALFAMVIES-managed FFmpeg library and before metadata/provider fallbacks. The response is accepted only when it contains a usable HTTPS HLS manifest. The resolver prefers one manifest with multiple declared language renditions; otherwise, it can expose multiple explicitly language-labelled single-language HLS sources through the existing MANGO stream-switching UI.

The player remains the authority for in-manifest audio availability: HLS.js must discover the actual alternate renditions before it offers an in-place track switch. Separate-stream choices are created only from source rows that expose an explicit language label and matching language code. AniFlow source rows without a valid HLS URL are ignored.

Configure `ALFAMVIES_ANIFLOW_API_URL` to override the default `https://api.aniflow.cc`. A self-hosted instance is recommended for reliability; the upstream project documents datacenter/Cloudflare availability limits. A resolver result is not proof of a distribution licence, and this adapter does not verify source rights.

## Current source limits

| ALFAMVIES source | Audio choice |
| --- | --- |
| HLS partner stream with alternate audio renditions, played through HLS.js/MSE | Supported by the ALFAMVIES selector |
| HLS stream with only one audio rendition | No language selector is shown |
| Direct MP4/WebM file URL | Not supported by the custom selector yet |
| Third-party iframe/embed player | The lower ALFAMVIES Dub menu can explain the limitation, but track selection remains inside that provider's player; ALFAMVIES cannot inspect or control it |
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
- wiring the saved preference into the HLS.js player and preserving the manual choice in browser storage;
- listing `allAudioTracks` across media groups, selecting through `setAudioOption()`, and waiting for `AUDIO_TRACK_SWITCHED` before marking a track active.

A passing code/build test verifies these behaviours against the helper and app source. Testing a real title still requires an authorised HLS manifest that actually contains two or more audio renditions.


## Volume and embed-server preference

Direct-file and HLS video now open unmuted at 80% by default. The viewer's last non-zero video volume is remembered per browser and applied to the next title. Browser autoplay restrictions can still block audible autoplay; in that case ALFAMVIES displays a **Play with sound** action instead of silently muting the movie. Third-party iframe audio remains controlled by the provider.

For Streamly-compatible external embeds, ALFAMVIES remembers the last server the viewer explicitly selected and tries it first for later titles. If the iframe itself fails to load, it advances to the next configured server. The VidFast and VidLink URLs explicitly disable automatic playback (autoPlay=false / autoplay=false) so those providers do not start silently muted; viewers press Play inside the provider player, which starts from a user gesture and lets the provider retain its own volume and audio controls. ALFAMVIES displays an instruction above the iframe. Cross-origin restrictions mean an embed may render an internal “not available” page without triggering the iframe error event; ALFAMVIES cannot reliably detect that the movie itself is playing and therefore does not label an unverified server “best” or “working”.

The separate FamilyFlix project is a local desktop movie-library application with its own Express playback backend and FFmpeg. It does not publish third-party streaming-provider server URLs to add to ALFAMVIES. Its audio-track code can inspect and switch tracks in files the owner already has; it is not a dubbed-film catalogue.
