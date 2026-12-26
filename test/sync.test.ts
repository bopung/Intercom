import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { expectedPosition, formatTime, needsTimeCorrection } from "../src/lib/sync.ts";

describe("playback synchronization", () => {
  const playing = { status: "playing" as const, positionSeconds: 12, updatedAt: 10_000, revision: 3 };

  it("adds elapsed server time only while playing", () => {
    assert.equal(expectedPosition(playing, 12_500), 14.5);
    assert.equal(expectedPosition({ ...playing, status: "paused" }, 20_000), 12);
  });

  it("does not move before the server playback timestamp", () => {
    assert.equal(expectedPosition(playing, 8_000), 12);
  });

  it("caps the estimated position at the known track duration", () => {
    assert.equal(expectedPosition(playing, 30_000, 15), 15);
  });

  it("corrects drift above 650 milliseconds", () => {
    assert.equal(needsTimeCorrection(10, 10.6), false);
    assert.equal(needsTimeCorrection(10, 10.7), true);
  });

  it("formats valid times and handles invalid values", () => {
    assert.equal(formatTime(0), "0:00");
    assert.equal(formatTime(125.9), "2:05");
    assert.equal(formatTime(Number.NaN), "0:00");
    assert.equal(formatTime(-2), "0:00");
  });
});
