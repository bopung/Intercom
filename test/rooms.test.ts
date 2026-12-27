import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPlaybackCommand, playbackPosition, RoomStore, roomIdForCode } from "../server/rooms.ts";
import { normalizeName, normalizeRoomCode, normalizeSharedLink } from "../server/validation.ts";

describe("room validation", () => {
  it("normalizes room codes without retaining lowercase variants", () => {
    assert.equal(normalizeRoomCode(" ride-rame "), "RIDE-RAME");
    assert.equal(normalizeRoomCode("abc"), null);
    assert.equal(normalizeRoomCode("RIDE KITA"), null);
    assert.equal(normalizeRoomCode(123456), null);
  });

  it("normalizes names and rejects control characters", () => {
    assert.equal(normalizeName("  Suna   Vet "), "Suna Vet");
    assert.equal(normalizeName(""), null);
    assert.equal(normalizeName("x".repeat(25)), null);
    assert.equal(normalizeName("rider\u0000"), null);
  });

  it("derives a stable room identifier from the shared code", () => {
    assert.equal(roomIdForCode("RIDE-RAME"), roomIdForCode("RIDE-RAME"));
    assert.notEqual(roomIdForCode("RIDE-RAME"), roomIdForCode("RIDE-LAIN"));
    assert.equal(roomIdForCode("RIDE-RAME").includes("RIDE"), false);
  });
});

describe("server playback state", () => {
  const initial = { status: "paused" as const, positionSeconds: 10, updatedAt: 1_000, revision: 0 };

  it("plays from the server position and advances the revision", () => {
    const next = applyPlaybackCommand(initial, { action: "play", revision: 0 }, true, 2_000);
    assert.deepEqual(next, { status: "playing", positionSeconds: 10, updatedAt: 2_000, revision: 1 });
    assert.equal(playbackPosition(next, 4_500), 12.5);
  });

  it("seeks without changing the play or pause state", () => {
    const next = applyPlaybackCommand(initial, { action: "seek", positionSeconds: 30, revision: 0 }, true, 2_000);
    assert.equal(next.status, "paused");
    assert.equal(next.positionSeconds, 30);
  });

  it("clamps invalid seek positions", () => {
    assert.equal(applyPlaybackCommand(initial, { action: "seek", positionSeconds: -5, revision: 0 }, true, 2_000).positionSeconds, 0);
    assert.equal(applyPlaybackCommand(initial, { action: "seek", positionSeconds: 100_000, revision: 0 }, true, 2_000).positionSeconds, 86_400);
  });

  it("rejects stale revisions and playback without a track", () => {
    assert.throws(() => applyPlaybackCommand(initial, { action: "play", revision: 2 }, true, 2_000), /STALE_REVISION/);
    assert.throws(() => applyPlaybackCommand(initial, { action: "play", revision: 0 }, false, 2_000), /Pilih lagu/);
  });
});

describe("shared room links", () => {
  it("accepts only valid Bitchord invite links", () => {
    assert.equal(normalizeSharedLink("bitchord", "https://party.intercom.gravbox.art/invite/ABC123"), "https://party.intercom.gravbox.art/invite/ABC123");
    assert.equal(normalizeSharedLink("bitchord", "https://bitchord.kushagrasingh.in/invite/ABC123"), "https://bitchord.kushagrasingh.in/invite/ABC123");
    assert.equal(normalizeSharedLink("bitchord", "https://evil.example/invite/ABC123"), null);
    assert.equal(normalizeSharedLink("bitchord", "http://party.intercom.gravbox.art/invite/ABC123"), null);
    assert.equal(normalizeSharedLink("bitchord", "https://party.intercom.gravbox.art/invite/TOO-LONG"), null);
  });

  it("accepts Google Maps links without allowing lookalike hosts", () => {
    assert.equal(normalizeSharedLink("maps", "https://www.google.com/maps?q=-6.2,106.8"), "https://www.google.com/maps?q=-6.2,106.8");
    assert.equal(normalizeSharedLink("maps", "https://maps.app.goo.gl/abc123"), "https://maps.app.goo.gl/abc123");
    assert.equal(normalizeSharedLink("maps", "https://www.google.com.evil.example/maps?q=1,2"), null);
    assert.equal(normalizeSharedLink("maps", "https://evil.example/maps"), null);
  });

  it("stores links in the public room state", () => {
    const store = new RoomStore();
    const roomId = roomIdForCode("LINK-TEST");
    assert.deepEqual(store.publicState(roomId).links, { bitchord: null, maps: null });
    store.setLink(roomId, "bitchord", "https://party.intercom.gravbox.art/invite/ABC123");
    store.setLink(roomId, "maps", "https://www.google.com/maps?q=-6.2,106.8");
    assert.equal(store.publicState(roomId).links.bitchord, "https://party.intercom.gravbox.art/invite/ABC123");
    assert.equal(store.publicState(roomId).links.maps, "https://www.google.com/maps?q=-6.2,106.8");
  });
});
