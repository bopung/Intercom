import { useMemo, useState, type MouseEvent } from "react";
import { AppLauncher } from "@capacitor/app-launcher";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { apiRequest, type RoomState } from "../lib/api";
import { coordinatesFromMapsUrl, mapsUrlForCoordinates, type Coordinates } from "../lib/weather";
import { Icon } from "./Icon";
import { MapView } from "./MapView";

type Props = {
  mapsUrl: string | null;
  token: string;
  onState: (state: RoomState) => void;
};

export function LocationMapPanel({ mapsUrl, token, onState }: Props) {
  const coordinates = useMemo(() => coordinatesFromMapsUrl(mapsUrl), [mapsUrl]);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function usePhoneLocation() {
    setError("");
    setNotice("");
    if (!navigator.geolocation) {
      setError("Perangkat ini tidak mendukung geolocation.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next: Coordinates = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        apiRequest<{ state: RoomState }>("/api/links", {
          method: "PUT",
          body: JSON.stringify({ kind: "maps", url: mapsUrlForCoordinates(next) }),
        }, token)
          .then((result) => {
            onState(result.state);
            setNotice("Lokasi HP dibagikan ke room.");
          })
          .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Lokasi gagal dibagikan."))
          .finally(() => setLocating(false));
      },
      () => {
        setLocating(false);
        setError("Izin lokasi belum diberikan. Aktifkan izin lokasi untuk peta dan cuaca.");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  }

  async function openExternal(event: MouseEvent<HTMLAnchorElement>, url: string) {
    if (!Capacitor.isNativePlatform() || !coordinates) return;
    event.preventDefault();
    try {
      try {
        await AppLauncher.openUrl({ url });
      } catch {
        await Browser.open({ url });
      }
    } catch {
      setError("Google Maps tidak dapat dibuka pada perangkat ini.");
    }
  }

  const trafficUrl = coordinates
    ? `https://www.google.com/maps/@${coordinates.latitude},${coordinates.longitude},14z/data=!5m1!1e1`
    : "";

  return (
    <section id="maps-panel" className="ride-conditions ride-map-panel" aria-labelledby="maps-panel-title">
      <div className="ride-conditions-heading">
        <div>
          <p className="section-label">Lokasi bersama</p>
          <h2 id="maps-panel-title">Peta & Google Maps</h2>
        </div>
        <button className="icon-button" type="button" aria-label="Gunakan lokasi HP saat ini" title="Gunakan lokasi HP saat ini" disabled={locating} onClick={usePhoneLocation}>
          <Icon name="locate" size={19} />
        </button>
      </div>

      {!coordinates ? (
        <div className="conditions-empty">
          <Icon name="map" size={24} />
          <div>
            <h3>Peta dan cuaca butuh lokasi.</h3>
            <p>{mapsUrl ? "Link Maps ini belum memiliki koordinat. Gunakan lokasi HP untuk mengaktifkan tampilan." : "Gunakan lokasi HP saat berhenti, lalu bagikan ke room."}</p>
          </div>
          <button className="compact-primary" type="button" disabled={locating} onClick={usePhoneLocation}>
            <Icon name="locate" size={18} />
            {locating ? "Mengambil lokasi..." : "Gunakan lokasi HP"}
          </button>
        </div>
      ) : (
        <div className="conditions-map">
          <div className="conditions-map-tools">
            <span className="map-view-label"><Icon name="map" size={18} /> Peta</span>
            <div className="conditions-map-actions">
              <a className="traffic-link" href={trafficUrl} target="_blank" rel="noopener noreferrer" onClick={(event) => openExternal(event, trafficUrl)}>
                Traffic <Icon name="external" size={16} />
              </a>
              <a className="icon-button" href={trafficUrl} target="_blank" rel="noopener noreferrer" aria-label="Buka traffic di Google Maps" onClick={(event) => openExternal(event, trafficUrl)}>
                <Icon name="external" size={18} />
              </a>
            </div>
          </div>
          <MapView coordinates={coordinates} />
          <a className="map-google-link" href={mapsUrl!} target="_blank" rel="noopener noreferrer" onClick={(event) => openExternal(event, mapsUrl!)}>
            <strong>Google Maps</strong>
            <span>Buka lokasi di aplikasi Maps</span>
            <Icon name="external" size={18} />
          </a>
          <p className="map-attribution">Traffic dibuka di Google Maps, bukan alert macet otomatis.</p>
        </div>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="link-notice" role="status">{notice}</p>}
    </section>
  );
}
