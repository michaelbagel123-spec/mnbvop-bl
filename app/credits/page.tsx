export default function CreditsPage() {
  return (
    <main className="streaming-app credits-page">
      <header className="site-header credits-header">
        <a className="wordmark" href="/" aria-label="ALFAMVIES home">
          <span className="wordmark-symbol">A</span>
          <span>ALFAMVIES<span className="wordmark-period">.</span></span>
        </a>
        <a className="secondary-action glass-control" href="/">Back to home <span>↗</span></a>
      </header>

      <section className="credits-content">
        <span className="shelf-eyebrow">ABOUT ALFAMVIES</span>
        <h1>Credits &amp; data sources</h1>
        <p className="credits-intro">
          ALFAMVIES combines catalogue information and artwork from external data providers.
          Those services help identify titles and discover availability; they do not supply
          ALFAMVIES with video streams or grant playback rights.
        </p>

        <article className="credits-card">
          <img
            src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg"
            alt="TMDB"
          />
          <div>
            <span className="shelf-eyebrow">MOVIE &amp; TV DATA</span>
            <h2>The Movie Database (TMDB)</h2>
            <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
            <p>TMDB metadata and regional streaming-provider information are used when the API is configured. TMDB does not host or provide the films and episodes played in ALFAMVIES.</p>
            <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">Visit TMDB ↗</a>
          </div>
        </article>

        <article className="credits-card">
          <div className="credits-mark">A</div>
          <div>
            <span className="shelf-eyebrow">ANIME CATALOGUE</span>
            <h2>AniList</h2>
            <p>AniList supplies anime catalogue metadata such as titles, summaries, artwork and ratings. It is not a video-streaming provider.</p>
            <a href="https://anilist.co/" target="_blank" rel="noreferrer">Visit AniList ↗</a>
          </div>
        </article>

        <p className="credits-footnote">ALFAMVIES only enables in-player playback when a connected source provides a media stream that has passed the application's source and rights checks.</p>
      </section>
    </main>
  );
}
