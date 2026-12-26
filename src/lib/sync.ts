export type PlaybackState = {
  status: "playing" | "paused";
  positionSeconds: number;
  updatedAt: number;
  revision: number;
};

export function expectedPosition(
  playback: PlaybackState,
  serverNow: number,
  durationSeconds = Number.POSITIVE_INFINITY,
): number {
  const elapsed = playback.status === "playing" ? Math.max(0, serverNow - playback.updatedAt) / 1000 : 0;
  const position = Math.max(0, playback.positionSeconds + elapsed);
  return Number.isFinite(durationSeconds) ? Math.min(position, durationSeconds) : position;
}

export function needsTimeCorrection(currentSeconds: number, targetSeconds: number): boolean {
  return Math.abs(currentSeconds - targetSeconds) > 0.65;
}

export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const seconds = Math.floor(totalSeconds % 60).toString().padStart(2, "0");
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}:${seconds}`;
}
