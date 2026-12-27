# Production deployment record

Tanggal validasi: 27 Desember 2026.

## Intercom

- Repository: https://github.com/bopung/Intercom
- Coolify application UUID: `p6u24bfecydjnkdzij2yt0bg`
- Compose: `/docker-compose.coolify.yml`
- Commit deployment pertama: `c65ba44f52ab85a0d9be5c93b3884c324f62358b`
- App: https://intercom.gravbox.art
- LiveKit signaling: https://rtc.intercom.gravbox.art
- Persistent app data: named volume `app-data` pada `/data`.

DNS untuk `intercom`, `rtc.intercom`, dan `party.intercom` di bawah `gravbox.art` mengarah ke `217.216.111.96`. Record authoritative Rumahweb sudah diverifikasi.

Hasil validasi production:

- `GET https://intercom.gravbox.art/api/health` mengembalikan `{"ok":true,"voiceConfigured":true}`.
- `https://rtc.intercom.gravbox.art/` merespons HTTP 200.
- Dua browser Chromium terpisah berhasil membuat/masuk room dengan kode yang sama.
- Presence peserta lain muncul di kedua browser.
- Mikrofon fake Chromium dipublish melalui LiveKit production.
- Remote WebRTC audio diterima di kedua browser.
- Tidak ada browser console error pada skenario tersebut.
- Session test dihapus melalui tombol Keluar room.

## Bitchord party backend

Resource Coolify terpisah sudah dibuat:

- Coolify application UUID: `k6ipym16fspqteh4ki37d1tr`
- Source: https://github.com/TeamBitChord/BitChord
- Base directory: `/backend`
- Port: `8000`
- Build command: `go build -o server .`
- Start command: `./server`
- Healthcheck: HTTP `localhost:8000/healthz`, expected 200.
- `JAM_PUBLIC_ORIGIN=https://party.intercom.gravbox.art`
- `JAM_TRUST_PROXY=true`

- Build/start command dan healthcheck tersebut sudah digunakan pada deployment commit `7709344e7a1210945693155a7d61649e04b7bb0e`.

Status: production selesai dan tervalidasi.

- `/healthz` mengembalikan `ok:true` dengan server timestamp.
- `/api/time` mengembalikan server timestamp.
- Create party, join dari device test kedua, invite landing dengan deep link server custom, dan leave cleanup semuanya PASS.
- Healthcheck diaktifkan ke `/healthz`, interval 30 detik.
- Rolling update selesai dan container baru berstatus healthy.
- Test memakai identitas test sementara dan sudah dibersihkan. Penggunaan lewat APK Bitchord dengan sign-in YouTube Music/Google tetap perlu dicoba di HP nyata.

## Android test APK

- Download: https://github.com/bopung/Intercom/releases/download/v0.1.0/intercom-v0.1.0-debug.apk
- Package: `art.gravbox.intercom`, versionName `0.1.0`, versionCode `1`.
- SHA-256: `01b49a68899fbaa58457f7afd8068ff958e51e6c0009a0ca89b59bd56ee6b99b`.
- Build source commit: `cb2f2cb` dan tag `v0.1.0`.
- Install dan reinstall via ADB pada emulator Android 35 berhasil.
- Remote production app berhasil dimuat setelah DNS emulator diperbaiki secara lokal.
- Runtime permission microphone Android muncul dan dapat diberikan.
- Android Test dan Desktop Test berada dalam production room yang sama.
- Remote audio dari microphone Android diterima oleh desktop melalui LiveKit production.
- URL download publik diunduh ulang dan hash-nya cocok dengan APK yang diuji.
- Icon masih placeholder Capacitor. APK adalah pre-release debug/test, bukan signed production build.
- Foreground service microphone untuk background/screen lock belum diimplementasikan.

## Auto-deploy

Secret webhook GitHub sudah dibuat di Coolify, tetapi penambahan webhook ke repository GitHub tertahan konfirmasi keamanan akun GitHub. Sampai webhook terpasang dan delivery pertamanya sukses, gunakan tombol Deploy di Coolify untuk commit baru.

## Secrets

LiveKit credentials dibuat secara lokal, dimasukkan melalui Environment Variables Coolify, dan tidak disimpan di repository. File temporary lokal dihapus setelah penggunaan.
