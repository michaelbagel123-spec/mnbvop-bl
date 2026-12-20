export default function CreditsPage() {
  return (
    <main className="streaming-app credits-page">
      <header className="site-header credits-header">
        <a className="wordmark" href="/" aria-label="Home ALFAMVIES">
          <img className="wordmark-symbol brand-logo" src="/icon.svg" alt="" aria-hidden="true" />
          <span>ALFAMVIES<span className="wordmark-period">.</span></span>
        </a>
        <a className="secondary-action glass-control" href="/">Torna alla home <span>↗</span></a>
      </header>

      <section className="credits-content">
        <span className="shelf-eyebrow">INFORMAZIONI SU ALFAMVIES</span>
        <h1>Crediti e fonti dei dati</h1>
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
            <span className="shelf-eyebrow">DATI DI FILM E SERIE TV</span>
            <h2>The Movie Database (TMDB)</h2>
            <p>Questo prodotto utilizza le API di TMDB, ma non è approvato né certificato da TMDB.</p>
            <p>Quando l’API è configurata, utilizziamo i metadati TMDB e le informazioni regionali sui servizi di streaming. TMDB non ospita né fornisce i film e gli episodi riprodotti su ALFAMVIES.</p>
            <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">Visita TMDB ↗</a>
          </div>
        </article>

        <article className="credits-card">
          <div className="credits-mark">A</div>
          <div>
            <span className="shelf-eyebrow">CATALOGO ANIME</span>
            <h2>AniList</h2>
            <p>AniList fornisce metadati del catalogo anime, come titoli, trame, immagini e valutazioni. Non è un servizio di streaming video.</p>
            <a href="https://anilist.co/" target="_blank" rel="noreferrer">Visita AniList ↗</a>
          </div>
        </article>

        <p className="credits-footnote">ALFAMVIES abilita la riproduzione nel player solo quando una fonte collegata fornisce uno stream che supera i controlli su provenienza e diritti.</p>
      </section>
    </main>
  );
}
