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

Status: belum divalidasi sebagai deployment selesai. Browser admin Coolify mengalami timeout saat cleanup domain dan deployment lanjutan. Jangan menganggap party backend live sebelum `/healthz` lolos dengan sertifikat valid.

## Auto-deploy

Secret webhook GitHub sudah dibuat di Coolify, tetapi penambahan webhook ke repository GitHub tertahan konfirmasi keamanan akun GitHub. Sampai webhook terpasang dan delivery pertamanya sukses, gunakan tombol Deploy di Coolify untuk commit baru.

## Secrets

LiveKit credentials dibuat secara lokal, dimasukkan melalui Environment Variables Coolify, dan tidak disimpan di repository. File temporary lokal dihapus setelah penggunaan.
