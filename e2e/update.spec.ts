import { expect, test, type Page } from "@playwright/test";

const latest = {
  version: "0.1.3",
  versionCode: 4,
  url: "https://github.com/bopung/Intercom/releases/download/v0.1.3/intercom-v0.1.3-debug.apk",
};

async function mockAndroid(page: Page, build = "3") {
  await page.addInitScript(({ currentBuild }) => {
    const target = window as unknown as {
      CapacitorCustomPlatform: { name: string };
      Capacitor: {
        PluginHeaders: unknown[];
        nativePromise: (plugin: string, method: string, options?: { url?: string }) => Promise<unknown>;
      };
      __openedUrl?: string;
    };
    target.CapacitorCustomPlatform = { name: "android" };
    target.Capacitor = {
      PluginHeaders: [
        { name: "App", methods: [{ name: "getInfo", rtype: "promise" }] },
        { name: "Browser", methods: [{ name: "open", rtype: "promise" }] },
      ],
      nativePromise: (plugin, method, options) => {
        if (plugin === "App" && method === "getInfo") {
          return Promise.resolve({
            id: "art.gravbox.intercom",
            name: "Intercom",
            build: currentBuild,
            version: "0.1.2",
          });
        }
        if (plugin === "Browser" && method === "open") {
          target.__openedUrl = options?.url;
          return Promise.resolve();
        }
        return Promise.reject(new Error(`Unexpected native call: ${plugin}.${method}`));
      },
    };
  }, { currentBuild: build });
}

test("native update popup traps focus, closes with Escape, and opens the release download", async ({ page }) => {
  await mockAndroid(page);
  await page.route("**/app-update.json", (route) => route.fulfill({ json: latest }));
  await page.goto("/");

  const dialog = page.getByRole("dialog", { name: "Update APK tersedia" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Versi 0.1.3");
  const download = page.getByRole("button", { name: "Download update" });
  await expect(download).toBeFocused();

  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Tutup pemberitahuan update" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Nanti" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Tutup pemberitahuan update" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "Download update" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __openedUrl?: string }).__openedUrl)).toBe(latest.url);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("native update popup stays hidden when the installed version is current", async ({ page }) => {
  await mockAndroid(page, "4");
  await page.route("**/app-update.json", (route) => route.fulfill({ json: latest }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Voice, musik, dan lokasi." })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
