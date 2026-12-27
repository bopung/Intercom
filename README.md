# Intercom

MVP web app untuk voice room dan lagu sinkron bagi beberapa pengendara. Koneksi memakai internet, sehingga jarak tidak dibatasi Bluetooth. Aplikasi tetap bergantung pada kualitas sinyal masing-masing HP. Tidak ada batas dua peserta di kode, tetapi kapasitas praktis tetap bergantung pada VPS dan koneksi.

Arah visual: iOS-style mobility UI yang terang, tactile, dan mudah digunakan sesuai arahan owner pada 27 Desember 2026. Lihat `DESIGN.md` untuk design system dan alasannya.

Target domain, Coolify, APK Android, dan integrasi Bitchord didokumentasikan di `docs/TARGET-ARCHITECTURE.md`.

## Yang sudah berfungsi

- Masuk ke room yang sama dengan nama dan kode bersama.
- Voice room multi-peserta melalui LiveKit, termasuk mute dan reconnect.
- Daftar peserta yang tersambung secara real time.
- Upload satu file audio per room dan unduh ke HP masing-masing.
- Play, pause, dan seek yang disinkronkan lewat server.
- Volume lokal untuk setiap HP.
- Party link Bitchord yang dapat disimpan dan dibuka semua peserta.
- Link Google Maps bersama, termasuk snapshot lokasi saat ini lewat geolocation.
- Reconnect WebSocket otomatis dan penanganan autoplay browser.
- Layout keyboard-accessible dan mobile dengan target sentuh minimal 44px.

## Stack

- React 19, TypeScript, dan Vite.
- Express 5 dan WebSocket untuk sesi serta playback.
- LiveKit untuk voice WebRTC.
- Multer dan volume lokal untuk file audio.
- Docker Compose dengan Caddy untuk HTTPS dan WSS.

## Jalankan lokal

Butuh Node.js 20.19+ atau 22.12+.

```bash
npm ci
npm run dev
```

Buka `http://localhost:5173` di beberapa browser atau perangkat. Tanpa konfigurasi LiveKit, room dan musik tetap bisa dicoba, tetapi voice berstatus belum dikonfigurasi.

Mode produksi lokal:

```bash
npm run build
npm start
```

Buka `http://localhost:3000`.

## Voice lokal tanpa Docker

Install binary LiveKit, lalu buat file environment:

```bash
cp .env.example .env
```

Isi `LIVEKIT_API_KEY` dan `LIVEKIT_API_SECRET` dengan nilai sendiri. Jalankan LiveKit dengan pasangan key yang sama:

```bash
livekit-server --dev --keys 'devkey: devsecretdevsecretdevsecretdevsecret'
```

Untuk contoh di atas, isi `.env` lokal dengan:

```dotenv
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=devsecretdevsecretdevsecretdevsecret
LIVEKIT_PUBLIC_URL=ws://localhost:7880
```

Key tersebut hanya untuk pengembangan lokal. Jangan dipakai di server publik.

## Deploy ke Coolify

Gunakan build pack **Docker Compose** dan pilih `/docker-compose.coolify.yml`. File ini tidak menyertakan Caddy karena HTTPS dan WSS ditangani proxy Coolify. Service `app` memakai port internal `3000`, sedangkan LiveKit memakai `7880` untuk signaling serta `7881/TCP` dan `7882/UDP` untuk media.

Isi `LIVEKIT_API_KEY` dan `LIVEKIT_API_SECRET` dengan secret acak melalui Environment Variables Coolify. Domain yang dipakai:

- `app`: `https://intercom.gravbox.art`
- `livekit`: `https://rtc.intercom.gravbox.art`

Jangan menambahkan replica LiveKit tanpa arsitektur distributed. Backend party Bitchord dipasang sebagai aplikasi terpisah sesuai `docs/TARGET-ARCHITECTURE.md`.

## Deploy ke VPS

### Prasyarat

- Docker Engine dan Docker Compose v2.
- Dua DNS A record yang mengarah ke IP publik VPS, yaitu `intercom.gravbox.art` dan `rtc.intercom.gravbox.art`.
- Firewall VPS dan cloud firewall membuka port berikut:
  - `80/TCP` untuk validasi dan redirect HTTPS.
  - `443/TCP` untuk aplikasi dan signaling WSS.
  - `443/UDP` untuk HTTP/3 Caddy, opsional tetapi dibiarkan konsisten di Compose.
  - `7881/TCP` untuk fallback media WebRTC.
  - `7882/UDP` untuk media WebRTC utama.

Jangan membuka port aplikasi `3000` atau HTTP LiveKit `7880` ke internet. Keduanya hanya tersedia di jaringan internal Compose dan dilewatkan melalui Caddy.

### Konfigurasi

```bash
cp .env.example .env
openssl rand -hex 16
openssl rand -hex 32
```

Edit `.env`:

- `APP_DOMAIN`: domain aplikasi.
- `LIVEKIT_DOMAIN`: domain signaling LiveKit.
- `LIVEKIT_API_KEY`: hasil random pertama.
- `LIVEKIT_API_SECRET`: hasil random kedua.

Compose menurunkan `LIVEKIT_PUBLIC_URL`, `ALLOWED_ORIGINS`, dan `TRUST_PROXY` dari domain tersebut. Konfigurasi LiveKit dikirim lewat `LIVEKIT_CONFIG`, termasuk key yang sama dengan backend.

### Menjalankan

```bash
docker compose config
docker compose up -d --build
docker compose ps
docker compose logs -f app livekit caddy
```

Caddy akan meminta sertifikat TLS setelah DNS aktif. Buka domain aplikasi dari HP masing-masing, izinkan mikrofon, lalu masuk dengan kode room yang sama.

Compose ini sengaja minimal untuk satu server dan tidak memakai Redis atau TURN embedded. Tanpa TURN, koneksi di firewall yang sangat ketat bisa gagal meski ICE/TCP tersedia. Untuk kebutuhan konektivitas yang lebih luas, LiveKit menyediakan generator deployment resmi dengan Caddy, Redis, dan TURN:

```bash
docker pull livekit/generate
docker run --rm -it -v "$PWD:/output" livekit/generate
```

Referensi resmi:

- https://docs.livekit.io/transport/self-hosting/vm/
- https://docs.livekit.io/transport/self-hosting/ports-firewall/
- https://docs.livekit.io/transport/self-hosting/deployment/
- https://github.com/livekit/livekit/releases/tag/v1.14.1

Update setelah perubahan source:

```bash
docker compose up -d --build app
```

Backup file audio ada di volume `app-data`. Volume Caddy menyimpan sertifikat dan tidak boleh dihapus saat update biasa.

## Arsitektur sinkronisasi

Server menyimpan status dasar berupa posisi, waktu perubahan, status play/pause, dan nomor revisi. Setiap perubahan playback disertai `serverNow`. Client menghitung posisi saat ini dari jam server, lalu mengoreksi audio jika drift melebihi 650ms.

File lagu diunggah sekali ke server dan diunduh melalui endpoint yang membutuhkan sesi room. Browser memutar file lokal melalui object URL. Server tidak mengirim musik ke voice track LiveKit, sehingga noise suppression mikrofon tidak ikut memroses lagu.

LiveKit memakai `LIVEKIT_PUBLIC_URL` di browser, sedangkan backend hanya membuat access token menggunakan API key dan secret. Backend tidak perlu membuka koneksi keluar ke LiveKit untuk membuat token.

## Batas MVP

- Ini web app, belum APK Android native. Bisa dibungkus Capacitor pada tahap berikutnya jika diperlukan.
- Sesi, peserta, metadata lagu, dan playback disimpan di memori. Restart backend mengharuskan masuk room dan upload lagu lagi.
- Satu room menyimpan satu lagu, belum ada antrean playlist.
- Belum ada push-to-talk atau indikator siapa yang sedang bicara.
- Musik diunduh penuh ke setiap HP, bukan progressive streaming.
- Perilaku audio Bluetooth, kualitas mic helmet, dan autoplay iOS tetap harus diuji dengan perangkat kalian.
- Tidak ada akun pengguna. Kode room adalah kredensial bersama, jadi gunakan kode yang panjang dan rahasia.
- Jangan mengoperasikan aplikasi saat motor bergerak. Atur sebelum berangkat dan jaga suara sekitar tetap terdengar.

## Android APK

Shell Android memakai Capacitor 9 dengan package ID `art.gravbox.intercom`. **Download APK test:** https://github.com/bopung/Intercom/releases/download/v0.1.0/intercom-v0.1.0-debug.apk

Build debug ini memuat `https://intercom.gravbox.art` melalui `server.url` Capacitor. Opsi tersebut didokumentasikan Capacitor untuk live reload, bukan packaging production final, jadi APK ini harus diperlakukan sebagai build test.

```bash
npm run android:build
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`.

Install ke device/emulator yang sudah terhubung:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Manifest meminta `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, dan izin lokasi untuk Google Maps. Capacitor menangani runtime permission WebView hanya untuk trusted origin. Logo custom Intercom dipakai pada web, favicon, launcher, dan splash Android.

Belum ada native foreground service untuk microphone. Screen lock, app switch, Bluetooth routing, dan penggunaan bersama Bitchord tetap wajib dites pada HP fisik.

## Test

```bash
npm run typecheck
npm test
npm run test:e2e
```

Test voice nyata membutuhkan LiveKit lokal pada port 7880:

```bash
livekit-server --dev --keys 'devkey: devsecretdevsecretdevsecretdevsecret'
```

Di terminal lain:

```bash
LIVEKIT_E2E=1 npx playwright test e2e/voice.spec.ts
```

Test tersebut memakai mikrofon palsu Chromium dan memeriksa audio track remote benar-benar diterima oleh browser lain. Test aplikasi utama juga mencakup tiga peserta dalam satu room. Keduanya bukan pengganti test helmet dan HP fisik.
