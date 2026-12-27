import { createHash, randomUUID } from "node:crypto";
import type { WebSocket } from "ws";

export type Playback = {
  status: "playing" | "paused";
  positionSeconds: number;
  updatedAt: number;
  revision: number;
};

export type StoredTrack = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  storagePath: string;
};

export type Session = {
  id: string;
  name: string;
  roomId: string;
  expiresAt: number;
};

type PlaybackCommand = {
  action: "play" | "pause" | "seek" | "end";
  positionSeconds?: unknown;
  revision?: unknown;
};

export function roomIdForCode(code: string): string {
  return `intercom-${createHash("sha256").update(code).digest("hex").slice(0, 32)}`;
}

export function playbackPosition(playback: Playback, now: number): number {
  if (playback.status === "paused") return playback.positionSeconds;
  return playback.positionSeconds + Math.max(0, now - playback.updatedAt) / 1000;
}

export function applyPlaybackCommand(
  playback: Playback,
  command: PlaybackCommand,
  hasTrack: boolean,
  now: number,
): Playback {
  if (!hasTrack) throw new Error("Pilih lagu sebelum mengatur playback.");
  if (command.revision !== playback.revision) throw new Error("STALE_REVISION");

  const currentPosition = playbackPosition(playback, now);
  const requestedPosition = typeof command.positionSeconds === "number" && Number.isFinite(command.positionSeconds)
    ? Math.min(86_400, Math.max(0, command.positionSeconds))
    : currentPosition;

  if (command.action === "play") {
    return { status: "playing", positionSeconds: currentPosition, updatedAt: now, revision: playback.revision + 1 };
  }
  if (command.action === "seek") {
    return { ...playback, positionSeconds: requestedPosition, updatedAt: now, revision: playback.revision + 1 };
  }
  return {
    status: "paused",
    positionSeconds: requestedPosition,
    updatedAt: now,
    revision: playback.revision + 1,
  };
}

export class RoomStore {
  private rooms = new Map<string, {
    playback: Playback;
    track: StoredTrack | null;
    links: { bitchord: string | null; maps: string | null };
    clients: Map<string, WebSocket>;
    members: Map<string, string>;
  }>();

  private sessions = new Map<string, Session>();

  getOrCreate(roomId: string) {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = {
        playback: { status: "paused", positionSeconds: 0, updatedAt: Date.now(), revision: 0 },
        track: null,
        links: { bitchord: null, maps: null },
        clients: new Map(),
        members: new Map(),
      };
      this.rooms.set(roomId, room);
    }
    return room;
  }

  createSession(name: string, roomId: string): { token: string; session: Session } {
    const token = randomUUID() + randomUUID();
    const session = {
      id: randomUUID(),
      name,
      roomId,
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };
    this.sessions.set(this.tokenKey(token), session);
    this.getOrCreate(roomId).members.set(session.id, name);
    return { token, session };
  }

  getSession(token: string): Session | null {
    const key = this.tokenKey(token);
    const session = this.sessions.get(key);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(key);
      return null;
    }
    return session;
  }

  deleteSession(token: string): Session | null {
    const session = this.getSession(token);
    if (!session) return null;
    this.sessions.delete(this.tokenKey(token));
    const room = this.getOrCreate(session.roomId);
    room.clients.get(session.id)?.close(4000, "Keluar room");
    room.clients.delete(session.id);
    room.members.delete(session.id);
    this.broadcastPresence(session.roomId);
    return session;
  }

  connect(session: Session, socket: WebSocket): void {
    const room = this.getOrCreate(session.roomId);
    room.clients.get(session.id)?.close(4001, "Koneksi digantikan");
    room.clients.set(session.id, socket);
  }

  disconnect(session: Session, socket: WebSocket): void {
    const room = this.getOrCreate(session.roomId);
    if (room.clients.get(session.id) === socket) {
      room.clients.delete(session.id);
      this.broadcastPresence(session.roomId);
    }
  }

  command(session: Session, command: PlaybackCommand): void {
    const room = this.getOrCreate(session.roomId);
    room.playback = applyPlaybackCommand(room.playback, command, Boolean(room.track), Date.now());
    this.broadcastState(session.roomId);
  }

  setTrack(roomId: string, track: StoredTrack): StoredTrack | null {
    const room = this.getOrCreate(roomId);
    const previous = room.track;
    room.track = track;
    room.playback = { status: "paused", positionSeconds: 0, updatedAt: Date.now(), revision: room.playback.revision + 1 };
    this.broadcastState(roomId);
    return previous;
  }

  clearTrack(roomId: string): StoredTrack | null {
    const room = this.getOrCreate(roomId);
    const previous = room.track;
    room.track = null;
    room.playback = { status: "paused", positionSeconds: 0, updatedAt: Date.now(), revision: room.playback.revision + 1 };
    this.broadcastState(roomId);
    return previous;
  }

  setLink(roomId: string, kind: "bitchord" | "maps", url: string | null): void {
    this.getOrCreate(roomId).links[kind] = url;
    this.broadcastState(roomId);
  }

  publicState(roomId: string) {
    const room = this.getOrCreate(roomId);
    return {
      track: room.track ? {
        id: room.track.id,
        name: room.track.name,
        mimeType: room.track.mimeType,
        size: room.track.size,
        url: `/api/tracks/${room.track.id}`,
      } : null,
      playback: room.playback,
      links: { ...room.links },
      participants: [...room.clients.keys()].map((id) => ({
        id,
        name: room.members.get(id) ?? "Pengendara",
      })),
    };
  }

  broadcastState(roomId: string): void {
    this.broadcast(roomId, { type: "state", state: this.publicState(roomId), serverNow: Date.now() });
  }

  broadcastPresence(roomId: string): void {
    this.broadcastState(roomId);
  }

  sendError(roomId: string, sessionId: string, message: string): void {
    const socket = this.getOrCreate(roomId).clients.get(sessionId);
    if (socket && socket.readyState === socket.OPEN) {
      socket.send(JSON.stringify({ type: "error", message, state: this.publicState(roomId), serverNow: Date.now() }));
    }
  }

  private broadcast(roomId: string, payload: unknown): void {
    const message = JSON.stringify(payload);
    for (const socket of this.getOrCreate(roomId).clients.values()) {
      if (socket.readyState === socket.OPEN) socket.send(message);
    }
  }

  private tokenKey(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}
