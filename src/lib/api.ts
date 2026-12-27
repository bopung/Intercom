import type { PlaybackState } from "./sync";

export type Track = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
};

export type Participant = {
  id: string;
  name: string;
};

export type RoomState = {
  track: Track | null;
  playback: PlaybackState;
  participants: Participant[];
  links: {
    bitchord: string | null;
    maps: string | null;
  };
};

export type LiveKitConfig = {
  url: string;
  token: string;
};

export type SessionPayload = {
  token: string;
  participantId: string;
  name: string;
  roomId: string;
  livekit: LiveKitConfig | null;
  state: RoomState;
};

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, { ...options, headers });
  const body = (await response.json().catch(() => null)) as { error?: string } | T | null;
  if (!response.ok) {
    const message = body && typeof body === "object" && "error" in body
      ? body.error
      : "Permintaan gagal. Coba lagi.";
    throw new Error(message);
  }
  return body as T;
}
