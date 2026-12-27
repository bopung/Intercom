export type BitchordTrack = {
  videoId: string;
  title: string;
  artist: string;
  thumbnailUrl?: string | null;
  durationMs?: number | null;
  fromAutoplay: boolean;
};

export type BitchordMember = {
  memberId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  isHost: boolean;
  connected: boolean;
  joinedAtMs: number;
  lastSeenMs: number;
};

export type BitchordPlayback = {
  seq: number;
  track: BitchordTrack | null;
  queueSeq: number;
  queueIndex: number;
  queueLength: number;
  isPlaying: boolean;
  positionMs: number;
  anchorMs: number;
  effectivePositionMs: number;
  updatedBy: string | null;
  updatedAtMs: number;
  startedBy: string | null;
  startedByName: string | null;
  autoplayEnabled: boolean;
};

export type BitchordQueue = {
  seq: number;
  index: number;
  items: BitchordTrack[];
};

export type BitchordSnapshot = {
  code: string;
  createdAtMs: number;
  maxMembers: number;
  hostOnlyControl: boolean;
  members: BitchordMember[];
  playback: BitchordPlayback;
  queue: BitchordQueue;
  serverMs: number;
};

export type BitchordMembership = {
  code: string;
  token: string;
  you: BitchordMember;
  party: BitchordSnapshot;
  server: string;
};

export type BitchordIdentity = {
  userId: string;
  deviceId: string;
  displayName: string;
};

type ServerFrame = {
  type?: string;
  message?: string;
  serverMs?: number;
  clientMs?: number;
  party?: BitchordSnapshot;
  playback?: BitchordPlayback;
  queue?: BitchordQueue;
  members?: BitchordMember[];
  maxMembers?: number;
  hostOnlyControl?: boolean;
};

const identityStorageKey = "intercom.bitchord.device";
const membershipStoragePrefix = "intercom.bitchord.membership.";
const allowedHosts = new Set(["party.intercom.gravbox.art", "bitchord.kushagrasingh.in"]);

export class BitchordRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "BitchordRequestError";
  }
}

export function parseBitchordInvite(value: string): { server: string; code: string; invite: string } | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !allowedHosts.has(url.hostname.toLowerCase())) return null;
    const match = url.pathname.match(/^\/invite\/([A-Z0-9]{6})\/?$/i);
    if (!match?.[1]) return null;
    let server = url.origin;
    const customServer = url.searchParams.get("server");
    if (customServer) {
      const parsedServer = new URL(customServer);
      if (parsedServer.protocol !== "https:" || !allowedHosts.has(parsedServer.hostname.toLowerCase())) return null;
      server = parsedServer.origin;
    }
    const code = match[1].toUpperCase();
    return { server, code, invite: `${server}/invite/${code}` };
  } catch {
    return null;
  }
}

export function bitchordSocketUrl(membership: BitchordMembership): string {
  const base = membership.server.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
  return `${base}/ws/parties/${membership.code}`;
}

export function bitchordPositionMs(playback: BitchordPlayback, serverNow: number): number {
  if (!playback.isPlaying) return playback.positionMs;
  const position = playback.positionMs + Math.max(0, serverNow - playback.anchorMs);
  return Math.min(playback.track?.durationMs ?? Number.POSITIVE_INFINITY, position);
}

export function getBitchordIdentity(displayName: string): BitchordIdentity {
  let deviceId = localStorage.getItem(identityStorageKey);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem(identityStorageKey, deviceId);
  }
  return { userId: `intercom-${deviceId}`, deviceId, displayName };
}

function membershipKey(server: string, code: string): string {
  return `${membershipStoragePrefix}${server}.${code}`;
}

export function loadBitchordMembership(server: string, code: string): BitchordMembership | null {
  try {
    const raw = localStorage.getItem(membershipKey(server, code));
    if (!raw) return null;
    const value = JSON.parse(raw) as BitchordMembership;
    if (value.server !== server || value.code !== code || !value.token || !value.party) return null;
    return value;
  } catch {
    return null;
  }
}

export function saveBitchordMembership(membership: BitchordMembership): void {
  localStorage.setItem(
    membershipKey(membership.server, membership.code),
    JSON.stringify(membership),
  );
}

export function clearBitchordMembership(server: string, code: string): void {
  localStorage.removeItem(membershipKey(server, code));
}

async function membershipRequest(
  path: string,
  server: string,
  identity: BitchordIdentity,
  create: boolean,
  token?: string,
): Promise<BitchordMembership> {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${server}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(create ? { ...identity, maxMembers: 10, autoplayEnabled: true } : identity),
  });
  const body = await response.json().catch(() => null) as { message?: string; error?: string } | BitchordMembership | null;
  if (!response.ok) {
    const message = body && typeof body === "object" && "message" in body && body.message
      ? body.message
      : "Bitchord tidak dapat dihubungi. Coba lagi.";
    throw new BitchordRequestError(message, response.status, body && typeof body === "object" && "error" in body ? body.error : undefined);
  }
  return { ...(body as BitchordMembership), server };
}

export function createBitchordParty(server: string, identity: BitchordIdentity): Promise<BitchordMembership> {
  return membershipRequest("/api/parties", server, identity, true);
}

export function joinBitchordParty(
  server: string,
  code: string,
  identity: BitchordIdentity,
  token?: string,
): Promise<BitchordMembership> {
  return membershipRequest(`/api/parties/${code}/join`, server, identity, false, token);
}

export async function leaveBitchordParty(membership: BitchordMembership): Promise<void> {
  const response = await fetch(`${membership.server}/api/parties/${membership.code}/leave`, {
    method: "POST",
    headers: { Authorization: `Bearer ${membership.token}` },
  });
  if (response.ok || response.status === 401 || response.status === 404) return;
  const body = await response.json().catch(() => null) as { message?: string; error?: string } | null;
  throw new BitchordRequestError(
    body?.message ?? "Tidak dapat keluar dari party Bitchord.",
    response.status,
    body?.error,
  );
}

export function parseBitchordFrame(data: unknown): ServerFrame | null {
  try {
    return JSON.parse(String(data)) as ServerFrame;
  } catch {
    return null;
  }
}
