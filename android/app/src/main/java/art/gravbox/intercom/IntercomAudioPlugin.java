package art.gravbox.intercom;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "IntercomAudio")
public class IntercomAudioPlugin extends Plugin {
    private AudioManager audioManager;
    private boolean speaker;
    private boolean callActive;
    private boolean serviceActive;
    private int previousAudioMode = AudioManager.MODE_NORMAL;
    private boolean previousSpeaker;

    @Override
    public void load() {
        audioManager = (AudioManager) getContext().getSystemService(AudioManager.class);
        speaker = audioManager.isSpeakerphoneOn();
    }

    @PluginMethod
    public void startCall(PluginCall call) {
        if (callActive && serviceActive) {
            call.resolve(state());
            return;
        }
        boolean wasActive = callActive;
        try {
            if (!callActive) {
                previousAudioMode = audioManager.getMode();
                previousSpeaker = audioManager.isSpeakerphoneOn();
            }
            audioManager.setMode(AudioManager.MODE_IN_COMMUNICATION);
            audioManager.setSpeakerphoneOn(speaker);
            Intent intent = new Intent(getContext(), IntercomCallService.class);
            if (Build.VERSION.SDK_INT < 23 || getContext().checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                if (Build.VERSION.SDK_INT >= 26) {
                    getContext().startForegroundService(intent);
                } else {
                    getContext().startService(intent);
                }
                serviceActive = true;
            } else {
                serviceActive = false;
            }
            callActive = true;
            call.resolve(state());
        } catch (RuntimeException error) {
            getContext().stopService(new Intent(getContext(), IntercomCallService.class));
            serviceActive = false;
            if (!wasActive) {
                callActive = false;
                audioManager.setSpeakerphoneOn(previousSpeaker);
                audioManager.setMode(previousAudioMode);
            }
            call.reject("Background call tidak dapat dimulai. Buka Intercom di layar lalu coba lagi.", error);
        }
    }

    @PluginMethod
    public void stopCall(PluginCall call) {
        getContext().stopService(new Intent(getContext(), IntercomCallService.class));
        serviceActive = false;
        if (callActive) {
            audioManager.setSpeakerphoneOn(previousSpeaker);
            audioManager.setMode(previousAudioMode);
            callActive = false;
        }
        call.resolve(state());
    }

    @PluginMethod
    public void setSpeaker(PluginCall call) {
        speaker = call.getBoolean("enabled", false);
        audioManager.setMode(AudioManager.MODE_IN_COMMUNICATION);
        audioManager.setSpeakerphoneOn(speaker);
        call.resolve(state());
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        String channel = call.getString("channel", "music");
        Float level = call.getFloat("level", 1.0f);
        int stream = "voice".equals(channel) ? AudioManager.STREAM_VOICE_CALL : AudioManager.STREAM_MUSIC;
        float normalized = Math.max(0.0f, Math.min(1.0f, level));
        int maximum = audioManager.getStreamMaxVolume(stream);
        int volume = Math.round(normalized * maximum);
        audioManager.setStreamVolume(stream, volume, 0);
        call.resolve(state());
    }

    @PluginMethod
    public void openBackgroundSettings(PluginCall call) {
        try {
            PowerManager powerManager = (PowerManager) getContext().getSystemService(PowerManager.class);
            Intent intent;
            if (Build.VERSION.SDK_INT >= 23 && !powerManager.isIgnoringBatteryOptimizations(getContext().getPackageName())) {
                intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(state());
        } catch (RuntimeException error) {
            call.reject("Pengaturan background tidak dapat dibuka pada perangkat ini.", error);
        }
    }

    @PluginMethod
    public void getState(PluginCall call) {
        speaker = audioManager.isSpeakerphoneOn();
        call.resolve(state());
    }

    private JSObject state() {
        JSObject result = new JSObject();
        result.put("speaker", audioManager.isSpeakerphoneOn());
        result.put("background", serviceActive);
        result.put("batteryOptimizationIgnored", batteryOptimizationIgnored());
        result.put("voiceLevel", level(AudioManager.STREAM_VOICE_CALL));
        result.put("musicLevel", level(AudioManager.STREAM_MUSIC));
        return result;
    }

    private double level(int stream) {
        int maximum = audioManager.getStreamMaxVolume(stream);
        if (maximum == 0) return 0;
        return (double) audioManager.getStreamVolume(stream) / maximum;
    }

    private boolean batteryOptimizationIgnored() {
        if (Build.VERSION.SDK_INT < 23) return true;
        PowerManager powerManager = (PowerManager) getContext().getSystemService(PowerManager.class);
        return powerManager.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    @Override
    protected void handleOnDestroy() {
        serviceActive = false;
        if (callActive) {
            audioManager.setSpeakerphoneOn(previousSpeaker);
            audioManager.setMode(previousAudioMode);
            callActive = false;
        }
        super.handleOnDestroy();
    }
}
