"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";

export type LibraryItem = {
  id: string;
  source?: "catalogue" | "vimeo" | "commons" | "partner";
  mediaType: "movie" | "tv" | "live";
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  rating: number | null;
  directAvailable?: boolean;
  progressPercent?: number;
};

type CollectionStatus = "watchlist" | "owned" | "physical" | "digital" | "online" | "wanted" | "acquiring";
type CollectionSource = "Blu-ray" | "DVD" | "Digital copy" | "Streaming service" | "Other";
type CollectionQuality = "4K" | "1080p" | "720p" | "480p" | "SD" | "Unknown";

type CollectionRecord = {
  status: CollectionStatus;
  source: CollectionSource | "";
  quality: CollectionQuality | "";
  owner: string;
  seasons: string;
  notes: string;
  updatedAt: number;
};

type Props = {
  items: LibraryItem[];
  onRemove: (id: string) => void;
  onImportItems: (items: LibraryItem[]) => void;
};

const STORAGE_KEY = "alfamvies:collection-records:v1";
const STATUSES: Array<{ value: CollectionStatus; label: string }> = [
  { value: "watchlist", label: "Da guardare" },
  { value: "owned", label: "Posseduto" },
  { value: "physical", label: "Copia fisica" },
  { value: "digital", label: "Copia digitale" },
  { value: "online", label: "Accesso streaming" },
  { value: "wanted", label: "Da acquistare" },
  { value: "acquiring", label: "In acquisizione" }
];
const SOURCES: CollectionSource[] = ["Blu-ray", "DVD", "Digital copy", "Streaming service", "Other"];
const QUALITIES: CollectionQuality[] = ["4K", "1080p", "720p", "480p", "SD", "Unknown"];
const SOURCE_LABELS: Record<CollectionSource, string> = {
  "Blu-ray": "Blu-ray",
  "DVD": "DVD",
  "Digital copy": "Copia digitale",
  "Streaming service": "Servizio streaming",
  "Other": "Altro"
};

function emptyRecord(): CollectionRecord {
  return {
    status: "watchlist",
    source: "",
    quality: "",
    owner: "",
    seasons: "",
    notes: "",
    updatedAt: Date.now()
  };
}

function normaliseRecord(value: unknown): CollectionRecord {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const status = STATUSES.some((option) => option.value === raw.status)
    ? raw.status as CollectionStatus
    : "watchlist";
  const source = SOURCES.includes(raw.source as CollectionSource) ? raw.source as CollectionSource : "";
  const quality = QUALITIES.includes(raw.quality as CollectionQuality) ? raw.quality as CollectionQuality : "";
  const clean = (entry: unknown, max: number) => typeof entry === "string" ? entry.slice(0, max) : "";
  return {
    status,
    source,
    quality,
    owner: clean(raw.owner, 120),
    seasons: clean(raw.seasons, 160),
    notes: clean(raw.notes, 1000),
    updatedAt: typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now()
  };
}

function isSafeId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && /^[a-zA-Z0-9:_-]+$/.test(value);
}

function safePoster(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

function normaliseImportedItem(value: unknown): LibraryItem | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!isSafeId(raw.id) || typeof raw.title !== "string" || !raw.title.trim() ||
      !["movie", "tv", "live"].includes(String(raw.mediaType))) return null;
  const rating = typeof raw.rating === "number" && Number.isFinite(raw.rating) ? raw.rating : null;
  const source = ["catalogue", "vimeo", "commons", "partner"].includes(String(raw.source))
    ? raw.source as LibraryItem["source"]
    : undefined;
  return {
    id: raw.id,
    title: raw.title.slice(0, 255),
    mediaType: raw.mediaType as LibraryItem["mediaType"],
    year: typeof raw.year === "string" ? raw.year.slice(0, 12) : "",
    overview: typeof raw.overview === "string" ? raw.overview.slice(0, 5000) : "",
    poster: safePoster(raw.poster),
    rating,
    ...(source ? { source } : {}),
    ...(typeof raw.directAvailable === "boolean" ? { directAvailable: raw.directAvailable } : {}),
    ...(typeof raw.progressPercent === "number" && Number.isFinite(raw.progressPercent)
      ? { progressPercent: Math.min(100, Math.max(0, raw.progressPercent)) }
      : {})
  };
}

export function CollectionManager({ items, onRemove, onImportItems }: Props) {
  const [records, setRecords] = useState<Record<string, CollectionRecord>>({});
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CollectionStatus | "all">("all");
  const [notice, setNotice] = useState("");
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      const parsed = stored ? JSON.parse(stored) as unknown : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const next: Record<string, CollectionRecord> = {};
        for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (isSafeId(id)) next[id] = normaliseRecord(value);
        }
        setRecords(next);
      }
    } catch {
      setRecords({});
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      setNotice("Lo spazio di archiviazione del browser è esaurito: le modifiche potrebbero non essere salvate dopo questa sessione.");
    }
  }, [records, ready]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return items.filter((item) => {
      const record = records[item.id] || emptyRecord();
      const matchesStatus = filter === "all" || record.status === filter;
      const matchesText = !term || (item.title + " " + item.year + " " + record.owner + " " + record.notes)
        .toLocaleLowerCase().includes(term);
      return matchesStatus && matchesText;
    });
  }, [items, records, search, filter]);

  const ownedCount = useMemo(() => items.filter((item) => {
    const status = records[item.id]?.status || "watchlist";
    return status === "owned" || status === "physical" || status === "digital";
  }).length, [items, records]);

  function updateRecord(id: string, patch: Partial<CollectionRecord>) {
    setRecords((current) => ({
      ...current,
      [id]: { ...(current[id] || emptyRecord()), ...patch, updatedAt: Date.now() }
    }));
  }

  function exportBackup() {
    const backup = {
      format: "alfamvies-library",
      version: 1,
      exportedAt: new Date().toISOString(),
      items,
      records: Object.fromEntries(items.map((item) => [item.id, records[item.id] || emptyRecord()]))
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "alfamvies-library-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Backup della libreria scaricato.");
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setNotice("Il backup è troppo grande. Scegli un file inferiore a 3 MB.");
      return;
    }
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      if (parsed.format !== "alfamvies-library" || parsed.version !== 1 ||
          !Array.isArray(parsed.items) || parsed.items.length > 2000) {
        throw new Error("Formato di backup non supportato.");
      }
      const importedItems = parsed.items.map(normaliseImportedItem).filter((item): item is LibraryItem => Boolean(item));
      if (importedItems.length === 0 && parsed.items.length > 0) {
        throw new Error("Nessun titolo valido trovato nel backup.");
      }
      const importedIds = new Set(importedItems.map((item) => item.id));
      const importedRecords: Record<string, CollectionRecord> = {};
      if (parsed.records && typeof parsed.records === "object" && !Array.isArray(parsed.records)) {
        for (const [id, value] of Object.entries(parsed.records as Record<string, unknown>)) {
          if (importedIds.has(id)) importedRecords[id] = normaliseRecord(value);
        }
      }
      setRecords((current) => ({ ...current, ...importedRecords }));
      onImportItems(importedItems);
      setNotice("Importati " + importedItems.length + (importedItems.length === 1 ? " titolo." : " titoli.") + " I titoli già presenti sono stati mantenuti.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Impossibile leggere il backup della libreria.");
    }
  }

  function removeItem(id: string) {
    onRemove(id);
    setRecords((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  return (
    <section className="cl-collection-manager" aria-labelledby="cl-collection-title">
      <div className="cl-collection-heading">
        <div>
          <div className="cl-eyebrow">CATALOGO PERSONALE</div>
          <h2 id="cl-collection-title">Dettagli della collezione</h2>
          <p>Tieni traccia dei titoli che possiedi, del formato, della qualità, del proprietario e delle stagioni disponibili.</p>
        </div>
        <div className="cl-collection-actions">
          <button type="button" onClick={exportBackup} disabled={items.length === 0}>Esporta backup</button>
          <button type="button" onClick={() => importRef.current?.click()}>Importa backup</button>
          <input ref={importRef} className="cl-collection-file" type="file" accept="application/json,.json" onChange={(event) => void importBackup(event)} />
        </div>
      </div>

      <div className="cl-collection-summary">
        <span><strong>{items.length}</strong> titoli salvati</span>
        <span><strong>{ownedCount}</strong> segnati come posseduti</span>
        <span>Salvato solo in questo browser</span>
      </div>

      <div className="cl-collection-toolbar">
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cerca nella tua libreria" aria-label="Cerca nella tua libreria" />
        <select value={filter} onChange={(event) => setFilter(event.target.value as CollectionStatus | "all")} aria-label="Filtra per stato della collezione">
          <option value="all">Tutti gli stati</option>
          {STATUSES.map((status) => <option value={status.value} key={status.value}>{status.label}</option>)}
        </select>
      </div>

      {items.length === 0 ? (
        <div className="cl-collection-empty">Salva un titolo dal banner in evidenza o dai risultati di ricerca per creare il tuo catalogo personale.</div>
      ) : filteredItems.length === 0 ? (
        <div className="cl-collection-empty">Nessun titolo salvato corrisponde a questo filtro.</div>
      ) : (
        <div className="cl-collection-list">
          {filteredItems.map((item) => {
            const record = records[item.id] || emptyRecord();
            return (
              <article className="cl-collection-item" key={item.id}>
                <div className="cl-collection-item-heading">
                  <div className="cl-collection-art">
                    {item.poster ? <img src={item.poster} alt="" loading="lazy" decoding="async" /> : <span>ALFA</span>}
                  </div>
                  <div className="cl-collection-item-title">
                    <strong>{item.title}</strong>
                    <span>{item.year || "Film"} · {item.mediaType === "tv" ? "Serie TV" : item.mediaType === "live" ? "In diretta" : "Film"}</span>
                  </div>
                  <button type="button" className="cl-collection-remove" onClick={() => removeItem(item.id)} aria-label={"Rimuovi " + item.title + " dalla tua libreria"}>Rimuovi</button>
                </div>

                <div className="cl-collection-fields">
                  <label>
                    <span>Stato</span>
                    <select value={record.status} onChange={(event) => updateRecord(item.id, { status: event.target.value as CollectionStatus })}>
                      {STATUSES.map((status) => <option value={status.value} key={status.value}>{status.label}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Formato / fonte</span>
                    <select value={record.source} onChange={(event) => updateRecord(item.id, { source: event.target.value as CollectionSource | "" })}>
                      <option value="">Non impostato</option>
                      {SOURCES.map((source) => <option value={source} key={source}>{SOURCE_LABELS[source]}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Qualità</span>
                    <select value={record.quality} onChange={(event) => updateRecord(item.id, { quality: event.target.value as CollectionQuality | "" })}>
                      <option value="">Non impostato</option>
                      {QUALITIES.map((quality) => <option value={quality} key={quality}>{quality === "Unknown" ? "Non specificata" : quality}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Proprietario / condiviso con</span>
                    <input value={record.owner} maxLength={120} onChange={(event) => updateRecord(item.id, { owner: event.target.value })} placeholder="Nome facoltativo" />
                  </label>
                  {item.mediaType === "tv" && (
                    <label>
                      <span>Stagioni disponibili</span>
                      <input value={record.seasons} maxLength={160} onChange={(event) => updateRecord(item.id, { seasons: event.target.value })} placeholder="es. Stagioni 1–3" />
                    </label>
                  )}
                  <label className="cl-collection-notes">
                    <span>Note</span>
                    <textarea value={record.notes} maxLength={1000} onChange={(event) => updateRecord(item.id, { notes: event.target.value })} placeholder="Note facoltative" rows={2} />
                  </label>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {notice && <p className="cl-collection-notice" role="status">{notice}</p>}
      <p className="cl-collection-footnote">I dettagli della collezione e i backup restano su questo dispositivo, a meno che tu non esporti o condivida il file. Sono separati dalla riproduzione e non modificano le impostazioni audio di MANGO.</p>
    </section>
  );
}
