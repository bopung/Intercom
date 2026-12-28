import { useEffect, useMemo, useRef, useState } from "react";
import { rainNotificationBody, scheduleRainNotification } from "../lib/rainNotifications";
import {
  coordinatesFromMapsUrl,
  fetchWeather,
  nextRainAlert,
  rainAlertTime,
  weatherCodeLabel,
  type WeatherData,
} from "../lib/weather";
import { Icon } from "./Icon";

export function WeatherPanel({ mapsUrl }: { mapsUrl: string | null }) {
  const coordinates = useMemo(() => coordinatesFromMapsUrl(mapsUrl), [mapsUrl]);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshIndex, setRefreshIndex] = useState(0);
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

  const rainAlert = weather ? nextRainAlert(weather) : null;

  return (
    <section className="ride-conditions ride-weather-panel" aria-labelledby="weather-title">
      <div className="weather-heading">
        <Icon name="cloud-rain" size={21} />
        <div className="weather-title-block">
          <p className="section-label">Open-Meteo</p>
          <h2 id="weather-title">Cuaca</h2>
        </div>
        <button className="icon-button" type="button" aria-label="Perbarui cuaca" title="Perbarui cuaca" disabled={!coordinates || weatherLoading} onClick={() => setRefreshIndex((value) => value + 1)}>
          <Icon name="refresh" size={17} />
        </button>
      </div>

      {!coordinates ? (
        <div className="conditions-empty weather-empty">
          <Icon name="cloud-rain" size={24} />
          <div>
            <h3>Cuaca menunggu lokasi.</h3>
            <p>Bagikan lokasi dari card Maps di atas untuk melihat kondisi perjalanan.</p>
          </div>
        </div>
      ) : (
        <div className="weather-widget weather-widget-standalone">
          {weatherLoading && <p className="muted-copy" role="status">Memuat cuaca dari Open-Meteo.</p>}
          {!weatherLoading && weather && (
            <>
              <div className="weather-current">
                <strong>{Math.round(weather.current.temperature)}°</strong>
                <div>
                  <h3>{weatherCodeLabel(weather.current.weatherCode)}</h3>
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
        </div>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="link-notice" role="status">{notice}</p>}
    </section>
  );
}
