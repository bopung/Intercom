import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { rainAlertTime, type RainAlert } from "./weather";

const rainNotificationId = 42001;

export function rainNotificationBody(alert: RainAlert): string {
  return `Peluang hujan ${alert.probability}% sekitar ${rainAlertTime(alert.time)}. Siapkan jas hujan dan periksa kondisi sebelum berangkat.`;
}

export async function scheduleRainNotification(alert: RainAlert | null): Promise<"scheduled" | "web" | "empty"> {
  if (Capacitor.isNativePlatform()) {
    const permission = await LocalNotifications.requestPermissions();
    if (permission.display !== "granted") {
      throw new Error("Izin notifikasi belum diberikan. Aktifkan dari pengaturan perangkat.");
    }
    await LocalNotifications.cancel({ notifications: [{ id: rainNotificationId }] });
    if (!alert) return "empty";
    const at = new Date(alert.time);
    if (at.getTime() <= Date.now()) return "empty";
    await LocalNotifications.schedule({
      notifications: [{
        id: rainNotificationId,
        title: "Potensi hujan dalam perjalanan",
        body: rainNotificationBody(alert),
        schedule: { at },
        smallIcon: "ic_launcher",
      }],
    });
    return "scheduled";
  }

  if (!alert) return "empty";
  if (!("Notification" in window)) {
    throw new Error("Browser ini tidak mendukung notifikasi. Gunakan APK Android untuk alert terjadwal.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Izin notifikasi belum diberikan oleh browser.");
  }
  return "web";
}
