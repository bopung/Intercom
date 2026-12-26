import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPlaybackCommand, playbackPosition, roomIdForCode } from "../server/rooms.ts";
import { normalizeName, normalizeRoomCode } from "../server/validation.ts";

describe("room validation", () => {
  it("normalizes room codes without retaining lowercase variants", () => {
    assert.equal(normalizeRoomCode(" ride-berdua "), "RIDE-BERDUA");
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
    assert.equal(roomIdForCode("RIDE-BERDUA"), roomIdForCode("RIDE-BERDUA"));
    assert.notEqual(roomIdForCode("RIDE-BERDUA"), roomIdForCode("RIDE-LAIN"));
    assert.equal(roomIdForCode("RIDE-BERDUA").includes("RIDE"), false);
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
