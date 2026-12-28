import { expect, test } from "@playwright/test";
import { mockRideConditions } from "./conditionsMock";

test("location, map, traffic, weather, and rain notifications work on mobile and desktop", async ({ page }) => {
  await mockRideConditions(page);
  await page.addInitScript(() => {
    const target = window as unknown as { __notifications?: string[] };
    class MockNotification {
      static permission = "granted";
      static async requestPermission() { return "granted"; }
      constructor(title: string) {
        target.__notifications = [...(target.__notifications ?? []), title];
      }
    }
    (window as unknown as { Notification: typeof MockNotification }).Notification = MockNotification;
  });
  await page.context().setGeolocation({ latitude: -6.2, longitude: 106.8 });
  await page.context().grantPermissions(["geolocation"]);
  await page.goto("/");
  await page.getByLabel("Nama panggilan").fill("Weather Rider");
  await page.getByLabel("Kode room bersama").fill(`WEATHER-${Date.now()}`);
  await page.getByRole("button", { name: "Masuk room", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Room aktif." })).toBeVisible();
  await expect(page.getByText("Peta dan cuaca butuh lokasi.")).toBeVisible();

  await page.getByRole("button", { name: "Gunakan lokasi HP", exact: true }).click();
  await expect(page.getByRole("region", { name: "Peta lokasi bersama" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hujan", exact: true })).toBeVisible();
  await expect(page.getByText("29°", { exact: true })).toBeVisible();
  await expect(page.getByText(/75% peluang hujan/)).toBeVisible();
  const cardOrder = await page.evaluate(() =>
    ["voice-title", "music-title", "maps-panel-title", "manual-links-title", "weather-title"].map((id) => {
      const section = document.getElementById(id)?.closest("section");
      if (!section) throw new Error(`Missing section for ${id}`);
      return section.getBoundingClientRect().top + window.scrollY;
    }),
  );
  expect(cardOrder).toEqual([...cardOrder].sort((a, b) => a - b));
  await expect(page.getByRole("link", { name: /Google Maps.*Buka lokasi di aplikasi Maps/ })).toHaveAttribute("href", "https://www.google.com/maps?q=-6.200000,106.800000");

  const trafficPopupPromise = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Traffic", exact: true }).click();
  const trafficPopup = await trafficPopupPromise;
  await expect.poll(() => trafficPopup.url()).toContain("data=!5m1!1e1");
  await trafficPopup.close();
  await expect(page.getByRole("region", { name: "Peta lokasi bersama" })).toBeVisible();

  await page.getByRole("button", { name: "Aktifkan notif hujan" }).click();
  await expect(page.getByText("Notif hujan aktif selama aplikasi ini terbuka.")).toBeVisible();
  const refreshRequest = page.waitForRequest("**/v1/forecast?*");
  await page.getByRole("button", { name: "Perbarui cuaca" }).click();
  await refreshRequest;
  await expect(page.getByText("29°", { exact: true })).toBeVisible();

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath("ride-conditions-mobile.png"), fullPage: true });
});
