# MANGO human-dub supply and integration plan

## Non-negotiable product rule

MANGO plays genuine human-performed dubs only. It does not synthesize voices, clone actors, or turn subtitles into speech. An original official dub supplied by the rights holder is preferred. Where a licensed title has no existing dub in a requested language, ALFAMVIES may commission a new professional studio dub only when the rights holder authorizes it; that track must be labelled as a newly commissioned human dub, not as the original official version.

A language is selectable only when all three are true:
1. The actual audio asset or HLS alternate-audio rendition is available.
2. The supplier confirms it was recorded by human voice performers, not AI/synthetic voices.
3. The contract and title/episode avails grant ALFAMVIES playback rights for the relevant language, territory, business model and window.

## Anime dub-availability index integrated into MANGO

ALFAMVIES now reads the public **MyDubList** dataset for anime using AniList-to-MyAnimeList ID mappings. The dataset is published under CC BY 4.0 and ALFAMVIES queries exactly five languages from that dataset: German, Italian, French, Spanish and Russian. Other dataset languages are deliberately not exposed by MANGO. It reports availability, not audio files. Its confidence tiers are low (at least one automatic source or manual curation), normal (at least two), high (at least three), and very-high (at least four). Manually curated entries appear in every tier regardless of automatic source count. Partial entries are excluded from every confidence tier and shown separately.

The player displays this as a discovery hint only. It does not enable a DUB button, create an audio URL, or claim that a human recording has been obtained. The MANGO player still requires an actual matching audio rendition and a supplier's human-recording and rights attestation.

Required UI credit: “Dub data © MyDubList — https://mydublist.com — CC BY 4.0”.

Official project and dataset:
- https://github.com/Joelis57/MyDubList
- https://mydublist.com

## Additional human-dub discovery leads

These are creator communities and fan-dub projects worth approaching for permission or a collaboration. They are **not** licensed audio libraries for ALFAMVIES by default:

- **ProFAnime** — a fan-made anime audio platform with actual community-recorded tracks. Its current Spanish page lists a fan-made audio dub for *Umamusume: Pretty Derby* episode 2; current Russian, German and Italian pages say no fan dub has been uploaded. The service's terms restrict copying and redistribution, so request written permission and a distribution agreement before any integration. https://profanime.com/dubs
- **HaruHaruDubs / HHD German Dubs** — German fan-dubbing team with a YouTube catalogue and a published *Diabolik Lovers* episode in German; the channel labels the work as a non-commercial fan project. Contact the creators; do not copy the videos or extract audio. https://www.youtube.com/@hhdgermandubs
- **La guilde doubleuse (Fandub Fr)** — French dubbing community with playlists of anime/game fan-dub projects, including Demon Slayer, My Hero Academia, Pokémon and Evangelion. Its channel describes the work as a hobby; ask the creators about current activity and permissions. https://www.youtube.com/@GuildeDoubleuse
- **DUBVERSE — Fandoblaje** — Spanish-language directory of fan-dub studios and projects, including independent collectives and anime titles. Its listing pages are discovery, not proof of audio rights or downloadable masters. https://dubversefandub.vercel.app/
- **Anime Films LA** — self-described team of professional voice actors producing Latin American Spanish anime-related dubs, including trailers, openings and promos. This is a potential Spanish production/community contact, not a full-series library. https://www.youtube.com/@AnimeFilmsLA
- **FumoDub** — listed by a fan-dub wiki as a Russian anime voice-over collective. Its stated domain redirected to an unrelated site when checked, so this lead needs identity verification before contact. https://fandub.wiki/index.php?title=FumoDub
- **Casting Call Club** — active fan-dub audition marketplace; it lists ongoing German and English community projects and roles across multiple languages. Useful to recruit actors for new recordings; many roles are unpaid and any paid or commercial usage must be negotiated separately. https://www.castingcall.club/jobs/fandub
- **Sync Hub DE** — active German fan-dubbing volunteer project listing on Casting Call Club; it says it sometimes works directly with creators and is seeking speakers, translators and singers. It is a volunteer production community, not a catalogue. https://www.castingcall.club/projects/german-fandubs-sync-hub-de

For every creator lead, request a title/episode list, original recording files, a human-performer declaration, proof of rights-holder authorization for derivative dubbing, and a written licence allowing ALFAMVIES to distribute the resulting audio. A fan-created track may still infringe the underlying film/anime rights; the fact that it is free, non-profit or publicly posted does not give ALFAMVIES permission to reuse it.

## More creator-side human-dub leads found

These leads have public evidence of actual human voice work or a dubbing production workflow. They are not automatically ALFAMVIES audio suppliers. Each must confirm that it owns or can license the recording, that it can provide the separate master, and that the underlying title rights holder authorized the fan dub or commissioned dub.

### Russian
- **AniLibria Studio** — a Russian recording studio that explicitly advertises dubbing for films, cartoons, series and video games; its site lists a voice talent roster and recording/directing services. It gives a public studio contact, **anilibria@tripleastudio.online**. This is a strong human-production lead, not proof that its fan-anime catalogue can be relicensed to ALFAMVIES. https://anilibria.studio/
- **SameBand** — its official anime catalogue currently displays 93 titles, including current 2026 episode updates and finished series/films labelled as dubbing or voice-over. A third-party Telegram directory lists **reklama@sameband.studio** for cooperation inquiries. Ask whether tracks are human-recorded, which titles they control, and whether they can license separate audio masters and underlying streaming rights. https://sameband.studio/anime/
- **AniLibria Studio** — confirmed as a studio supplier lead: its official studio site lists a named voice-talent roster with playable voice samples, studio recording services and dubbing for films, cartoons, series and video games. It lists **anilibria@tripleastudio.online** for recording/dubbing inquiries, and its studio Telegram says it is looking for partners/distributors for professional dubbing orders. https://anilibria.studio/
- **VGA Stream dubbing directory** — its current page lists 16 Russian-language voice-over groups. Examples include CozySound (6 titles / 54 episodes), BebraDub (8 / 41), AniLibria (3 / 44), HarukaDub (8 / 8), AniDub (2 / 19), TapTapDub (4 / 30) and SamuraiDUB (1 / 12). This is a discovery index, not a verified legal audio host. https://vga-stream.ru/dubs/
- **Voice Acting Team** — Russian fan-dub studio with a site describing dubbing for anime, series, films and cartoons, plus a member/voice-actor roster and a project proposal workflow. Contact through its [official Telegram link](https://voiceactingteam-dub.ru/). A public site says it accepts new actors and project suggestions. https://voiceactingteam-dub.ru/

### Italian
- **Doppiaggio Blue Amatoriale** — Italian amateur dubbing site explicitly covering anime, TV series and films, and inviting voice performers to take part. Its contact page lists **Gavriel Battiato** and **Gavrielrock@gmail.com**. Its page describes non-professional dubbing practice, not a commercial distribution catalogue. https://doppiaggioblueamatoriale.yolasite.com/
- **N&N Dub Stuff** — Italian fan-dubbing channel with a credited *Soul Mart* trailer dub in Italian; the video names the performers and says the production is non-profit. It is an actual human-performance example, but a trailer is not a full episode and the creator says only the voices are theirs. Ask for the isolated master and permissions from both the voice team and animation owner. [Example recording](https://www.youtube.com/watch?v=qhXMVH0QDYk)
- **Fabulous Beasts ITA** — published an Italian fan-dubbed episode 2 with a named voice cast in September 2026. This shows an active Italian-dub creator project, but the original animation rights remain with its owner; ask about the recording and permission before any platform use. [Example episode](https://www.youtube.com/watch?v=9BulRiu2Kug)
- **ZeroMic** — Italian amateur dubbing group focused on parody/abridged anime fan series, including *Dragon Ball Z Abridged* and *Hellsing Ultimate Abridged*. This is a creator/community contact, not an official soundtrack library. [Channel profile](https://socialdiscovery.app/it/youtube/channel/zeromic).
- **ReikaSole** — long-running Italian fandub creator with anime/film voice-performance examples and collaboration videos. Its published description frames the work as personal practice/entertainment; treat it as a creator outreach lead, not an audio library. https://www.youtube.com/@reikasole

### German
- **HaruHaruDubs / HHD German Dubs** — a current German fan-dubbing community for anime and Japanese games. Its YouTube channel lists 111 videos and recent uploads, including multi-episode *Diabolik Lovers* German dubs; individual productions are labelled non-commercial fan projects. Contact the creators through their [YouTube channel](https://www.youtube.com/@hhdgermandubs) or [Discord](https://discord.gg/3f9zzrqMVX).
- **Over9000!Studio** — German hobby voice actors producing German dubs for fan-animation projects; its public channel also has a German fan-dub trailer for *Yu-Gi-Oh! GX* season 4. It expressly says this is a non-commercial, unofficial fan project. https://www.youtube.com/@Over9000StudioDE
- **AmatoryStudio** — historic German anime fan-dub channel with a catalogue of short human-voiced fan-dub clips from 2010–2013. The activity is old, so it is a low-priority archive/contact lead rather than an active supplier. https://www.youtube.com/@AmatoryStudio

### French
- **La guilde doubleuse [Fandub Fr]** — French fan-dubbing group with playlists spanning *Demon Slayer*, *My Hero Academia*, *Pokémon*, *Neon Genesis Evangelion*, *Pandora Hearts* and other franchises. The creator now describes dubbing as a hobby and says activity has slowed, so ask about the status of existing recordings and whether any rights-holder-approved collaboration is possible. https://www.youtube.com/@GuildeDoubleuse
- **RythmoClip** — a browser-based French fandub production/collaboration tool: performers can take roles, record against a timed rythmo band, collaborate with friends and export a dubbed scene/video. It is a production tool, not a finished dubbed-audio catalogue. https://www.rythmoclip.com/dub-anime

### Spanish
- **DUBVERSE — Fandoblaje** — directory of Spanish-language independent fandub teams and projects. Its studio page lists groups including Atsa Studios, Comunidad Doblaje Latino Internacional, Doblalovers Fandubs, Essential Fandubs, Resonancia Fandub, S. KOGARASHI TV, Shonen Project and others. This is a useful creator/contact map; its entries themselves state that many projects are unofficial or non-profit. https://dubversefandub.vercel.app/estudios
- **Yashua Dub Studios** — a Latin American Spanish fan-dub channel with 37,000+ subscribers and 330 videos at the time of discovery. Public listings show episode-length material for titles such as *Chuunibyou*, *Nijiiro Days*, *Sora No Otoshimono* and *Okusama ga Seitokaichou*. These are human fan performances, not cleared audio masters. https://www.youtube.com/@YashuaDubStudios7
- **Anime Films LA** — voice-actor group producing Spanish anime-related fan dubs, trailers, openings and promos. A potential actor/production contact, not a full-episode library. https://www.youtube.com/@AnimeFilmsLA

### Cross-language actor recruitment
- **Casting Call Club** — the fan-dub listing page showed more than 1,300 open roles at the time of discovery, including German/English fandubs and several anime projects. Useful for commissioning new voice performances, but many projects are volunteer/unpaid and commercial rights need to be negotiated directly. https://www.castingcall.club/jobs/fandub
- **Voice Acting Club** — international voice-acting community that can help identify actors, directors and collaborators across target languages. It is a recruitment community, not a dub catalogue. https://voiceactingclub.com/

## Best supplier route found

### 1. Vubiquity — lead candidate for studio and independent film/TV

Publicly documented capabilities:
- Content Licensing sources and licenses Hollywood and independent films and series from hundreds of suppliers, across more than 50 languages.
- Its Localization service covers origination, translation, conforming and QC for subtitle and audio-dub tracks. It describes award-winning in-house localization talent and partner translators and studios in more than 80 language pairs.
- Its VOD Packaging and Delivery service handles media processing, secure transcoding, packaging and delivery across 2,000+ OTT/STB endpoints. It says assets such as audio, video and timed text can be componentized and reassembled on output.
- A published Lionsgate collaboration describes synchronizing multiple audio and subtitle tracks in a cloud content library with an 18,000+ title film/TV catalogue.

**Why this is the strongest first enquiry:** it is the only candidate found that publicly combines content licensing, dubbing origination/QC and large-scale VOD packaging under one provider. Ask for existing human-recorded dub masters first; where missing, ask whether its studio network can produce human-actor dubs with no AI voice synthesis.

**Important qualification:** Vubiquity's public pages also mention AI/ML tools in its broader media supply chain. ALFAMVIES must require a written human-only dubbing workflow and a prohibition on synthetic/AI-generated replacement voices for every MANGO asset. The public page does not publish a self-service API schema or guarantee that every title has every dub language. The current public Content Cloud page is marked 'zOld'; do not implement against that legacy page as though it were current API documentation. Request current Media Suite/MetaVU, licensing, delivery and authentication specifications.

Official routes:
- Content licensing: https://www.vubiquity.com/service/content-licensing/
- Human dubbing/localization and QC: https://www.vubiquity.com/service/localization/
- VOD packaging and delivery: https://www.vubiquity.com/service/packaging-and-delivery/
- Official business contact form: https://www.vubiquity.com/contact-us/

### 2. SoFast — candidate for packaged multi-title VOD

Publicly documented capabilities:
- Curated movies, series, documentaries and kids VOD packages for AVOD, SVOD and TVOD under one agreement, with title/territory rights management.
- Says VOD can be delivered as files with full metadata/artwork and its wider platform can integrate via files, feeds or API.
- Its catalogue is marketed as organized by genre, language, territory and rights availability.

**Important qualification:** SoFast's public FAQ says localization can use subtitling and its Instant AI Dubbing. That AI product is excluded from MANGO. Its VOD pages do not expressly guarantee that a title's language field means an included human-recorded audio dub. The enquiry must request existing studio-recorded alternate audio tracks and their actual assets, not AI dubbing or subtitle-only language support.

Official routes:
- VOD supply: https://www.sofast.tv/vod/
- Catalogue: https://www.sofast.tv/catalogue/
- Contact form: https://www.sofast.tv/contact/index.html
- Published general business email: Contact@sofast.tv

### 3. AniBiz — direct anime rights-holder route

AniBiz is a B2B marketplace connecting anime IP rights holders with companies that license anime content and characters. Its public site lists verified licensors and a title inquiry workflow. Its One Piece listing identifies Toei Animation and states 1,183 episodes; title-level 'Where to Watch' and detailed material is member-gated.

Use AniBiz to approach anime licensors for territory-specific streaming rights and official dubbed masters. AniBiz itself is not a playback API, media CDN or proof that a particular season/dub is available to ALFAMVIES.

Official routes:
- Anime rights marketplace: https://anibiz.com/
- About / licensee onboarding: https://anibiz.com/about
- Published licensing-team email: cs@anibiz.com
- Example One Piece licensor/title page: https://anibiz.com/anime/07b8672b-4b14-426b-a467-6c70d54d1786/one-piece

### 4. Studio Dome — possible independent-film supplement

Studio Dome advertises worldwide independent film/TV distribution, TVOD/SVOD/AVOD licensing, rights management, and dubbed audio tracks for territories a film is sold into. It also offers dubbing as an add-on for sales agents/distributors.

**Qualification required:** its public pages do not say whether every dub is human-recorded or whether it will license a complete catalogue to a new streaming service. Require human voice talent, actual separate audio deliverables and streaming rights in writing.

Official routes:
- Services: https://studiodome.com/services
- Worldwide distribution: https://studiodome.com/services/worldwide-distribution
- Aggregation / catalog deals: https://studiodome.com/services/aggregation
- Published catalog-business email: info@studiodome.com

## Routes deliberately excluded from MANGO

- Filmhub's published standard delivery package specifies one MP4 video with AAC stereo audio and separate SRT text tracks. It does not promise alternate human-dub audio renditions as part of its standard package.
- SyncWords' current dubbing product explicitly markets AI dubbing.
- SoFast Instant AI Dubbing and ElevenLabs Dubbing are AI-voice products. They must not be used for MANGO's human-only audio.
- TMDB, AniList, JustWatch and watch-provider metadata do not supply media assets or grant playback rights.
- Third-party embedded stream servers cannot be treated as a dub source because ALFAMVIES cannot inspect their cross-origin player audio and has no title-level distribution agreement.

### 5. Professional human dubbing studios — fill language gaps

These companies are not automatically content licensors. Use them as commissioned dubbing vendors only after the film/series owner authorizes localization and the relevant territory rights:

- **ZOO Digital** — explicitly describes authentic dubbing with actors and directors, its own studios and more than 230 partner studios/vendors. It describes voice casting, auditions, script adaptation, recording, mix QC, and packaged delivery. Official routes: https://www.zoodigital.com/services/dubbing/ and https://www.zoodigital.com/dubbing-inquiries/; public business email: info@zoodigital.com.
- **VSI Group** — says its dubbing process uses translators, dialogue authors, directors, dubbing actors and audio engineers, with studios across 25 countries. It covers live-action, animation, feature films, broadcast series and documentaries. Official route: https://www.vsi.tv/services/dubbing.
- **Iyuno** — offers full-service dubbing from casting through final mix, performed by actors and creative teams in owned studios. Its public page says technology/AI tools support workflows while performances remain human-led. The agreement must separately prohibit synthetic voice generation and voice cloning for MANGO. Official route: https://iyuno.com/services/dubbing.
- **Deluxe** — offers voice casting, star talent, translation/adaptation, lip-sync dubbing, mixing and remote recording, and advertises support for 120+ languages. Official route: https://www.bydeluxe.com/localization/.

**Important:** These are production vendors, not a legal shortcut to a film library. They need the source video, dialogue/script materials, isolated music-and-effects audio where available, rights-holder approval, and a paid project order. A new dub made by professional actors is a genuine human dub, but it is not the original official theatrical/TV dub unless that studio or rights holder confirms it is the official version. MANGO must label the provenance accurately.

## Required answers from every supplier before onboarding

1. Can you provide the original licensed video master and every existing human-recorded dubbed audio track for the exact title, season and episode?
2. For each dub, what language/locale, edition, version, runtime, channel layout, studio, performer/voice-cast details and audio asset identifier are supplied?
3. Which audio tracks are original official dubs versus newly commissioned dubs? Can the supplier guarantee in writing that the supplied human dubs contain no AI/synthetic voice generation or voice cloning?
4. Are dub rights included in ALFAMVIES' rights grant for Italy (and other selected countries), AVOD/SVOD/TVOD, web/CTV/mobile, and the full license window?
5. Can delivery be HLS master playlists with alternate audio, DASH with audio adaptation sets, or separate WAV/PCM audio files plus exact synchronized runtime/offset? For HLS, provide a test master playlist with EXT-X-MEDIA audio groups and stable language/name metadata.
6. Can you provide a machine-readable availability/avails feed, API specification, auth model, signed playback manifest, webhooks and sandbox/test title?
7. What are the setup fees, minimum guarantees, per-title/per-language charges, royalty/revenue-share, territory limits, term and minimum title/episode commitment?

Reject a feed where 'language' means only metadata, subtitle availability, AI localization, or territory of sale rather than a separate human-recorded audio asset.

## ALFAMVIES integration contract

The current partner-feed adapter supports a Vubiquity supplier ID as well as SoFast. It expects a normalized schema-v1 JSON catalogue feed. If a supplier has a different API, implement a server-side adapter from the supplier's documented API to this internal schema; do not guess undocumented endpoints.

Each title/episode's humanDubs entry includes:
- language: BCP-47 code in MANGO's allowlist: de, it, fr, es or ru
- label: viewer-facing dub label
- renditionName: exact HLS audio rendition NAME or native audio-track label
- recordingType: human-recorded
- rightsReference: supplier's title/language/territory dub entitlement reference

The playback server validates this metadata and strips the private entitlement reference before it reaches the browser. The DUB UI enables only the supplier-attested dub whose exact rendition is detected in the media. It will not enable a random detected track or a missing language. The media provider must provide CORS access to HLS manifests/segments or a supported native multi-audio file.

If a supplier delivers a separate audio file rather than a multitrack HLS master, ALFAMVIES can use a media packaging layer. Cloudflare Stream documents an API to attach an additional audio file to an already-uploaded video and publish it as an audio track. This is only media infrastructure: it does not supply the video, dub recording, or legal rights. The asset must still be delivered by a supplier under the MANGO licence.

## Pilot rollout

1. Start with one rights-cleared feature film and one full episode/season sample, preferably with two existing human dubs (for example English and Italian).
2. Verify that the delivered WAV/PCM or HLS tracks are real, continuous dubbed performances and synchronize correctly against the video.
3. Check actual rights, territory, title/episode identity, audio language, timing, loudness, and the supplier's human-recording declaration.
4. Integrate the first licensed supplier feed in Vercel preview; only publish the title/language pair after end-to-end playback succeeds.
5. Scale title and language coverage from the supplier's current avails rather than showing every language on every title.

**Current status:** code-side MANGO human-dub validation and player switching are implemented in the feature branch. No supplier has yet issued an ALFAMVIES contract, title/episode avails, real human-dub media assets, API credentials or feed. Therefore no movie or series can honestly be marked as having new MANGO dubs until a supplier provides the first pilot package.