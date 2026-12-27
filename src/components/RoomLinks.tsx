import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { AppLauncher } from "@capacitor/app-launcher";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { apiRequest, type RoomState } from "../lib/api";
import { Icon } from "./Icon";

type LinkKind = "bitchord" | "maps";

type RoomLinksProps = {
  links: RoomState["links"];
  token: string;
  onState: (state: RoomState) => void;
};

export function RoomLinks({ links, token, onState }: RoomLinksProps) {
  const [editing, setEditing] = useState<LinkKind | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!editing) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setEditing(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [editing, busy]);

  function edit(kind: LinkKind) {
    setEditing(kind);
    setDraft(links[kind] ?? "");
    setError("");
    setNotice("");
  }

  async function saveLink(kind: LinkKind, value: string) {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ state: RoomState }>("/api/links", {
        method: "PUT",
        body: JSON.stringify({ kind, url: value }),
      }, token);
      onState(result.state);
      setEditing(null);
      setNotice(kind === "bitchord" ? "Party link tersimpan." : "Lokasi dibagikan ke room.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    try {
      await saveLink(editing, draft);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Link gagal disimpan.");
    }
  }

  function shareLocation() {
    setError("");
    setNotice("");
    if (!navigator.geolocation) {
      setError("Perangkat ini tidak mendukung geolocation. Tempel link Maps sebagai gantinya.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude.toFixed(6);
        const longitude = position.coords.longitude.toFixed(6);
        saveLink("maps", `https://www.google.com/maps?q=${latitude},${longitude}`)
          .catch((reason) => setError(reason instanceof Error ? reason.message : "Lokasi gagal dibagikan."))
          .finally(() => setLocating(false));
      },
      () => {
        setLocating(false);
        setError("Izin lokasi gagal diberikan. Aktifkan izin lokasi atau tempel link Maps.");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  }

  async function openExternal(event: MouseEvent<HTMLAnchorElement>, kind: LinkKind, url: string) {
    if (!Capacitor.isNativePlatform()) return;
    event.preventDefault();
    try {
      if (kind === "maps") {
        try {
          await AppLauncher.openUrl({ url });
          return;
        } catch {
          await Browser.open({ url });
          return;
        }
      }
      await Browser.open({ url });
    } catch {
      setError(kind === "maps" ? "Google Maps tidak dapat dibuka di perangkat ini." : "Bitchord tidak dapat dibuka di perangkat ini.");
    }
  }

  return (
    <section className="room-links" aria-labelledby="shared-links-title">
      <div className="room-links-heading">
        <Icon name="link" size={18} />
        <h2 id="shared-links-title">Link bersama</h2>
      </div>
      <div className="room-links-grid">
        <div className="room-link-row">
          <span className="room-link-icon"><Icon name="music" /></span>
          {links.bitchord ? (
            <a className="room-link-main" href={links.bitchord} target="_blank" rel="noopener noreferrer" onClick={(event) => openExternal(event, "bitchord", links.bitchord!)}>
              <span><strong>Bitchord</strong><small>Buka party musik</small></span>
              <Icon name="external" size={18} />
            </a>
          ) : (
            <button className="room-link-main" type="button" onClick={() => edit("bitchord")}>
              <span><strong>Bitchord</strong><small>Tempel party link</small></span>
              <Icon name="link" size={18} />
            </button>
          )}
          <button className="icon-button" type="button" aria-label={links.bitchord ? "Ganti link Bitchord" : "Tempel link Bitchord"} onClick={() => edit("bitchord")}>
            <Icon name={links.bitchord ? "edit" : "link"} size={18} />
          </button>
        </div>

        <div className="room-link-row">
          <span className="room-link-icon"><Icon name="map" /></span>
          {links.maps ? (
            <a className="room-link-main" href={links.maps} target="_blank" rel="noopener noreferrer" onClick={(event) => openExternal(event, "maps", links.maps!)}>
              <span><strong>Google Maps</strong><small>Buka lokasi di aplikasi Maps</small></span>
              <Icon name="external" size={18} />
            </a>
          ) : (
            <button className="room-link-main" type="button" disabled={locating} onClick={shareLocation}>
              <span><strong>Google Maps</strong><small>{locating ? "Mengambil lokasi..." : "Bagikan lokasi saat ini"}</small></span>
              <Icon name="locate" size={18} />
            </button>
          )}
          <button className="icon-button" type="button" aria-label="Tempel link Google Maps" onClick={() => edit("maps")}>
            <Icon name="edit" size={18} />
          </button>
          {links.maps && (
            <button className="icon-button" type="button" aria-label="Perbarui lokasi bersama" disabled={locating} onClick={shareLocation}>
              <Icon name="locate" size={18} />
            </button>
          )}
        </div>
      </div>

      {editing && (
        <form className="shared-link-form" onSubmit={submit}>
          <label htmlFor="shared-link-input">{editing === "bitchord" ? "Link party Bitchord" : "Link Google Maps"}</label>
          <div className="shared-link-input-row">
            <input
              id="shared-link-input"
              type="url"
              inputMode="url"
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={editing === "bitchord" ? "https://party.intercom.gravbox.art/invite/ABC123" : "https://www.google.com/maps?q=..."}
              required
            />
            <button className="compact-primary" type="submit" disabled={busy}>
              <Icon name="check" size={18} />
              {busy ? "Menyimpan..." : "Simpan"}
            </button>
            <button className="icon-button" type="button" aria-label="Batal mengedit link" disabled={busy} onClick={() => setEditing(null)}>
              <Icon name="close" size={18} />
            </button>
          </div>
        </form>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="link-notice" role="status">{notice}</p>}
    </section>
  );
}
