import { useCallback, useEffect, useRef, useState, lazy, Suspense, type ChangeEvent, type FormEvent } from "react";
import type { Room as LiveKitRoomInstance } from "livekit-client";
import { apiRequest, type SessionPayload } from "./lib/api";
import type { RoomState } from "./lib/api";
import { expectedPosition, formatTime, needsTimeCorrection } from "./lib/sync";
import { BrandMark } from "./components/BrandMark";
import { Icon } from "./components/Icon";
import { RoomLinks } from "./components/RoomLinks";
import { NativeAudioPanel } from "./components/NativeAudioPanel";
import { UpdateChecker } from "./components/UpdateChecker";
import { BitchordController } from "./components/BitchordController";

const LocationMapPanel = lazy(() => import("./components/LocationMapPanel").then((module) => ({ default: module.LocationMapPanel })));
const WeatherPanel = lazy(() => import("./components/WeatherPanel").then((module) => ({ default: module.WeatherPanel })));

type VoiceStatus = "disabled" | "connecting" | "connected" | "disconnected" | "error";
type SocketStatus = "connecting" | "online" | "offline";

const sessionStorageKey = "intercom.session";

export default function App() {
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [socketStatus, setSocketStatus] = useState<SocketStatus>("connecting");
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("disabled");
  const [voiceMessage, setVoiceMessage] = useState("");
  const [microphoneOn, setMicrophoneOn] = useState(false);
  const [musicError, setMusicError] = useState("");
  const [musicLoading, setMusicLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement>(null);
  const voiceAudioRef = useRef<HTMLDivElement>(null);
  const liveRoomRef = useRef<LiveKitRoomInstance | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<SessionPayload | null>(null);
  const roomStateRef = useRef<RoomState | null>(null);
  const serverOffsetRef = useRef(0);
  const audioUrlRef = useRef<string | null>(null);
  const seekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  sessionRef.current = session;
  roomStateRef.current = roomState;

  const connectVoice = useCallback(async (
    config: SessionPayload["livekit"],
    enableMicrophone: boolean,
  ) => {
    if (!config) {
      setVoiceStatus("disabled");
      setVoiceMessage("Tambahkan konfigurasi LiveKit di server untuk mengaktifkan voice.");
      return;
    }

    setVoiceStatus("connecting");
    setVoiceMessage("Menghubungkan ke voice room.");
    const { Room: LiveKitRoom, RoomEvent, Track } = await import("livekit-client");
    const previousRoom = liveRoomRef.current;
    liveRoomRef.current = null;
    voiceAudioRef.current?.replaceChildren();
    if (previousRoom) await previousRoom.disconnect();

    const room = new LiveKitRoom({
      audioCaptureDefaults: {
        autoGainControl: true,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
    room.on(RoomEvent.Disconnected, () => {
      if (liveRoomRef.current === room) {
        voiceAudioRef.current?.replaceChildren();
        setVoiceStatus("disconnected");
        setMicrophoneOn(false);
        setVoiceMessage("Voice terputus. Sambungkan lagi saat koneksi stabil.");
      }
    });
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio) {
        const element = track.attach();
        voiceAudioRef.current?.appendChild(element);
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      for (const element of track.detach()) element.remove();
    });

    try {
      await room.connect(config.url, config.token);
      liveRoomRef.current = room;
      setVoiceStatus("connected");
      if (enableMicrophone) {
        try {
          await room.localParticipant.setMicrophoneEnabled(true);
          setMicrophoneOn(true);
          setVoiceMessage("Mikrofon aktif.");
        } catch {
          setMicrophoneOn(false);
          setVoiceMessage("Voice tersambung, tetapi mikrofon belum mendapat izin. Aktifkan lewat tombol di bawah.");
        }
      } else {
        setMicrophoneOn(false);
        setVoiceMessage("Voice tersambung. Mikrofon masih nonaktif.");
      }
    } catch {
      await room.disconnect();
      setVoiceStatus("error");
      setMicrophoneOn(false);
      setVoiceMessage("Voice gagal tersambung. Periksa LiveKit, HTTPS, dan koneksi internet.");
    }
  }, []);

  const acceptSession = useCallback(async (payload: SessionPayload, enableMicrophone: boolean) => {
    localStorage.setItem(sessionStorageKey, payload.token);
    setSession(payload);
    setRoomState(payload.state);
    setJoinError("");
    await connectVoice(payload.livekit, enableMicrophone);
  }, [connectVoice]);

  const refreshVoice = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return;
    try {
      const refreshed = await apiRequest<SessionPayload>("/api/session", {}, current.token);
      setSession(refreshed);
      setRoomState(refreshed.state);
      await connectVoice(refreshed.livekit, true);
    } catch {
      setVoiceMessage("Sesi voice tidak dapat diperbarui. Masuk ke room lagi.");
    }
  }, [connectVoice]);

  useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem(sessionStorageKey);
    if (!token) {
      setRestoring(false);
      return;
    }
    apiRequest<SessionPayload>("/api/session", {}, token)
      .then((payload) => {
        if (!cancelled) return acceptSession(payload, false);
      })
      .catch(() => {
        localStorage.removeItem(sessionStorageKey);
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [acceptSession]);

  useEffect(() => {
    if (!restoring) return;
    if (session) setRestoring(false);
  }, [restoring, session]);

  useEffect(() => {
    if (!session) return;
    let disposed = false;
    let retryCount = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const connectSocket = () => {
      if (disposed) return;
      setSocketStatus("connecting");
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const socket = new WebSocket(
        `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(session.token)}`,
      );
      socketRef.current = socket;

      socket.addEventListener("open", () => {
        retryCount = 0;
        setSocketStatus("online");
      });
      socket.addEventListener("message", (event) => {
        try {
          const message = JSON.parse(String(event.data)) as {
            type?: string;
            state?: RoomState;
            serverNow?: number;
            message?: string;
          };
          if (typeof message.serverNow === "number") {
            serverOffsetRef.current = message.serverNow - Date.now();
          }
          if (message.state) setRoomState(message.state);
          if (message.type === "error") setMusicError(message.message ?? "Perintah playback gagal.");
        } catch {
          setMusicError("Server mengirim data yang tidak dapat dibaca. Muat ulang aplikasi.");
        }
      });
      socket.addEventListener("close", () => {
        if (disposed) return;
        setSocketStatus("offline");
        retryCount += 1;
        retryTimer = setTimeout(connectSocket, Math.min(10_000, 750 * 2 ** retryCount));
      });
    };

    connectSocket();
    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [session?.token]);

  const syncAudio = useCallback(() => {
    const audio = audioRef.current;
    const state = roomStateRef.current;
    if (!audio || !state?.track || audio.readyState === 0) return;

    const serverNow = Date.now() + serverOffsetRef.current;
    const knownDuration = Number.isFinite(audio.duration) ? audio.duration : undefined;
    const target = expectedPosition(state.playback, serverNow, knownDuration);
    if (state.playback.status === "paused") {
      audio.pause();
      if (Math.abs(audio.currentTime - target) > 0.15) audio.currentTime = target;
      setNeedsTap(false);
      return;
    }

    if (needsTimeCorrection(audio.currentTime, target)) audio.currentTime = target;
    audio.play()
      .then(() => setNeedsTap(false))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          setNeedsTap(true);
        } else {
          setMusicError("Browser tidak dapat memutar file ini. Coba format audio lain.");
        }
      });
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    const track = roomState?.track;
    const token = session?.token;
    if (!audio || !token) return;

    const controller = new AbortController();
    if (!track) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
      setMusicLoading(false);
      setMusicError("");
      setPosition(0);
      setDuration(0);
      return;
    }

    setMusicLoading(true);
    setMusicError("");
    fetch(track.url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Lagu gagal diunduh. Periksa koneksi lalu coba lagi.");
        return response.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        audio.src = url;
        audio.load();
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setMusicLoading(false);
          setMusicError(error instanceof Error ? error.message : "Lagu gagal dimuat.");
        }
      });

    return () => controller.abort();
  }, [roomState?.track?.id, session?.token]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = 0.7;
  }, []);

  useEffect(() => {
    syncAudio();
  }, [roomState, syncAudio]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (roomStateRef.current?.playback.status === "playing") syncAudio();
    }, 2_000);
    return () => clearInterval(timer);
  }, [syncAudio]);

  useEffect(() => () => {
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    void liveRoomRef.current?.disconnect();
  }, []);

  async function joinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoining(true);
    setJoinError("");
    try {
      const payload = await apiRequest<SessionPayload>("/api/join", {
        method: "POST",
        body: JSON.stringify({ name, roomCode }),
      });
      await acceptSession(payload, true);
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : "Tidak dapat masuk room.");
    } finally {
      setJoining(false);
    }
  }

  async function leaveRoom() {
    const token = sessionRef.current?.token;
    socketRef.current?.close();
    socketRef.current = null;
    await liveRoomRef.current?.disconnect();
    liveRoomRef.current = null;
    if (token) await apiRequest("/api/leave", { method: "POST" }, token).catch(() => undefined);
    localStorage.removeItem(sessionStorageKey);
    audioRef.current?.pause();
    setSession(null);
    setRoomState(null);
    setVoiceStatus("disabled");
    setMicrophoneOn(false);
    setRoomCode("");
  }

  async function toggleMicrophone() {
    const room = liveRoomRef.current;
    if (!room || !session) return;
    try {
      const enabled = !microphoneOn;
      await room.localParticipant.setMicrophoneEnabled(enabled);
      setMicrophoneOn(enabled);
      setVoiceMessage(enabled ? "Mikrofon aktif." : "Mikrofon nonaktif. Musik tetap berjalan.");
    } catch {
      setVoiceMessage("Mikrofon tidak dapat diubah. Periksa izin mikrofon browser.");
    }
  }

  function sendPlayback(action: "play" | "pause" | "seek" | "end", positionSeconds?: number) {
    const socket = socketRef.current;
    const state = roomStateRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !state) {
      setMusicError("Koneksi room terputus. Tunggu sampai tersambung kembali.");
      return;
    }
    setMusicError("");
    socket.send(JSON.stringify({
      type: "playback",
      action,
      positionSeconds,
      revision: state.playback.revision,
    }));
  }

  function togglePlayback() {
    const audio = audioRef.current;
    const state = roomStateRef.current;
    if (!audio || !state?.track) return;
    if (state.playback.status === "playing") {
      sendPlayback("pause", audio.currentTime);
      audio.pause();
    } else {
      audio.play().catch(() => setNeedsTap(true));
      sendPlayback("play");
    }
  }

  function seek(event: ChangeEvent<HTMLInputElement>) {
    const nextPosition = Number(event.target.value);
    if (audioRef.current) audioRef.current.currentTime = nextPosition;
    setPosition(nextPosition);
    if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
    seekTimerRef.current = setTimeout(() => sendPlayback("seek", nextPosition), 80);
  }

  async function uploadTrack(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !session) return;
    setUploading(true);
    setMusicError("");
    const body = new FormData();
    body.append("track", file);
    try {
      const result = await apiRequest<{ state: RoomState }>("/api/tracks", {
        method: "POST",
        body,
      }, session.token);
      setRoomState(result.state);
    } catch (error) {
      setMusicError(error instanceof Error ? error.message : "Lagu gagal diunggah.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function removeTrack() {
    if (!session || !window.confirm("Hapus lagu ini dari room untuk semua peserta?")) return;
    setMusicError("");
    try {
      const result = await apiRequest<{ state: RoomState }>("/api/tracks", {
        method: "DELETE",
      }, session.token);
      setRoomState(result.state);
    } catch (error) {
      setMusicError(error instanceof Error ? error.message : "Lagu gagal dihapus.");
    }
  }

  const connectionLabel = socketStatus === "online"
    ? "Room online"
    : socketStatus === "connecting" ? "Menghubungkan room" : "Koneksi terputus";
  const voiceButtonLabel = voiceStatus === "connecting"
    ? "Menghubungkan voice"
    : voiceStatus === "disabled"
      ? "Voice belum dikonfigurasi"
      : voiceStatus === "error" || voiceStatus === "disconnected"
        ? "Sambungkan voice lagi"
        : microphoneOn ? "Matikan mikrofon" : "Aktifkan mikrofon";
  const voiceStateLabel = {
    disabled: "Belum aktif",
    connecting: "Menghubungkan",
    connected: "Tersambung",
    disconnected: "Terputus",
    error: "Perlu reconnect",
  }[voiceStatus];

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="brand-lockup">
          <BrandMark />
          <div>
          <p className="brand">Intercom</p>
          <p className="brand-subtitle">Voice room untuk grup riding</p>
          </div>
        </div>
        {session && (
          <div className={`connection-status ${socketStatus}`} role="status">
            <span className="status-dot" aria-hidden="true" />
            {connectionLabel}
          </div>
        )}
      </header>

      <main>
        {restoring ? (
          <section className="restore-state" aria-live="polite">
            <h1>Menyiapkan intercom.</h1>
            <p>Memeriksa sesi dan menghubungkan kembali room kamu.</p>
          </section>
        ) : !session || !roomState ? (
          <section className="join-layout">
            <div className="join-intro">
              <p className="section-label">Satu room untuk grup</p>
              <h1>Voice, musik, dan lokasi.</h1>
              <p>Masuk dengan kode yang sama. Semua lewat internet.</p>
              <div className="feature-strip" aria-label="Fitur utama">
                <span><Icon name="users" size={18} /> Voice</span>
                <span><Icon name="music" size={18} /> Musik</span>
                <span><Icon name="map" size={18} /> Lokasi</span>
              </div>
            </div>

            <form className="join-form" onSubmit={joinRoom}>
              <div className="field">
                <label htmlFor="name">Nama panggilan</label>
                <input
                  id="name"
                  name="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Nama kamu di room"
                  autoComplete="nickname"
                  maxLength={24}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="room-code">Kode room bersama</label>
                <input
                  id="room-code"
                  name="roomCode"
                  value={roomCode}
                  onChange={(event) => setRoomCode(event.target.value.toUpperCase())}
                  placeholder="Contoh: RIDE-RAME7"
                  pattern="[A-Za-z0-9\-]{6,32}"
                  title="6 sampai 32 huruf, angka, atau tanda hubung"
                  autoCapitalize="characters"
                  autoComplete="off"
                  minLength={6}
                  maxLength={32}
                  required
                />
                <p className="field-help">Sama untuk semua. Jangan share ke publik.</p>
              </div>
              {joinError && <p className="error-message" role="alert">{joinError}</p>}
              <button className="primary-button" type="submit" disabled={joining}>
                <Icon name="users" size={20} />
                {joining ? "Sedang masuk room" : "Masuk room"}
              </button>
              <p className="safety-copy">Atur sebelum berangkat. Jangan sentuh saat motor bergerak.</p>
            </form>
          </section>
        ) : (
          <>
            <div className="room-heading">
              <div>
                <p className="section-label">Halo, {session.name}</p>
                <h1>Room aktif.</h1>
              </div>
              <button className="text-button" type="button" onClick={leaveRoom}>Keluar room</button>
            </div>

            <div className="primary-room-stack">
              <section className="voice-panel" aria-labelledby="voice-title">
                <div className="panel-heading">
                  <div>
                    <p className="section-label">Obrolan</p>
                    <h2 id="voice-title">Voice room</h2>
                  </div>
                  <span className={`voice-state ${voiceStatus}`}>{voiceStateLabel}</span>
                </div>

                <div className="participant-list" aria-live="polite">
                  <h3>Di room sekarang</h3>
                  {socketStatus === "connecting" && roomState.participants.length === 0 ? (
                    <p className="muted-copy">Memuat peserta room.</p>
                  ) : roomState.participants.length === 0 ? (
                    <p className="muted-copy">Belum ada peserta terhubung. Periksa koneksi room.</p>
                  ) : (
                    <ul>
                      {roomState.participants.map((participant) => (
                        <li key={participant.id}>
                          <span className="initial-avatar" aria-hidden="true">{participant.name.slice(0, 1).toUpperCase()}</span>
                          <span>{participant.name}</span>
                          <span className="participant-state">{participant.id === session.participantId ? "Kamu" : "Online"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <p className="voice-message" role="status">{voiceMessage}</p>
                <div ref={voiceAudioRef} hidden />
                <button
                  className="primary-button voice-button"
                  type="button"
                  disabled={voiceStatus === "disabled" || voiceStatus === "connecting"}
                  aria-pressed={voiceStatus === "connected" ? microphoneOn : undefined}
                  onClick={() => {
                    if (voiceStatus === "error" || voiceStatus === "disconnected") {
                      void refreshVoice();
                    } else {
                      void toggleMicrophone();
                    }
                  }}
                >
                  <svg className="control-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="9" y="2" width="6" height="12" rx="3" />
                    <path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4M8 22h8" />
                  </svg>
                  {voiceButtonLabel}
                </button>
                <p className="panel-footnote">Uji mic dan helmet sebelum berangkat.</p>
              </section>

              <section className="music-panel" aria-labelledby="music-title">
                <div className="panel-heading">
                  <div>
                    <p className="section-label">Dengar bersama</p>
                    <h2 id="music-title">Lagu perjalanan</h2>
                  </div>
                </div>

                <BitchordController
                  inviteUrl={roomState.links.bitchord}
                  displayName={session.name}
                  token={session.token}
                  onState={setRoomState}
                />

                <details className="local-audio-fallback">
                  <summary><Icon name="upload" size={18} /> Audio file</summary>
                  <div className="local-audio-content">
                    {roomState.track && (
                      <div className="local-audio-actions">
                        <button className="text-button" type="button" onClick={removeTrack}>Hapus lagu</button>
                      </div>
                    )}

                <audio
                  ref={audioRef}
                  preload="auto"
                  onLoadedMetadata={(event) => {
                    setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0);
                    setMusicLoading(false);
                    syncAudio();
                  }}
                  onCanPlay={() => {
                    setMusicLoading(false);
                    syncAudio();
                  }}
                  onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
                  onPause={(event) => setPosition(event.currentTarget.currentTime)}
                  onEnded={(event) => sendPlayback("end", event.currentTarget.duration)}
                  onError={() => {
                    if (roomState.track) {
                      setMusicLoading(false);
                      setMusicError("File tidak dapat diputar browser. Coba MP3 atau M4A.");
                    }
                  }}
                />

                {!roomState.track ? (
                  <div className="empty-track">
                    <h3>Belum ada lagu.</h3>
                    <p>Pilih audio dari HP untuk semua peserta.</p>
                  </div>
                ) : (
                  <div className="track-content">
                    <div className="track-title-block">
                      <h3>{roomState.track.name}</h3>
                      <p>{musicLoading ? "Mengunduh lagu ke HP ini." : needsTap ? "Browser menahan autoplay. Tekan tombol putar untuk mengikuti room." : roomState.playback.status === "playing" ? "Diputar bersama" : "Jeda bersama"}</p>
                    </div>
                    <div className="playback-controls">
                      <button
                        className="play-button"
                        type="button"
                        disabled={musicLoading || socketStatus !== "online"}
                        aria-pressed={roomState.playback.status === "playing"}
                        onClick={togglePlayback}
                      >
                        <span className="playback-glyph" aria-hidden="true">{roomState.playback.status === "playing" ? "Ⅱ" : "▶"}</span>
                        {roomState.playback.status === "playing" ? "Jeda untuk semua" : needsTap ? "Putar di HP ini" : "Putar untuk semua"}
                      </button>
                      <div className="seek-row">
                        <span>{formatTime(position)}</span>
                        <input
                          aria-label="Posisi lagu"
                          type="range"
                          min="0"
                          max={duration || 0}
                          step="0.1"
                          value={Math.min(position, duration || 0)}
                          disabled={musicLoading || !duration || socketStatus !== "online"}
                          onChange={seek}
                        />
                        <span>{formatTime(duration)}</span>
                      </div>
                    </div>
                  </div>
                )}

                {musicError && <p className="error-message" role="alert">{musicError}</p>}

                <div className="music-settings">
                  <div className="field file-field">
                    <label htmlFor="track-upload">{roomState.track ? "Ganti lagu" : "Pilih lagu"}</label>
                    <input
                      id="track-upload"
                      type="file"
                      accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/flac,audio/opus,.mp3,.m4a,.aac,.ogg,.wav,.flac,.opus"
                      disabled={uploading || socketStatus !== "online"}
                      onChange={uploadTrack}
                    />
                    <p className="field-help">{uploading ? "Sedang mengunggah lagu." : "Maksimal 30 MB per lagu."}</p>
                  </div>
                  <div className="field volume-field">
                    <label htmlFor="local-volume">Volume di HP ini</label>
                    <input
                      id="local-volume"
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      defaultValue="0.7"
                      onChange={(event) => {
                        if (audioRef.current) audioRef.current.volume = Number(event.target.value);
                      }}
                    />
                  </div>
                </div>
                <p className="panel-footnote">Posisi sama. Volume diatur per HP.</p>
                  </div>
                </details>
              </section>
            </div>

            <Suspense fallback={<section className="ride-conditions"><p className="muted-copy">Menyiapkan peta.</p></section>}>
              <LocationMapPanel mapsUrl={roomState.links.maps} token={session.token} onState={setRoomState} />
            </Suspense>
            <RoomLinks links={roomState.links} token={session.token} onState={setRoomState} />
            <Suspense fallback={<section className="ride-conditions"><p className="muted-copy">Menyiapkan cuaca.</p></section>}>
              <WeatherPanel mapsUrl={roomState.links.maps} />
            </Suspense>
            <NativeAudioPanel active={voiceStatus === "connected"} microphoneOn={microphoneOn} />

            {socketStatus === "offline" && (
              <p className="offline-banner" role="alert">Koneksi room terputus. Aplikasi mencoba tersambung kembali. Berhenti di tempat aman sebelum memeriksa HP.</p>
            )}
          </>
        )}
      </main>

      <footer>
        <p>Jangan gunakan kontrol aplikasi saat kendaraan bergerak.</p>
      </footer>
      <UpdateChecker />
    </div>
  );
}
