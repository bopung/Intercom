import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { AppLauncher } from "@capacitor/app-launcher";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { apiRequest, type RoomState } from "../lib/api";
import { rainNotificationBody, scheduleRainNotification } from "../lib/rainNotifications";
import {
  coordinatesFromMapsUrl,
  fetchWeather,
  mapsUrlForCoordinates,
  nextRainAlert,
  rainAlertTime,
  weatherCodeLabel,
  type Coordinates,
  type WeatherData,
} from "../lib/weather";
import { Icon } from "./Icon";
import { MapView } from "./MapView";

type Props = {
  mapsUrl: string | null;
  token: string;
  onState: (state: RoomState) => void;
};

export function RideConditionsPanel({ mapsUrl, token, onState }: Props) {
  const coordinates = useMemo(() => coordinatesFromMapsUrl(mapsUrl), [mapsUrl]);
  const [locating, setLocating] = useState(false);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [mapMode, setMapMode] = useState<"map" | "traffic">("map");
  const [notificationBusy, setNotificationBusy] = useState(false);
  const notificationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!coordinates) {
      setWeather(null);
      return;
    }
    let cancelled = false;
    setWeatherLoading(true);
    setError("");
    fetchWeather(coordinates)
      .then((next) => {
        if (!cancelled) setWeather(next);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setWeather(null);
          setError(reason instanceof Error ? reason.message : "Cuaca belum dapat dimuat.");
        }
      })
      .finally(() => {
        if (!cancelled) setWeatherLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [coordinates, refreshIndex]);

  useEffect(() => () => {
    if (notificationTimer.current) clearTimeout(notificationTimer.current);
  }, []);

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

  async function enableRainNotification() {
    if (!weather) return;
    setNotificationBusy(true);
    setError("");
    setNotice("");
    const alert = nextRainAlert(weather);
    try {
      const result = await scheduleRainNotification(alert);
      if (result === "empty") {
        setNotice("Tidak ada peluang hujan ≥50% dalam 12 jam. Tidak ada alert baru.");
        return;
      }
      if (!alert) return;
      if (result === "scheduled") {
        setNotice(`Rain alert terjadwal untuk ${rainAlertTime(alert.time)}.`);
      } else {
        if (notificationTimer.current) clearTimeout(notificationTimer.current);
        notificationTimer.current = setTimeout(() => {
          new Notification("Potensi hujan dalam perjalanan", { body: rainNotificationBody(alert) });
        }, Math.max(0, Date.parse(alert.time) - Date.now()));
        setNotice("Notif hujan aktif selama aplikasi ini terbuka.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Notifikasi hujan tidak dapat diaktifkan.");
    } finally {
      setNotificationBusy(false);
    }
  }

  async function openTraffic(event: MouseEvent<HTMLAnchorElement>) {
    if (!Capacitor.isNativePlatform() || !coordinates) return;
    event.preventDefault();
    const url = `https://www.google.com/maps?q=${coordinates.latitude},${coordinates.longitude}&layer=traffic`;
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

  const rainAlert = weather ? nextRainAlert(weather) : null;
  const trafficUrl = coordinates
    ? `https://www.google.com/maps?q=${coordinates.latitude},${coordinates.longitude}&z=14&output=embed&layer=traffic`
    : "";

  return (
    <section className="ride-conditions" aria-labelledby="ride-conditions-title">
      <div className="ride-conditions-heading">
        <div>
          <p className="section-label">Sebelum berangkat</p>
          <h2 id="ride-conditions-title">Kondisi perjalanan</h2>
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
        <div className="conditions-layout">
          <div className="conditions-map">
            <div className="conditions-map-tools">
              <div className="map-mode" role="group" aria-label="Mode peta">
                <button type="button" aria-pressed={mapMode === "map"} className={mapMode === "map" ? "active" : ""} onClick={() => setMapMode("map")}>Peta</button>
                <button type="button" aria-pressed={mapMode === "traffic"} className={mapMode === "traffic" ? "active" : ""} onClick={() => setMapMode("traffic")}>Traffic</button>
              </div>
              <a className="icon-button" href={`https://www.google.com/maps?q=${coordinates.latitude},${coordinates.longitude}&layer=traffic`} target="_blank" rel="noopener noreferrer" aria-label="Buka traffic di Google Maps" onClick={openTraffic}>
                <Icon name="external" size={18} />
              </a>
            </div>
            {mapMode === "map" ? (
              <MapView coordinates={coordinates} />
            ) : (
              <iframe
                className="traffic-map"
                src={trafficUrl}
                width="600"
                height="320"
                loading="lazy"
                title="Google Maps traffic di lokasi bersama"
                referrerPolicy="no-referrer"
              />
            )}
            <p className="map-attribution">Traffic visual dari Google Maps, bukan alert macet otomatis.</p>
          </div>

          <article className="weather-widget" aria-labelledby="weather-title">
            <div className="weather-heading">
              <Icon name="cloud-rain" size={21} />
              <h3 id="weather-title">Cuaca</h3>
              <button className="icon-button" type="button" aria-label="Perbarui cuaca" title="Perbarui cuaca" disabled={weatherLoading} onClick={() => setRefreshIndex((value) => value + 1)}>
                <Icon name="refresh" size={17} />
              </button>
            </div>
            {weatherLoading && <p className="muted-copy" role="status">Memuat cuaca dari Open-Meteo.</p>}
            {!weatherLoading && weather && (
              <>
                <div className="weather-current">
                  <strong>{Math.round(weather.current.temperature)}°</strong>
                  <div>
                    <h4>{weatherCodeLabel(weather.current.weatherCode)}</h4>
                    <p>Terasa {Math.round(weather.current.apparentTemperature)}°C</p>
                  </div>
                </div>
                <div className="weather-details">
                  <span><Icon name="wind" size={17} /> {Math.round(weather.current.windSpeed)} km/jam</span>
                  <span><Icon name="cloud-rain" size={17} /> {weather.current.precipitation} mm</span>
                </div>
                <p className={rainAlert ? "rain-forecast active" : "rain-forecast"}>
                  {rainAlert ? `${rainAlert.probability}% peluang hujan sekitar ${rainAlertTime(rainAlert.time)}.` : "Tidak ada peluang hujan ≥50% dalam 12 jam."}
                </p>
                <button className="secondary-control weather-notification-button" type="button" disabled={notificationBusy} onClick={() => void enableRainNotification()}>
                  <Icon name="bell" size={18} />
                  {notificationBusy ? "Mengaktifkan..." : "Aktifkan notif hujan"}
                </button>
                <p className="weather-note">APK menjadwalkan alert di perangkat. Browser hanya saat aplikasi terbuka.</p>
                <a className="weather-source" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Data: Open-Meteo</a>
              </>
            )}
          </article>
        </div>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="link-notice" role="status">{notice}</p>}
    </section>
  );
}
