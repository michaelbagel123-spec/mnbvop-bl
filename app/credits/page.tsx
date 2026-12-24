export default function CreditsPage() {
  return (
    <main className="streaming-app credits-page">
      <header className="site-header credits-header">
        <a className="wordmark" href="/" aria-label="Home ALFAMVIES">
          <img className="wordmark-symbol brand-logo" src="/icon.svg" alt="" aria-hidden="true" />
          <span>ALFAMVIES<span className="wordmark-period">.</span></span>
        </a>
        <a className="secondary-action glass-control" href="/">Back to Home <span>↗</span></a>
      </header>

      <section className="credits-content">
        <span className="shelf-eyebrow">ABOUT ALFAMVIES</span>
        <h1>Credits & Data Sources</h1>
        <p className="credits-intro">
          ALFAMVIES combines catalogue information and artwork from external data providers.
          Those services help identify titles and discover availability; they do not supply
          ALFAMVIES with video streams or grant playback rights.
        </p>

        <article className="credits-card">
          <img
            src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg"
            alt="TMDB"
            loading="lazy"
            decoding="async"
            fetchPriority="low"
          />
          <div>
            <span className="shelf-eyebrow">MOVIE & TV DATA</span>
            <h2>The Movie Database (TMDB)</h2>
            <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
            <p>When the API is configured, we use TMDB metadata and regional streaming availability information. TMDB does not host or provide the movies and episodes played on ALFAMVIES.</p>
            <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">Visit TMDB ↗</a>
          </div>
        </article>

        <article className="credits-card">
          <div className="credits-mark">A</div>
          <div>
            <span className="shelf-eyebrow">ANIME CATALOGUE</span>
            <h2>AniList</h2>
            <p>AniList provides anime catalogue metadata such as titles, descriptions, images and ratings. It is not a video streaming service.</p>
            <a href="https://anilist.co/" target="_blank" rel="noreferrer">Visit AniList ↗</a>
          </div>
        </article>

        <p className="credits-footnote">ALFAMVIES enables in-player playback only when a connected source provides a stream that passes source and rights checks.</p>
      </section>
    </main>
  );
}
