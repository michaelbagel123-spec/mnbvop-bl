"use client";

import { useEffect, useState } from "react";

type InstallChoice = {
  outcome: "accepted" | "dismissed";
  platform: string;
};

interface DeferredInstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
}

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<DeferredInstallPrompt | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);

    const userAgent = navigator.userAgent;
    setIsIOS(/iPad|iPhone|iPod/i.test(userAgent) ||
      (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1));

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error: unknown) => {
        console.warn("ALFAMVIES offline app shell could not be registered.", error);
      });
    }

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as DeferredInstallPrompt);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowInstructions(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function handleInstall() {
    if (!deferredPrompt) {
      setShowInstructions(true);
      return;
    }

    try {
      const promptEvent = deferredPrompt;
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      setShowInstructions(true);
    }
  }

  if (installed) return null;

  return (
    <>
      <button
        className="cl-header-install"
        type="button"
        onClick={() => void handleInstall()}
        aria-label="Installa ALFAMVIES"
        aria-haspopup="dialog"
        aria-expanded={showInstructions}
        title="Installa ALFAMVIES"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3v11m0 0 4-4m-4 4-4-4M5 16v4h14v-4" />
        </svg>
        <span>Installa</span>
      </button>

      {showInstructions && (
        <div
          className="cl-install-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowInstructions(false);
          }}
        >
          <section className="cl-install-dialog" role="dialog" aria-modal="true" aria-labelledby="cl-install-title">
            <div className="cl-install-dialog-head">
              <h2 id="cl-install-title">Installa ALFAMVIES</h2>
              <button
                type="button"
                className="cl-install-close"
                onClick={() => setShowInstructions(false)}
                aria-label="Chiudi le istruzioni di installazione"
              >
                ×
              </button>
            </div>
            {isIOS ? (
              <>
                <p>Su iPhone o iPad, apri ALFAMVIES in Safari.</p>
                <p>Tocca il pulsante Condividi e scegli <strong>Aggiungi alla schermata Home</strong>, quindi conferma con Aggiungi.</p>
              </>
            ) : (
              <>
                <p>Apri il menu del browser e seleziona <strong>Installa ALFAMVIES</strong> or <strong>Aggiungi alla schermata Home</strong>.</p>
                <p>Su computer, cerca l’icona di installazione nella barra degli indirizzi.</p>
              </>
            )}
            <p className="cl-install-hint">Dopo il primo caricamento, l’app può aprirsi anche offline. La ricerca e lo streaming richiedono comunque una connessione Internet.</p>
          </section>
        </div>
      )}
    </>
  );
}
