"use client";

import { useEffect, useState } from "react";

type CategoryCoverage = {
  id: string;
  title: string;
  status: "limited-playback" | "catalogue-only" | "partner-required";
  summary: string;
  playbackProviders: string[];
  metadataProviders: string[];
  partnerTargets: string[];
};

type Provider = {
  id: string;
  name: string;
  status: "integrated" | "needs-configuration" | "metadata-only" | "partner-required" | "review-required" | "connected-unverified";
  description: string;
  nextStep: string;
  website?: string;
};

type ProviderResponse = {
  categories: CategoryCoverage[];
  providers: Provider[];
  region: string;
};

const icons: Record<string, string> = {
  movie: "▣",
  series: "▤",
  anime: "✦",
  cartoon: "◈",
  documentary: "◉",
  "live-tv": "◍",
  sports: "⚽",
  music: "♫",
  games: "▱"
};

const statusLabels: Record<CategoryCoverage["status"], string> = {
  "limited-playback": "RIPRODUZIONE LIMITATA",
  "catalogue-only": "SOLO CATALOGO",
  "partner-required": "FORNITORE NECESSARIO"
};

const providerStatusLabels: Record<Provider["status"], string> = {
  integrated: "INTEGRATO",
  "needs-configuration": "NON CONFIGURATO",
  "metadata-only": "SOLO METADATI",
  "partner-required": "SERVE UN PARTNER",
  "review-required": "DA VERIFICARE",
  "connected-unverified": "COLLEGAMENTO DA VERIFICARE"
};

export function UniversalEntertainmentHub() {
  const [data, setData] = useState<ProviderResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/providers", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Directory provider non disponibile");
        return await response.json() as ProviderResponse;
      })
      .then((response) => {
        setData(response);
        setError("");
      })
      .catch((cause) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError("Impossibile caricare l'elenco dei provider.");
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="universal-hub" id="universal-entertainment" aria-label="Fonti e integrazioni ALFAMVIES">
      <div className="universal-hub-heading">
        <div>
          <span className="shelf-eyebrow">ALFAMVIES · FONTI</span>
          <h2>Fonti e integrazioni</h2>
          <p>Panoramica dei cataloghi, dei servizi di metadati e delle integrazioni di riproduzione disponibili o pianificate.</p>
        </div>
        <span className="hub-region">{data?.region ? "REGIONE " + data.region : "DIRECTORY PROVIDER"}</span>
      </div>

      {error && <p className="hub-error" role="status">{error}</p>}
      {!data && !error && <div className="hub-loading">Caricamento delle fonti…</div>}

      {data && (
        <>
          <div className="universal-category-grid">
            {data.categories.map((category) => (
              <article
                className={"universal-category-card status-" + category.status}
                id={category.id === "movie" ? "movies-coverage" : category.id + "-coverage"}
                key={category.id}
              >
                <span className="universal-category-icon" aria-hidden="true">{icons[category.id] || "◇"}</span>
                <div className="universal-category-copy">
                  <h3>{category.title}</h3>
                  <span className={"coverage-badge " + category.status}>{statusLabels[category.status]}</span>
                </div>
                <p>{category.summary}</p>
                {category.playbackProviders.length > 0 && (
                  <div className="coverage-detail"><strong>Nel player:</strong> {category.playbackProviders.join(", ")}</div>
                )}
                {category.metadataProviders.length > 0 && (
                  <div className="coverage-detail"><strong>Metadati:</strong> {category.metadataProviders.join(", ")}</div>
                )}
                {category.partnerTargets.length > 0 && (
                  <div className="coverage-detail"><strong>Integrazioni possibili:</strong> {category.partnerTargets.join(", ")}</div>
                )}
              </article>
            ))}
          </div>

          <div className="provider-directory">
            <div className="provider-directory-heading">
              <div>
                <span className="shelf-eyebrow">ELENCO INTEGRAZIONI</span>
                <h3>Provider registrati</h3>
              </div>
              <span>{data.providers.length} VOCI</span>
            </div>
            <div className="provider-directory-grid">
              {data.providers.map((provider) => (
                <article className="provider-directory-card" key={provider.id}>
                  <div className="provider-directory-title">
                    <strong>{provider.name}</strong>
                    <span className={"provider-state " + provider.status}>{providerStatusLabels[provider.status]}</span>
                  </div>
                  <p>{provider.description}</p>
                  <small>{provider.nextStep}</small>
                  {provider.website && (
                    <a href={provider.website} target="_blank" rel="noreferrer">Informazioni sul provider ↗</a>
                  )}
                </article>
              ))}
            </div>
            <p className="coverage-detail">
              La presenza in questo elenco non significa che un provider offra già film o serie riproducibili.
              La riproduzione nel player richiede configurazione, diritti validi per il territorio e verifica dell'audio italiano.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
