import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  coordinatesFromMapsUrl,
  mapsUrlForCoordinates,
  nextRainAlert,
  weatherCodeLabel,
  fetchWeather,
  type WeatherData,
} from "../src/lib/weather";

describe("ride weather and location", () => {
  it("extracts only valid coordinates from shared Maps links", () => {
    assert.deepEqual(coordinatesFromMapsUrl("https://www.google.com/maps?q=-6.2,106.8"), { latitude: -6.2, longitude: 106.8 });
    assert.deepEqual(coordinatesFromMapsUrl("https://www.google.com/maps?query=1.25,103.75"), { latitude: 1.25, longitude: 103.75 });
    assert.equal(coordinatesFromMapsUrl("https://www.google.com/maps?q=91,106.8"), null);
    assert.equal(coordinatesFromMapsUrl("https://www.google.com/maps?q=Jakarta"), null);
    assert.equal(coordinatesFromMapsUrl(null), null);
    assert.equal(mapsUrlForCoordinates({ latitude: -6.2, longitude: 106.8 }), "https://www.google.com/maps?q=-6.200000,106.800000");
  });

  it("finds the first rain probability at least 50 percent within twelve hours", () => {
    const now = Date.parse("2026-12-28T00:00:00.000Z");
    const weather = {
      current: { temperature: 28, apparentTemperature: 30, precipitation: 0, weatherCode: 3, windSpeed: 10 },
      timezone: "Asia/Jakarta",
      hourly: [
        { time: "2026-12-28T01:00:00.000Z", precipitationProbability: 20 },
        { time: "2026-12-28T02:00:00.000Z", precipitationProbability: 50 },
        { time: "2026-12-28T13:00:00.000Z", precipitationProbability: 90 },
      ],
    } satisfies WeatherData;
    assert.deepEqual(nextRainAlert(weather, now), { time: "2026-12-28T02:00:00.000Z", probability: 50 });
    assert.equal(nextRainAlert({ ...weather, hourly: weather.hourly.slice(0, 1) }, now), null);
  });

  it("requests only valid Open-Meteo hourly variables", async () => {
    const originalFetch = globalThis.fetch;
    let requestedUrl = "";
    try {
      globalThis.fetch = async (input) => {
        requestedUrl = String(input);
        return new Response(JSON.stringify({
          current: { temperature_2m: 28, apparent_temperature: 30, precipitation: 0, weather_code: 3, wind_speed_10m: 10 },
          hourly: { time: ["2026-12-28T01:00"], precipitation_probability: [50] },
          timezone: "Asia/Jakarta",
        }), { status: 200 });
      };
      const weather = await fetchWeather({ latitude: -6.2, longitude: 106.8 });
      const url = new URL(requestedUrl);
      assert.equal(url.searchParams.get("hourly"), "precipitation_probability");
      assert.equal(weather.hourly[0]?.precipitationProbability, 50);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("maps WMO weather codes to useful rider conditions", () => {
    assert.equal(weatherCodeLabel(0), "Cerah");
    assert.equal(weatherCodeLabel(61), "Hujan");
    assert.equal(weatherCodeLabel(95), "Badai petir");
    assert.equal(weatherCodeLabel(-1), "Kondisi tidak diketahui");
  });
});
