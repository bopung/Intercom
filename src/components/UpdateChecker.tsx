import { useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { Icon } from "./Icon";

type LatestApk = {
  version: string;
  versionCode: number;
  url: string;
};

export function UpdateChecker() {
  const [latest, setLatest] = useState<LatestApk | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const downloadRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    const check = async () => {
      try {
        const current = await CapacitorApp.getInfo();
        const response = await fetch("/app-update.json", { cache: "no-store" });
        if (!response.ok) return;
        const update = (await response.json()) as LatestApk;
        if (!cancelled && Number(update.versionCode) > Number(current.build)) setLatest(update);
      } catch {
        // Update checks must not block voice or music when offline.
      }
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!latest) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    downloadRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLatest(null);
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      previousFocus.current?.focus();
    };
  }, [latest]);

  if (!latest) return null;

  async function downloadUpdate() {
    if (!latest) return;
    setDownloading(true);
    setDownloadError("");
    try {
      await Browser.open({ url: latest.url });
      setLatest(null);
    } catch {
      setDownloadError("Download tidak dapat dibuka. Periksa koneksi lalu coba lagi.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="update-backdrop" onClick={(event) => {
      if (event.target === event.currentTarget) setLatest(null);
    }}>
      <section ref={dialogRef} className="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title" aria-describedby="update-description">
        <button className="icon-button update-close" type="button" aria-label="Tutup pemberitahuan update" onClick={() => setLatest(null)}>
          <Icon name="close" size={18} />
        </button>
        <Icon name="external" size={28} className="update-icon" />
        <h2 id="update-title">Update APK tersedia</h2>
        <p id="update-description">Versi {latest.version} membawa update native terbaru. Download hanya dari release resmi Intercom.</p>
        {downloadError && <p className="error-message" role="alert">{downloadError}</p>}
        <div className="update-actions">
          <button ref={downloadRef} className="compact-primary" type="button" disabled={downloading} onClick={() => void downloadUpdate()}>
            <Icon name="external" size={18} />
            {downloading ? "Membuka download..." : "Download update"}
          </button>
          <button className="text-button" type="button" onClick={() => setLatest(null)}>Nanti</button>
        </div>
      </section>
    </div>
  );
}
