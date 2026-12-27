export type Coordinates = {
  latitude: number;
  longitude: number;
};

export type WeatherData = {
  current: {
    temperature: number;
    apparentTemperature: number;
    precipitation: number;
    weatherCode: number;
    windSpeed: number;
  };
  hourly: Array<{
    time: string;
    precipitationProbability: number;
  }>;
  timezone: string;
};

export type RainAlert = {
  time: string;
  probability: number;
};

export function coordinatesFromMapsUrl(value: string | null): Coordinates | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const query = url.searchParams.get("q") ?? url.searchParams.get("query");
    const match = query?.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (!match) return null;
    const latitude = Number(match[1]);
    const longitude = Number(match[2]);
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
    return { latitude, longitude };
  } catch {
    return null;
  }
}

export function mapsUrlForCoordinates({ latitude, longitude }: Coordinates): string {
  return `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

export function weatherCodeLabel(code: number): string {
  if (code === 0) return "Cerah";
  if (code === 1) return "Sebagian besar cerah";
  if (code === 2) return "Berawan sebagian";
  if (code === 3) return "Berawan";
  if (code === 45 || code === 48) return "Berkabut";
  if (code >= 51 && code <= 57) return "Gerimis";
  if (code >= 61 && code <= 67) return "Hujan";
  if (code >= 71 && code <= 77) return "Salju";
  if (code >= 80 && code <= 82) return "Hujan lokal";
  if (code === 85 || code === 86) return "Salju lokal";
  if (code >= 95) return "Badai petir";
  return "Kondisi tidak diketahui";
}

export async function fetchWeather({ latitude, longitude }: Coordinates): Promise<WeatherData> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: "temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m",
    hourly: "time,precipitation_probability",
    forecast_days: "2",
    timezone: "auto",
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  const body = await response.json().catch(() => null) as {
    current?: {
      temperature_2m?: number;
      apparent_temperature?: number;
      precipitation?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
    hourly?: {
      time?: string[];
      precipitation_probability?: Array<number | null>;
    };
    timezone?: string;
    reason?: string;
  } | null;
  if (!response.ok || !body?.current || !body.hourly) {
    throw new Error(body?.reason ?? "Cuaca belum dapat dimuat. Coba lagi.");
  }
  const times = body.hourly.time ?? [];
  const probabilities = body.hourly.precipitation_probability ?? [];
  return {
    current: {
      temperature: body.current.temperature_2m ?? 0,
      apparentTemperature: body.current.apparent_temperature ?? body.current.temperature_2m ?? 0,
      precipitation: body.current.precipitation ?? 0,
      weatherCode: body.current.weather_code ?? 0,
      windSpeed: body.current.wind_speed_10m ?? 0,
    },
    hourly: times.flatMap((time, index) => {
      const probability = probabilities[index];
      return typeof probability === "number" ? [{ time, precipitationProbability: probability }] : [];
    }),
    timezone: body.timezone ?? "auto",
  };
}

export function nextRainAlert(weather: WeatherData, now = Date.now()): RainAlert | null {
  const cutoff = now + 12 * 60 * 60 * 1000;
  const next = weather.hourly.find((hour) => {
    const timestamp = Date.parse(hour.time);
    return timestamp > now && timestamp <= cutoff && hour.precipitationProbability >= 50;
  });
  return next ? { time: next.time, probability: next.precipitationProbability } : null;
}

export function rainAlertTime(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
