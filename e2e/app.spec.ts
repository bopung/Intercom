import { expect, test, type Page } from "@playwright/test";
import { mockRideConditions } from "./conditionsMock";

function wavFile(seconds = 3): Buffer {
  const sampleRate = 8_000;
  const samples = sampleRate * seconds;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index += 1) {
    buffer.writeInt16LE(Math.round(Math.sin(index / 20) * 2_000), 44 + index * 2);
  }
  return buffer;
}

async function join(page: Page, name: string, code: string) {
  await mockRideConditions(page);
  await page.goto("/");
  await page.getByLabel("Nama panggilan").fill(name);
  await page.getByLabel("Kode room bersama").fill(code);
  await page.getByRole("button", { name: "Masuk room", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Room aktif." })).toBeVisible();
  await expect(page.getByText("Room online", { exact: true })).toBeVisible();
}

async function setRange(page: Page, label: string, value: number) {
  await page.getByLabel(label, { exact: true }).evaluate((input, nextValue) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, String(nextValue));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("three riders share presence, upload, playback, seek, and removal", async ({ browser, request }) => {
  const invalid = await request.post("/api/join", { data: { name: "Rider", roomCode: "bad" } });
  expect(invalid.status()).toBe(400);

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const contextC = await browser.newContext();
  const riderA = await contextA.newPage();
  const riderB = await contextB.newPage();
  const riderC = await contextC.newPage();
  const browserErrors: string[] = [];
  for (const page of [riderA, riderB, riderC]) {
    page.on("console", (message) => {
      if (message.type() === "error") browserErrors.push(message.text());
    });
  }
  const code = `TEST-${Date.now()}`;

  await join(riderA, "Rider A", code);
  await expect(riderA.getByRole("button", { name: "Voice belum dikonfigurasi" })).toBeDisabled();
  await expect(riderA.getByText("Kamu", { exact: true })).toBeVisible();

  await join(riderB, "Rider B", code);
  await expect(riderA.getByText("Rider B", { exact: true })).toBeVisible();
  await expect(riderB.getByText("Rider A", { exact: true })).toBeVisible();
  await join(riderC, "Rider C", code);
  await expect(riderA.getByText("Rider C", { exact: true })).toBeVisible();
  await expect(riderB.getByText("Rider C", { exact: true })).toBeVisible();
  await expect(riderC.getByText("Rider A", { exact: true })).toBeVisible();
  await expect(riderC.getByText("Rider B", { exact: true })).toBeVisible();

  await riderA.getByRole("button", { name: /Bitchord.*Tempel party link/ }).click();
  await riderA.getByLabel("Link party Bitchord").fill("https://party.intercom.gravbox.art/invite/ABC123");
  await riderA.getByRole("button", { name: "Simpan", exact: true }).click();
  for (const page of [riderA, riderB, riderC]) {
    const link = page.getByRole("link", { name: /Bitchord.*Buka party musik/ });
    await expect(link).toHaveAttribute("href", "https://party.intercom.gravbox.art/invite/ABC123");
  }
  const bitchordPopupPromise = contextA.waitForEvent("page");
  await riderA.getByRole("link", { name: /Bitchord.*Buka party musik/ }).click();
  const bitchordPopup = await bitchordPopupPromise;
  await expect.poll(() => bitchordPopup.url()).toContain("party.intercom.gravbox.art/invite/ABC123");
  await bitchordPopup.close();

  await riderA.getByRole("button", { name: "Tempel link Google Maps" }).click();
  await riderA.getByRole("textbox", { name: "Link Google Maps" }).fill("https://www.google.com/maps?q=-6.2,106.8");
  await riderA.getByRole("button", { name: "Simpan", exact: true }).click();
  for (const page of [riderA, riderB, riderC]) {
    await expect(page.getByRole("link", { name: /Google Maps.*Buka lokasi di aplikasi Maps/ })).toHaveAttribute("href", "https://www.google.com/maps?q=-6.2,106.8");
  }
  await contextB.setGeolocation({ latitude: -6.200001, longitude: 106.800002 });
  await contextB.grantPermissions(["geolocation"]);
  await riderB.getByRole("button", { name: "Perbarui lokasi bersama" }).click();
  await expect(riderA.getByRole("link", { name: /Google Maps.*Buka lokasi di aplikasi Maps/ })).toHaveAttribute("href", "https://www.google.com/maps?q=-6.200001,106.800002");
  await expect(riderC.getByRole("link", { name: /Google Maps.*Buka lokasi di aplikasi Maps/ })).toHaveAttribute("href", "https://www.google.com/maps?q=-6.200001,106.800002");

  await riderA.getByRole("button", { name: "Ganti link Bitchord" }).click();
  await expect(riderA.getByLabel("Link party Bitchord")).toBeVisible();
  await riderA.keyboard.press("Escape");
  await expect(riderA.getByLabel("Link party Bitchord")).toHaveCount(0);

  for (const page of [riderA, riderB, riderC]) {
    await page.getByText("Audio file", { exact: true }).click();
  }
  await riderA.getByLabel("Pilih lagu", { exact: true }).setInputFiles({
    name: "ride.wav",
    mimeType: "audio/wav",
    buffer: wavFile(),
  });
  await expect(riderA.getByRole("heading", { name: "ride.wav" })).toBeVisible();
  await expect(riderB.getByRole("heading", { name: "ride.wav" })).toBeVisible();
  await expect(riderC.getByRole("heading", { name: "ride.wav" })).toBeVisible();

  await riderA.getByRole("button", { name: "Putar untuk semua" }).click();
  const playOnB = riderB.getByRole("button", { name: "Putar di HP ini" });
  if (await playOnB.isVisible()) await playOnB.click();
  const playOnC = riderC.getByRole("button", { name: "Putar di HP ini" });
  if (await playOnC.isVisible()) await playOnC.click();
  await expect.poll(() => riderA.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
  await expect.poll(() => riderB.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
  await expect.poll(() => riderC.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).currentTime)).toBeGreaterThan(0);

  await riderA.getByRole("button", { name: "Jeda untuk semua" }).click();
  await expect.poll(() => riderA.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).paused)).toBe(true);
  await expect.poll(() => riderB.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).paused)).toBe(true);
  await expect.poll(() => riderC.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).paused)).toBe(true);

  await setRange(riderA, "Posisi lagu", 1.5);
  await expect.poll(() => riderB.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).currentTime)).toBeGreaterThan(1.3);
  await expect.poll(() => riderC.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).currentTime)).toBeGreaterThan(1.3);
  await setRange(riderA, "Volume di HP ini", 0.35);
  await expect.poll(() => riderA.locator("audio").evaluate((audio) => (audio as HTMLAudioElement).volume)).toBe(0.35);

  riderA.once("dialog", (dialog) => dialog.accept());
  await riderA.getByRole("button", { name: "Hapus lagu" }).click();
  await expect(riderA.getByRole("heading", { name: "Belum ada lagu." })).toBeVisible();
  await expect(riderB.getByRole("heading", { name: "Belum ada lagu." })).toBeVisible();
  await expect(riderC.getByRole("heading", { name: "Belum ada lagu." })).toBeVisible();

  await riderB.getByRole("button", { name: "Keluar room" }).click();
  await expect(riderB.getByRole("button", { name: "Masuk room", exact: true })).toBeVisible();
  await expect.poll(() => riderA.locator(".participant-list li").count()).toBe(2);
  await riderC.getByRole("button", { name: "Keluar room" }).click();
  await expect(riderC.getByRole("button", { name: "Masuk room", exact: true })).toBeVisible();
  await expect.poll(() => riderA.locator(".participant-list li").count()).toBe(1);
  expect(browserErrors).toEqual([]);

  await contextA.close();
  await contextB.close();
  await contextC.close();
});

test("join form and room remain usable on a narrow touch layout", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Voice, musik, dan lokasi." })).toBeVisible();
  for (const width of [320, 640, 900, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }

  await page.getByRole("button", { name: "Masuk room", exact: true }).click();
  expect(await page.getByLabel("Nama panggilan").evaluate((input) => (input as HTMLInputElement).validationMessage.length)).toBeGreaterThan(0);
  await join(page, "Mobile", `MOBILE-${Date.now()}`);
  await expect(page.getByRole("button", { name: "Voice belum dikonfigurasi" })).toBeDisabled();
  for (const width of [320, 640, 900, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 320, height: 740 });

  for (const selector of ["button", "input"]) {
    for (const element of await page.locator(selector).all()) {
      if (await element.isVisible()) {
        const box = await element.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
    }
  }
});
