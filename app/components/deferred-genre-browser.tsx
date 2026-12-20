"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { CatalogueItem } from "./genre-browser";

const LazyGenreBrowser = dynamic(
  () => import("./genre-browser").then((module) => module.GenreBrowser),
  {
    ssr: false,
    loading: () => <div className="genre-state" role="status">Caricamento dei generi…</div>
  }
);

export function DeferredGenreBrowser({
  openTitle
}: {
  openTitle: (item: CatalogueItem) => void;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(false);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;

    if (!("IntersectionObserver" in window)) {
      setNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "1200px 0px" });

    observer.observe(anchor);
    return () => observer.disconnect();
  }, []);

  return (
    <div id="genres" ref={anchorRef}>
      {nearViewport && <LazyGenreBrowser openTitle={openTitle} />}
    </div>
  );
}
