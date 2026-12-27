import type { Page } from "@playwright/test";

const transparentPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg==", "base64");

export function weatherFixture(temperature = 29) {
  return {
    current: {
      time: new Date().toISOString(),
      interval: 900,
      temperature_2m: temperature,
      apparent_temperature: temperature + 2,
      precipitation: 0.4,
      weather_code: 61,
      wind_speed_10m: 12,
    },
    hourly: {
      time: [new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()],
      precipitation_probability: [75],
    },
    timezone: "Asia/Jakarta",
  };
}

export async function mockRideConditions(page: Page) {
  await page.route("**/v1/forecast?*", (route) => route.fulfill({ json: weatherFixture() }));
  await page.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({
    status: 200,
    contentType: "image/png",
    body: transparentPng,
  }));
  await page.route("https://www.google.com/maps?*output=embed*", (route) => route.fulfill({
    status: 200,
    contentType: "text/html",
    body: "<!doctype html><html><body>Traffic layer test</body></html>",
  }));
}
