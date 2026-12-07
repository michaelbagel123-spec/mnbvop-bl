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
  "limited-playback": "LIMITED IN-PLAYER SOURCES",
  "catalogue-only": "CATALOGUE ONLY",
  "partner-required": "SUPPLIER NEEDED"
};

const providerStatusLabels: Record<Provider["status"], string> = {
  integrated: "INTEGRATED",
  "needs-configuration": "NOT CONNECTED",
  "metadata-only": "METADATA ONLY",
  "partner-required": "PARTNER NEEDED",
  "review-required": "REVIEW REQUIRED",
  "connected-unverified": "FEED SET — VERIFY"
};

export function UniversalEntertainmentHub() {
  const [data, setData] = useState<ProviderResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/providers", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Provider directory unavailable");
        return await response.json() as ProviderResponse;
      })
      .then((response) => setData(response))
      .catch((cause) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError("Provider coverage could not be loaded.");
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="universal-hub" id="universal-entertainment" aria-label="Universal entertainment coverage">
      <div className="universal-hub-heading">
        <div>
          <span className="shelf-eyebrow">ONE PLATFORM · MULTIPLE PROVIDERS</span>
          <h2>Entertainment, all in one place</h2>
          <p>One catalogue and playback architecture for films, series, anime, live channels, sports, music and games.</p>
        </div>
        <span className="hub-region">{data?.region ? "REGION " + data.region : "PROVIDER DIRECTORY"}</span>
      </div>

      {error && <p className="hub-error" role="status">{error}</p>}
      {!data && !error && <div className="hub-loading">Loading provider coverage…</div>}

      {data && (
        <>
          <div className="universal-category-grid">
            {data.categories.map((category) => (
              <article className={"universal-category-card status-" + category.status} id={category.id === "movie" ? "movies-coverage" : category.id + "-coverage"} key={category.id}>
                <span className="universal-category-icon" aria-hidden="true">{icons[category.id] || "◇"}</span>
                <div className="universal-category-copy">
                  <h3>{category.title}</h3>
                  <span className={"coverage-badge " + category.status}>{statusLabels[category.status]}</span>
                </div>
                <p>{category.summary}</p>
                {category.playbackProviders.length > 0 && (
                  <div className="coverage-detail"><strong>In-player:</strong> {category.playbackProviders.join(", ")}</div>
                )}
                {category.metadataProviders.length > 0 && (
                  <div className="coverage-detail"><strong>Discovery:</strong> {category.metadataProviders.join(", ")}</div>
                )}
                {category.partnerTargets.length > 0 && (
                  <div className="coverage-detail"><strong>Supplier path:</strong> {category.partnerTargets.join(", ")}</div>
                )}
              </article>
            ))}
          </div>

          <div className="provider-directory">
            <div className="provider-directory-heading">
              <div><span className="shelf-eyebrow">INTEGRATION DIRECTORY</span><h3>Connected sources & supplier slots</h3></div>
              <span>{data.providers.length} PROVIDERS</span>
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
                  {provider.website && <a href={provider.website} target="_blank" rel="noreferrer">Provider information ↗</a>}
                </article>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
