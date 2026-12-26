import { expect, test, type Page } from "@playwright/test";
import { RoomServiceClient } from "livekit-server-sdk";

test.skip(!process.env.LIVEKIT_E2E, "Requires the temporary local LiveKit server.");

async function joinWithVoice(page: Page, name: string, code: string) {
  await page.goto("/");
  await page.getByLabel("Nama panggilan").fill(name);
  await page.getByLabel("Kode room bersama").fill(code);
  const responsePromise = page.waitForResponse((response) => response.url().endsWith("/api/join"));
  await page.getByRole("button", { name: "Masuk room", exact: true }).click();
  const response = await responsePromise;
  const payload = await response.json() as { roomId: string };
  await expect(page.getByRole("button", { name: "Matikan mikrofon" })).toBeVisible();
  return payload.roomId;
}

async function hasRemoteAudio(page: Page): Promise<boolean> {
  return page.locator("audio").evaluateAll((elements) => elements.some((element) => {
    const audio = element as HTMLAudioElement;
    return audio.srcObject instanceof MediaStream
      && audio.srcObject.getAudioTracks().some((track) => track.readyState === "live" && !track.muted);
  }));
}

test("two browsers publish and receive real WebRTC audio while microphone controls work", async ({ browser }) => {
  const contextA = await browser.newContext({ permissions: ["microphone"] });
  const contextB = await browser.newContext({ permissions: ["microphone"] });
  const riderA = await contextA.newPage();
  const riderB = await contextB.newPage();
  const errors: string[] = [];
  for (const page of [riderA, riderB]) {
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
  }

  const code = `VOICE-${Date.now()}`;
  const roomId = await joinWithVoice(riderA, "Voice A", code);
  await joinWithVoice(riderB, "Voice B", code);
  await expect.poll(() => hasRemoteAudio(riderA)).toBe(true);
  await expect.poll(() => hasRemoteAudio(riderB)).toBe(true);

  await riderA.getByRole("button", { name: "Matikan mikrofon" }).click();
  await expect(riderA.getByRole("button", { name: "Aktifkan mikrofon" })).toBeVisible();
  await expect.poll(() => hasRemoteAudio(riderB)).toBe(true);

  await riderA.getByRole("button", { name: "Aktifkan mikrofon" }).click();
  await expect(riderA.getByRole("button", { name: "Matikan mikrofon" })).toBeVisible();
  await expect.poll(() => hasRemoteAudio(riderB)).toBe(true);

  const service = new RoomServiceClient(
    "http://127.0.0.1:7880",
    "devkey",
    "devsecretdevsecretdevsecretdevsecret",
  );
  const participants = await service.listParticipants(roomId);
  const participantA = participants.find((participant) => participant.name === "Voice A");
  expect(participantA).toBeDefined();
  await service.removeParticipant(roomId, participantA!.identity);
  await expect(riderA.getByRole("button", { name: "Sambungkan voice lagi" })).toBeVisible();
  await riderA.getByRole("button", { name: "Sambungkan voice lagi" }).click();
  await expect(riderA.getByRole("button", { name: "Matikan mikrofon" })).toBeVisible();
  await expect.poll(() => hasRemoteAudio(riderB)).toBe(true);
  expect(errors).toEqual([]);

  await contextA.close();
  await contextB.close();
});
