import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bitchordPositionMs,
  bitchordSocketUrl,
  leaveBitchordParty,
  parseBitchordInvite,
  type BitchordMembership,
  type BitchordPlayback,
} from "../src/lib/bitchord";

describe("Bitchord controller protocol", () => {
  it("parses a custom-server invite and normalizes its code", () => {
    assert.deepEqual(parseBitchordInvite("https://party.intercom.gravbox.art/invite/abc123"), {
      server: "https://party.intercom.gravbox.art",
      code: "ABC123",
      invite: "https://party.intercom.gravbox.art/invite/ABC123",
    });
  });

  it("uses a validated custom server from an official invite", () => {
    const parsed = parseBitchordInvite("https://bitchord.kushagrasingh.in/invite/ABC123?server=https%3A%2F%2Fparty.intercom.gravbox.art");
    assert.equal(parsed?.server, "https://party.intercom.gravbox.art");
    assert.equal(parsed?.invite, "https://party.intercom.gravbox.art/invite/ABC123");
  });

  it("rejects insecure, lookalike, and invalid invite targets", () => {
    assert.equal(parseBitchordInvite("http://party.intercom.gravbox.art/invite/ABC123"), null);
    assert.equal(parseBitchordInvite("https://party.intercom.gravbox.art.evil.example/invite/ABC123"), null);
    assert.equal(parseBitchordInvite("https://party.intercom.gravbox.art/invite/TOO-LONG"), null);
    assert.equal(parseBitchordInvite("https://bitchord.kushagrasingh.in/invite/ABC123?server=https%3A%2F%2Fevil.example"), null);
  });

  it("keeps credentials out of the WebSocket URL", () => {
    const membership = {
      server: "https://party.intercom.gravbox.art",
      code: "ABC123",
      token: "secret-token",
    } as BitchordMembership;
    const url = bitchordSocketUrl(membership);
    assert.equal(url, "wss://party.intercom.gravbox.art/ws/parties/ABC123");
    assert.equal(url.includes(membership.token), false);
  });

  it("uses the server playback anchor and caps at the track duration", () => {
    const playback = {
      isPlaying: true,
      positionMs: 4_000,
      anchorMs: 10_000,
      track: { durationMs: 12_000 },
    } as BitchordPlayback;
    assert.equal(bitchordPositionMs(playback, 9_000), 4_000);
    assert.equal(bitchordPositionMs(playback, 13_000), 7_000);
    assert.equal(bitchordPositionMs(playback, 30_000), 12_000);
    assert.equal(bitchordPositionMs({ ...playback, isPlaying: false }, 30_000), 4_000);
  });

  it("does not treat a failed HTTP leave as a successful logout", async () => {
    const originalFetch = globalThis.fetch;
    const membership = {
      server: "https://party.intercom.gravbox.art",
      code: "ABC123",
      token: "test-token",
    } as BitchordMembership;
    try {
      globalThis.fetch = async () => new Response(JSON.stringify({ error: "server_error", message: "Try again" }), { status: 500 });
      await assert.rejects(() => leaveBitchordParty(membership), /Try again/);
      globalThis.fetch = async () => new Response(null, { status: 404 });
      await assert.doesNotReject(() => leaveBitchordParty(membership));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
