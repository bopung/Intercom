import { useEffect, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Icon } from "./Icon";
import {
  getNativeAudioState,
  nativeAudioAvailable,
  openNativeBackgroundSettings,
  setNativeSpeaker,
  setNativeVolume,
  startNativeCall,
  stopNativeCall,
  type NativeAudioState,
} from "../lib/nativeAudio";

export function NativeAudioPanel({ active, microphoneOn }: { active: boolean; microphoneOn: boolean }) {
  const [state, setState] = useState<NativeAudioState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const native = nativeAudioAvailable();

  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    setBusy(true);
    setError("");
    const sync = async () => {
      try {
        if (active) await startNativeCall();
        else await stopNativeCall();
        const next = await getNativeAudioState();
        if (!cancelled) setState(next);
      } catch {
        if (!cancelled) {
          setError("Audio native tidak dapat disiapkan. Buka aplikasi saat layar aktif lalu coba lagi.");
          try {
            setState(await getNativeAudioState());
          } catch {
            setState(null);
          }
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    };
    void sync();
    return () => {
      cancelled = true;
    };
  }, [active, microphoneOn, native]);

  useEffect(() => () => {
    if (native) void stopNativeCall().catch(() => undefined);
  }, [native]);

  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    const listener = CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (!isActive || cancelled) return;
      void getNativeAudioState().then((next) => {
        if (!cancelled) setState(next);
      }).catch(() => undefined);
    });
    return () => {
      cancelled = true;
      void listener.then((handle) => handle.remove());
    };
  }, [native]);

  if (!native) return null;

  async function toggleSpeaker() {
    if (!state) return;
    setBusy(true);
    setError("");
    try {
      setState(await setNativeSpeaker(!state.speaker));
    } catch {
      setError("Loudspeaker tidak dapat diubah pada perangkat ini.");
    } finally {
      setBusy(false);
    }
  }

  async function openBackground() {
    setBusy(true);
    setError("");
    try {
      await openNativeBackgroundSettings();
      setState(await getNativeAudioState());
    } catch {
      setError("Pengaturan background tidak dapat dibuka pada perangkat ini.");
    } finally {
      setBusy(false);
    }
  }

  async function adjust(channel: "voice" | "music", level: number) {
    setError("");
    try {
      setState(await setNativeVolume(channel, level));
    } catch {
      setError("Mixer tidak dapat mengubah volume perangkat.");
    }
  }

  return (
    <section className="native-audio-panel" aria-labelledby="native-audio-title">
      <div className="native-audio-heading">
        <Icon name="speaker" size={19} />
        <h2 id="native-audio-title">Audio perangkat</h2>
        {active && state?.background && <span className="background-label">Background aktif</span>}
      </div>
      {busy && !state && <p className="muted-copy">Menyiapkan audio perangkat.</p>}
      {active && state && !state.background && <p className="muted-copy">Aktifkan izin mikrofon agar call dapat berjalan di background.</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {state && (
        <>
          <button
            className={state.batteryOptimizationIgnored ? "secondary-control active background-settings-button" : "secondary-control background-settings-button"}
            type="button"
            disabled={busy || state.batteryOptimizationIgnored}
            onClick={() => void openBackground()}
          >
            <Icon name="check" size={18} />
            {state.batteryOptimizationIgnored ? "Background diizinkan" : "Izinkan background"}
          </button>
          <div className="native-audio-controls">
          <button
            className={state.speaker ? "secondary-control active" : "secondary-control"}
            type="button"
            aria-pressed={state.speaker}
            disabled={!active || busy}
            onClick={toggleSpeaker}
          >
            <Icon name="speaker" size={18} />
            {state.speaker ? "Loudspeaker aktif" : "Aktifkan loudspeaker"}
          </button>
          <div className="mixer-control">
            <label htmlFor="native-voice-level">Voice</label>
            <input
              id="native-voice-level"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={state.voiceLevel}
              onChange={(event) => void adjust("voice", Number(event.target.value))}
            />
          </div>
          <div className="mixer-control">
            <label htmlFor="native-music-level">Musik/Bitchord</label>
            <input
              id="native-music-level"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={state.musicLevel}
              onChange={(event) => void adjust("music", Number(event.target.value))}
            />
          </div>
          </div>
        </>
      )}
    </section>
  );
}
