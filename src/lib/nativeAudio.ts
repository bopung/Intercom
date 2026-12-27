import { Capacitor, registerPlugin } from "@capacitor/core";

export type NativeAudioState = {
  speaker: boolean;
  background: boolean;
  batteryOptimizationIgnored: boolean;
  voiceLevel: number;
  musicLevel: number;
};

type IntercomAudioPlugin = {
  startCall(): Promise<NativeAudioState>;
  stopCall(): Promise<NativeAudioState>;
  setSpeaker(options: { enabled: boolean }): Promise<NativeAudioState>;
  setVolume(options: { channel: "voice" | "music"; level: number }): Promise<NativeAudioState>;
  getState(): Promise<NativeAudioState>;
  openBackgroundSettings(): Promise<NativeAudioState>;
};

const plugin = registerPlugin<IntercomAudioPlugin>("IntercomAudio");

export function nativeAudioAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

export async function startNativeCall(): Promise<NativeAudioState> {
  return plugin.startCall();
}

export async function stopNativeCall(): Promise<NativeAudioState> {
  return plugin.stopCall();
}

export async function setNativeSpeaker(enabled: boolean): Promise<NativeAudioState> {
  return plugin.setSpeaker({ enabled });
}

export async function setNativeVolume(channel: "voice" | "music", level: number): Promise<NativeAudioState> {
  return plugin.setVolume({ channel, level });
}

export async function openNativeBackgroundSettings(): Promise<NativeAudioState> {
  return plugin.openBackgroundSettings();
}

export async function getNativeAudioState(): Promise<NativeAudioState> {
  return plugin.getState();
}
