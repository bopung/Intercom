import { expect, test, type Page } from "@playwright/test";

const trackOne = {
  videoId: "dQw4w9WgXcQ",
  title: "Integration Track One",
  artist: "Intercom Test",
  durationMs: 180_000,
  fromAutoplay: false,
};
const trackTwo = { ...trackOne, videoId: "9bZkp7q19f0", title: "Integration Track Two" };
const party = {
  code: "ABC123",
  createdAtMs: Date.now(),
  maxMembers: 10,
  hostOnlyControl: false,
  members: [],
  playback: {
    seq: 1,
    track: trackOne,
    queueSeq: 1,
    queueIndex: 0,
    queueLength: 2,
    isPlaying: false,
    positionMs: 0,
    anchorMs: Date.now(),
    effectivePositionMs: 0,
    updatedBy: null,
    updatedAtMs: Date.now(),
    startedBy: null,
    startedByName: null,
    autoplayEnabled: true,
  },
  queue: { seq: 1, index: 0, items: [trackOne, trackTwo] },
  serverMs: Date.now(),
};

function membership(name: string, token: string) {
  return {
    code: "ABC123",
    token,
    you: {
      memberId: token,
      userId: token,
      displayName: name,
      avatarUrl: null,
      isHost: token === "host-token",
      connected: true,
      joinedAtMs: Date.now(),
      lastSeenMs: Date.now(),
    },
    party,
  };
}

async function joinIntercom(page: Page, name: string, code: string) {
  await page.goto("/");
  await page.getByLabel("Nama panggilan").fill(name);
  await page.getByLabel("Kode room bersama").fill(code);
  await page.getByRole("button", { name: "Masuk room", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Room aktif." })).toBeVisible();
  await expect(page.getByText("Room online", { exact: true })).toBeVisible();
}

async function mockBitchordSocket(page: Page) {
  await page.addInitScript((initialParty) => {
    const NativeWebSocket = window.WebSocket;
    class FakeBitchordSocket extends EventTarget {
      readonly url: string;
      readonly protocol = "bitchord.v1";
      readyState = 0;
      private party = structuredClone(initialParty);

      constructor(url: string) {
        super();
        this.url = url;
        const target = window as unknown as {
          __closeBitchordSocket?: () => void;
          __emitBitchordFrame?: (frame: unknown) => void;
        };
        target.__closeBitchordSocket = () => this.close();
        target.__emitBitchordFrame = (frame) => this.emit(frame);
        setTimeout(() => {
          this.readyState = 1;
          this.dispatchEvent(new Event("open"));
          this.emit({ type: "welcome", party: this.party, serverMs: Date.now() });
        }, 0);
      }

      send(raw: string) {
        const message = JSON.parse(raw);
        if (message.type === "ping") {
          this.emit({ type: "pong", clientMs: message.clientMs, serverMs: Date.now() });
          return;
        }
        if (message.type === "syncQueue") {
          this.emit({ type: "queue", queue: this.party.queue, serverMs: Date.now() });
          return;
        }
        if (message.type !== "control") return;
        const target = window as unknown as { __bitchordActions?: string[] };
        target.__bitchordActions = [...(target.__bitchordActions ?? []), message.action];
        const playback = this.party.playback;
        if (message.action === "play" || message.action === "pause") {
          playback.isPlaying = message.action === "play";
          playback.positionMs = message.positionMs ?? playback.positionMs;
          playback.anchorMs = Date.now();
        } else if (message.action === "seek") {
          playback.positionMs = message.positionMs;
          playback.anchorMs = Date.now();
        } else if (message.action === "next" || message.action === "previous") {
          const delta = message.action === "next" ? 1 : -1;
          playback.queueIndex = Math.max(0, Math.min(this.party.queue.items.length - 1, playback.queueIndex + delta));
          playback.track = this.party.queue.items[playback.queueIndex]!;
          playback.positionMs = 0;
          playback.anchorMs = Date.now();
        }
        playback.seq += 1;
        this.emit({ type: "state", playback: { ...playback }, serverMs: Date.now() });
      }

      close() {
        this.readyState = 3;
        this.dispatchEvent(new Event("close"));
      }

      private emit(frame: unknown) {
        this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(frame) }));
      }
    }

    window.WebSocket = new Proxy(NativeWebSocket, {
      construct(target, args) {
        if (String(args[0]).startsWith("wss://party.intercom.gravbox.art/")) {
          return new FakeBitchordSocket(String(args[0]));
        }
        return Reflect.construct(target, args);
      },
    });
  }, party);
}

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Content-Type, Authorization",
  };
}

test("two riders create, share, join, and control a Bitchord party without copying links", async ({ browser }, testInfo) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const riderA = await contextA.newPage();
  const riderB = await contextB.newPage();
  const errors: string[] = [];
  const joinCounts = new Map<Page, number>();
  for (const page of [riderA, riderB]) {
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await mockBitchordSocket(page);
    await page.route("https://party.intercom.gravbox.art/api/parties", async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: corsHeaders() });
      return route.fulfill({ status: 201, headers: corsHeaders(), json: membership("Rider A", "host-token") });
    });
    await page.route("https://party.intercom.gravbox.art/api/parties/ABC123/join", async (route) => {
      joinCounts.set(page, (joinCounts.get(page) ?? 0) + 1);
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: corsHeaders() });
      return route.fulfill({ headers: corsHeaders(), json: membership("Rider B", "rider-token") });
    });
    await page.route("https://party.intercom.gravbox.art/api/parties/ABC123/leave", async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: corsHeaders() });
      return route.fulfill({ headers: corsHeaders(), json: { ok: true } });
    });
  }

  const code = `BITCHORD-${Date.now()}`;
  await joinIntercom(riderA, "Rider A", code);
  await riderA.getByRole("button", { name: "Buat party", exact: true }).click();
  await expect(riderA.getByText("Controller online", { exact: true })).toBeVisible();
  await expect(riderA.getByRole("link", { name: /Bitchord.*Buka party musik/ })).toHaveAttribute("href", "https://party.intercom.gravbox.art/invite/ABC123");
  await expect(riderA.getByRole("heading", { name: "Integration Track One" })).toBeVisible();

  await riderA.evaluate(() => (window as unknown as { __closeBitchordSocket: () => void }).__closeBitchordSocket());
  await expect.poll(() => joinCounts.get(riderA) ?? 0).toBeGreaterThan(0);
  await expect(riderA.getByText("Controller online", { exact: true })).toBeVisible();

  await riderA.getByRole("button", { name: "Putar", exact: true }).click();
  await expect(riderA.getByRole("button", { name: "Jeda", exact: true })).toBeVisible();
  await riderA.getByRole("button", { name: "Lagu berikutnya di Bitchord" }).click();
  await expect(riderA.getByRole("heading", { name: "Integration Track Two" })).toBeVisible();
  await riderA.evaluate((staleParty) => {
    (window as unknown as { __emitBitchordFrame: (frame: unknown) => void }).__emitBitchordFrame({
      type: "welcome",
      party: staleParty,
      serverMs: Date.now(),
    });
  }, party);
  await expect(riderA.getByRole("heading", { name: "Integration Track Two" })).toBeVisible();
  await riderA.getByLabel("Posisi Bitchord", { exact: true }).evaluate((input) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, "12");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect.poll(() => riderA.evaluate(() => (window as unknown as { __bitchordActions?: string[] }).__bitchordActions)).toContain("seek");
  await riderA.getByRole("button", { name: "Jeda", exact: true }).click();
  await expect(riderA.getByRole("button", { name: "Putar", exact: true })).toBeVisible();
  await riderA.getByRole("button", { name: "Lagu sebelumnya di Bitchord" }).click();
  await expect(riderA.getByRole("heading", { name: "Integration Track One" })).toBeVisible();

  await riderA.setViewportSize({ width: 390, height: 844 });
  await riderA.evaluate(() => window.scrollTo(0, 0));
  expect(await riderA.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await riderA.screenshot({ path: testInfo.outputPath("bitchord-mobile.png"), fullPage: true });
  await riderA.setViewportSize({ width: 1440, height: 1000 });
  await riderA.evaluate(() => window.scrollTo(0, 0));
  expect(await riderA.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await riderA.screenshot({ path: testInfo.outputPath("bitchord-desktop.png"), fullPage: true });

  await joinIntercom(riderB, "Rider B", code);
  await expect(riderB.getByRole("button", { name: "Gabung party", exact: true })).toBeVisible();
  await riderB.getByRole("button", { name: "Gabung party", exact: true }).click();
  await expect(riderB.getByText("Controller online", { exact: true })).toBeVisible();
  await expect(riderB.getByRole("heading", { name: "Integration Track One" })).toBeVisible();
  await riderB.getByRole("button", { name: "Lepas dari party" }).click();
  await expect(riderB.getByRole("button", { name: "Gabung party", exact: true })).toBeVisible();

  expect(errors).toEqual([]);
  await contextA.close();
  await contextB.close();
});

test("a failed invite publish rolls back the new party and keeps the controller unjoined", async ({ page }) => {
  await mockBitchordSocket(page);
  let leaveCalls = 0;
  await page.route("https://party.intercom.gravbox.art/api/parties", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: corsHeaders() });
    return route.fulfill({ status: 201, headers: corsHeaders(), json: membership("Rider A", "host-token") });
  });
  await page.route("https://party.intercom.gravbox.art/api/parties/ABC123/leave", async (route) => {
    leaveCalls += 1;
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: corsHeaders() });
    return route.fulfill({ headers: corsHeaders(), json: { ok: true } });
  });
  await page.route("**/api/links", (route) => route.fulfill({ status: 500, json: { error: "Publish gagal" } }));

  await joinIntercom(page, "Rider A", `ROLLBACK-${Date.now()}`);
  await page.getByRole("button", { name: "Buat party", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Publish gagal");
  await expect(page.getByRole("button", { name: "Buat party", exact: true })).toBeVisible();
  await expect(page.getByText("Controller online", { exact: true })).toHaveCount(0);
  expect(leaveCalls).toBe(1);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("intercom.bitchord.membership.")))).toEqual([]);
});
