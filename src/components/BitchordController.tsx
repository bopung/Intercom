import { useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent } from "react";
import { AppLauncher } from "@capacitor/app-launcher";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { apiRequest, type RoomState } from "../lib/api";
import {
  bitchordPositionMs,
  bitchordSocketUrl,
  clearBitchordMembership,
  createBitchordParty,
  getBitchordIdentity,
  joinBitchordParty,
  leaveBitchordParty,
  loadBitchordMembership,
  parseBitchordFrame,
  parseBitchordInvite,
  saveBitchordMembership,
  BitchordRequestError,
  type BitchordMembership,
  type BitchordSnapshot,
} from "../lib/bitchord";
import { formatTime } from "../lib/sync";
import { Icon } from "./Icon";

const defaultServer = "https://party.intercom.gravbox.art";
type ConnectionStatus = "idle" | "joining" | "connecting" | "connected" | "reconnecting";

type Props = {
  inviteUrl: string | null;
  displayName: string;
  token: string;
  onState: (state: RoomState) => void;
};

function isTerminalMembershipError(reason: unknown): boolean {
  return reason instanceof BitchordRequestError && [400, 401, 403, 404, 409].includes(reason.status);
}

export function BitchordController({ inviteUrl, displayName, token, onState }: Props) {
  const parsed = useMemo(() => inviteUrl ? parseBitchordInvite(inviteUrl) : null, [inviteUrl]);
  const identity = useMemo(() => getBitchordIdentity(displayName), [displayName]);
  const [membership, setMembership] = useState<BitchordMembership | null>(null);
  const [snapshot, setSnapshot] = useState<BitchordSnapshot | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [positionMs, setPositionMs] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const membershipRef = useRef<BitchordMembership | null>(null);
  const snapshotRef = useRef<BitchordSnapshot | null>(null);
  const offsetRef = useRef(0);
  const bestRttRef = useRef(Number.POSITIVE_INFINITY);
  const seekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestGenerationRef = useRef(0);
  snapshotRef.current = snapshot;

  useEffect(() => {
    membershipRef.current = membership;
  }, [membership]);

  useEffect(() => {
    let cancelled = false;
    if (parsed && membershipRef.current?.server === parsed.server && membershipRef.current.code === parsed.code) return;
    const generation = ++requestGenerationRef.current;
    setBusy(false);
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
    seekTimerRef.current = null;
    setMembership(null);
    setSnapshot(null);
    setError("");
    setStatus("idle");
    if (inviteUrl && !parsed) {
      setError("Invite Bitchord tidak valid. Ganti link dari room bersama.");
      return;
    }
    if (!parsed) return;
    const stored = loadBitchordMembership(parsed.server, parsed.code);
    if (!stored) return;
    setBusy(true);
    setStatus("joining");
    joinBitchordParty(parsed.server, parsed.code, identity, stored.token)
      .then((restored) => {
        if (cancelled || generation !== requestGenerationRef.current) return;
        saveBitchordMembership(restored);
        membershipRef.current = restored;
        setSnapshot(restored.party);
        setMembership(restored);
      })
      .catch((reason) => {
        if (cancelled || generation !== requestGenerationRef.current) return;
        if (isTerminalMembershipError(reason)) clearBitchordMembership(parsed.server, parsed.code);
        setStatus("idle");
        setError(isTerminalMembershipError(reason)
          ? "Sesi Bitchord sebelumnya berakhir. Gabung lagi untuk melanjutkan."
          : "Bitchord belum dapat dihubungi. Periksa koneksi lalu coba gabung lagi.");
      })
      .finally(() => {
        if (!cancelled && generation === requestGenerationRef.current) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [identity, inviteUrl, parsed]);

  useEffect(() => {
    if (!membership) return;
    let disposed = false;
    let retryCount = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    offsetRef.current = 0;
    bestRttRef.current = Number.POSITIVE_INFINITY;

    const scheduleReconnect = () => {
      if (disposed) return;
      retryCount += 1;
      setStatus("reconnecting");
      const delay = Math.min(30_000, 1_000 * 2 ** Math.min(retryCount - 1, 5));
      retryTimer = setTimeout(() => void connect(), delay + Math.random() * 500);
    };

    const connect = async () => {
      if (disposed) return;
      setStatus(retryCount ? "reconnecting" : "connecting");
      let activeMembership = membership;
      if (retryCount > 0) {
        try {
          const restored = await joinBitchordParty(membership.server, membership.code, identity, membership.token);
          if (disposed) return;
          saveBitchordMembership(restored);
          setSnapshot(restored.party);
          if (restored.token !== membership.token) {
            setMembership(restored);
            return;
          }
          activeMembership = restored;
        } catch (reason) {
          if (disposed) return;
          if (isTerminalMembershipError(reason)) {
            disposed = true;
            clearBitchordMembership(membership.server, membership.code);
            setMembership(null);
            setSnapshot(null);
            setStatus("idle");
            setError("Sesi Bitchord berakhir. Gabung lagi untuk melanjutkan.");
          } else {
            scheduleReconnect();
          }
          return;
        }
      }

      let socket: WebSocket;
      try {
        socket = new WebSocket(
          bitchordSocketUrl(activeMembership),
          ["bitchord.v1", `bitchord.token.${activeMembership.token}`],
        );
      } catch {
        scheduleReconnect();
        return;
      }
      socketRef.current = socket;

      const ping = () => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "ping", clientMs: Math.round(performance.now()) }));
        }
      };

      socket.addEventListener("open", () => {
        if (disposed || socketRef.current !== socket) return;
        if (socket.protocol !== "bitchord.v1") {
          disposed = true;
          setError("Protokol Bitchord tidak cocok. Perbarui server Bitchord.");
          socket.close();
          return;
        }
        retryCount = 0;
        setStatus("connected");
        setError("");
        ping();
        pingTimer = setInterval(ping, 60_000);
      });

      socket.addEventListener("message", (event) => {
        if (disposed || socketRef.current !== socket) return;
        const frame = parseBitchordFrame(event.data);
        if (!frame?.type) return;
        if (frame.type === "welcome" && frame.party) {
          if (typeof frame.serverMs === "number") offsetRef.current = frame.serverMs - performance.now();
          const incoming = frame.party;
          setSnapshot((current) => current ? {
            ...incoming,
            playback: incoming.playback.seq >= current.playback.seq ? incoming.playback : current.playback,
            queue: incoming.queue.seq >= current.queue.seq ? incoming.queue : current.queue,
          } : incoming);
          return;
        }
        if (frame.type === "state" && frame.playback) {
          const playback = frame.playback;
          setSnapshot((current) => {
            if (!current || playback.seq <= current.playback.seq) return current;
            return { ...current, playback, serverMs: frame.serverMs ?? current.serverMs };
          });
          if (snapshotRef.current && playback.queueSeq !== snapshotRef.current.queue.seq && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "syncQueue" }));
          }
          return;
        }
        if (frame.type === "queue" && frame.queue) {
          const queue = frame.queue;
          setSnapshot((current) => current && queue.seq > current.queue.seq ? { ...current, queue } : current);
          return;
        }
        if (frame.type === "members" && frame.members) {
          setSnapshot((current) => current ? {
            ...current,
            members: frame.members!,
            maxMembers: frame.maxMembers ?? current.maxMembers,
            hostOnlyControl: frame.hostOnlyControl ?? current.hostOnlyControl,
          } : current);
          return;
        }
        if (frame.type === "pong" && typeof frame.serverMs === "number" && typeof frame.clientMs === "number") {
          const receivedAt = performance.now();
          const rtt = Math.max(0, receivedAt - frame.clientMs);
          if (rtt <= bestRttRef.current) {
            bestRttRef.current = rtt;
            offsetRef.current = frame.serverMs - (frame.clientMs + rtt / 2);
          }
          return;
        }
        if (frame.type === "error") {
          setError(frame.message ?? "Perintah Bitchord ditolak.");
          return;
        }
        if (frame.type === "bye") {
          disposed = true;
          clearBitchordMembership(membership.server, membership.code);
          setMembership(null);
          setSnapshot(null);
          setStatus("idle");
          setError(frame.message ?? "Sesi Bitchord berakhir. Gabung lagi untuk melanjutkan.");
        }
      });

      socket.addEventListener("close", () => {
        if (pingTimer) clearInterval(pingTimer);
        if (socketRef.current === socket) socketRef.current = null;
        if (disposed) return;
        scheduleReconnect();
      });
    };

    void connect();
    return () => {
      disposed = true;
      if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
      seekTimerRef.current = null;
      if (retryTimer) clearTimeout(retryTimer);
      if (pingTimer) clearInterval(pingTimer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [membership]);

  const playback = snapshot?.playback ?? null;
  useEffect(() => {
    if (!playback) {
      setPositionMs(0);
      return;
    }
    const update = () => setPositionMs(bitchordPositionMs(playback, performance.now() + offsetRef.current));
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [playback]);

  useEffect(() => () => {
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
  }, []);

  async function abandonParty(next: BitchordMembership) {
    if (membershipRef.current === next) membershipRef.current = null;
    await leaveBitchordParty(next).catch(() => undefined);
  }

  async function activateParty(create: boolean) {
    if (!create && !parsed) return;
    const generation = ++requestGenerationRef.current;
    setBusy(true);
    setError("");
    setStatus("joining");
    try {
      const stored = !create && parsed ? loadBitchordMembership(parsed.server, parsed.code) : null;
      const next = create
        ? await createBitchordParty(defaultServer, identity)
        : await joinBitchordParty(parsed!.server, parsed!.code, identity, stored?.token);
      if (generation !== requestGenerationRef.current) {
        await abandonParty(next);
        return;
      }

      let publishedState: RoomState | null = null;
      if (create) {
        membershipRef.current = next;
        try {
          const result = await apiRequest<{ state: RoomState }>("/api/links", {
            method: "PUT",
            body: JSON.stringify({ kind: "bitchord", url: `${next.server}/invite/${next.code}` }),
          }, token);
          publishedState = result.state;
        } catch (reason) {
          await abandonParty(next);
          throw reason;
        }
      }
      if (generation !== requestGenerationRef.current) {
        await abandonParty(next);
        return;
      }

      saveBitchordMembership(next);
      membershipRef.current = next;
      setSnapshot(next.party);
      setMembership(next);
      if (publishedState) onState(publishedState);
    } catch (reason) {
      if (generation !== requestGenerationRef.current) return;
      if (!create && parsed && isTerminalMembershipError(reason)) {
        clearBitchordMembership(parsed.server, parsed.code);
      }
      setStatus("idle");
      setError(reason instanceof Error ? reason.message : "Party Bitchord gagal disiapkan.");
    } finally {
      if (generation === requestGenerationRef.current) setBusy(false);
    }
  }

  async function leaveParty() {
    if (!membership) return;
    requestGenerationRef.current += 1;
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
    seekTimerRef.current = null;
    setBusy(true);
    setError("");
    try {
      await leaveBitchordParty(membership);
      clearBitchordMembership(membership.server, membership.code);
      setMembership(null);
      setSnapshot(null);
      setStatus("idle");
    } catch {
      setError("Tidak dapat keluar dari party. Periksa koneksi lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  function control(action: "play" | "pause" | "previous" | "next" | "seek", nextPosition?: number) {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setError("Controller Bitchord sedang tersambung kembali.");
      return;
    }
    setError("");
    socket.send(JSON.stringify({
      type: "control",
      action,
      ...(typeof nextPosition === "number" ? { positionMs: Math.round(nextPosition) } : {}),
    }));
  }

  function seek(event: ChangeEvent<HTMLInputElement>) {
    const next = Number(event.target.value) * 1_000;
    setPositionMs(next);
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
    seekTimerRef.current = setTimeout(() => control("seek", next), 120);
  }

  async function openClient(event: MouseEvent<HTMLAnchorElement>) {
    if (!Capacitor.isNativePlatform() || !parsed) return;
    event.preventDefault();
    try {
      try {
        await AppLauncher.openUrl({ url: parsed.invite });
      } catch {
        await Browser.open({ url: parsed.invite });
      }
    } catch {
      setError("Client Bitchord tidak dapat dibuka di perangkat ini.");
    }
  }

  const connected = status === "connected";
  const durationMs = playback?.track?.durationMs ?? 0;
  const queueIndex = playback?.queueIndex ?? 0;
  const queueLength = playback?.queueLength ?? 0;

  return (
    <section className="bitchord-controller" aria-labelledby="bitchord-controller-title">
      <div className="bitchord-heading">
        <span className="bitchord-mark"><Icon name="music" size={20} /></span>
        <div>
          <h3 id="bitchord-controller-title">Bitchord</h3>
          <p>Listen Together</p>
        </div>
        {membership && <span className={`bitchord-status ${connected ? "online" : ""}`}>{connected ? "Controller online" : "Menghubungkan"}</span>}
      </div>

      {!membership && !inviteUrl && (
        <div className="bitchord-empty">
          <p>Buat party untuk room ini. Invite dibagikan otomatis.</p>
          <button className="compact-primary" type="button" disabled={busy} onClick={() => void activateParty(true)}>
            <Icon name="music" size={18} />
            {busy ? "Membuat party..." : "Buat party"}
          </button>
        </div>
      )}

      {!membership && inviteUrl && (
        <div className="bitchord-empty">
          <p>{busy ? "Memulihkan sesi Bitchord." : "Party room siap. Gabung tanpa copy-paste link."}</p>
          <button className="compact-primary" type="button" disabled={busy || !parsed} onClick={() => void activateParty(false)}>
            <Icon name="users" size={18} />
            {busy ? "Menghubungkan..." : "Gabung party"}
          </button>
        </div>
      )}

      {membership && snapshot && (
        <div className="bitchord-live">
          {playback?.track ? (
            <div className="bitchord-track">
              <h4>{playback.track.title}</h4>
              <p>{playback.track.artist}</p>
            </div>
          ) : (
            <div className="bitchord-track">
              <h4>Belum ada lagu di party.</h4>
              <p>Pilih lagu di client Bitchord, lalu kontrol dari sini.</p>
            </div>
          )}

          <div className="bitchord-transport">
            <button
              className="icon-button bitchord-skip"
              type="button"
              aria-label="Lagu sebelumnya di Bitchord"
              title="Lagu sebelumnya"
              disabled={!connected || queueIndex <= 0}
              onClick={() => control("previous")}
            >
              <Icon name="previous" size={21} />
            </button>
            <button
              className="bitchord-play-button"
              type="button"
              disabled={!connected || !playback?.track}
              onClick={() => control(playback?.isPlaying ? "pause" : "play", positionMs)}
            >
              <Icon name={playback?.isPlaying ? "pause" : "play"} size={19} />
              {playback?.isPlaying ? "Jeda" : "Putar"}
            </button>
            <button
              className="icon-button bitchord-skip"
              type="button"
              aria-label="Lagu berikutnya di Bitchord"
              title="Lagu berikutnya"
              disabled={!connected || queueLength === 0 || queueIndex >= queueLength - 1}
              onClick={() => control("next")}
            >
              <Icon name="next" size={21} />
            </button>
          </div>

          <div className="bitchord-seek">
            <label htmlFor="bitchord-position">Posisi Bitchord</label>
            <div>
              <span>{formatTime(positionMs / 1_000)}</span>
              <input
                id="bitchord-position"
                type="range"
                min="0"
                max={Math.max(0, durationMs / 1_000)}
                step="0.1"
                value={Math.min(positionMs / 1_000, Math.max(0, durationMs / 1_000))}
                disabled={!connected || !playback?.track || !durationMs}
                onChange={seek}
              />
              <span>{formatTime(durationMs / 1_000)}</span>
            </div>
          </div>

          <p className="bitchord-audio-note">Audio diputar lewat Bitchord di HP masing-masing.</p>
          {parsed && (
            <a className="compact-primary bitchord-open-client" href={parsed.invite} target="_blank" rel="noopener noreferrer" onClick={openClient}>
              <Icon name="external" size={18} />
              Buka audio Bitchord
            </a>
          )}
          <button className="text-button bitchord-leave" type="button" disabled={busy} onClick={() => void leaveParty()}>
            {busy ? "Keluar..." : "Lepas dari party"}
          </button>
        </div>
      )}

      {status === "reconnecting" && <p className="muted-copy" role="status">Controller terputus. Mencoba tersambung kembali.</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
    </section>
  );
}
