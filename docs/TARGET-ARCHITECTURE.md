# Target architecture

Dokumen ini mencatat arah yang diminta pada 26 Desember 2026. Deployment Coolify, APK, dan integrasi Bitchord belum dijalankan.

## Product scope

- Nama produk: `Intercom`, bukan `Intercom Berdua`.
- Voice dan presence tidak memiliki batas dua peserta di kode.
- Test browser sudah mencakup tiga peserta. Kapasitas produksi tetap harus diukur berdasarkan VPS dan koneksi.
- Domain aplikasi: `https://intercom.gravbox.art`.
- Domain signaling LiveKit: `wss://rtc.intercom.gravbox.art`.
- Domain party server Bitchord yang disarankan: `https://party.intercom.gravbox.art`.

## Coolify

Intercom akan menjadi aplikasi baru di server Coolify yang menjalankan GRAVBOX, bukan ditambahkan ke aplikasi GRAVBOX yang sudah ada.

Layanan yang dibutuhkan:

1. `intercom-app`: build React/Express dari repo ini.
2. `intercom-livekit`: LiveKit 1.14.1, satu instance.
3. `bitchord-party`: backend Bitchord dari direktori `backend/` repo resmi atau fork yang dipin ke revisi tertentu, satu instance.

Ketentuan deployment:

- Proxy Coolify mengurus HTTPS untuk aplikasi, signaling LiveKit, dan party backend.
- `docker-compose.yml` saat ini menyertakan Caddy untuk VPS standalone. Saat memakai proxy Coolify, jangan menjalankan Caddy internal tersebut untuk berebut port 80/443.
- LiveKit tetap membutuhkan `7881/TCP` dan `7882/UDP` yang dapat diakses langsung oleh client.
- LiveKit HTTP `7880`, aplikasi Node `3000`, dan party backend `8000` tidak perlu dibuka langsung ke internet jika proxy meneruskan HTTP/WebSocket.
- Party backend Bitchord tidak memakai database. Semua party berada di memori dan hilang saat restart. Jalankan satu replica.
- Environment party yang perlu disiapkan: `JAM_PUBLIC_ORIGIN=https://party.intercom.gravbox.art` dan `JAM_TRUST_PROXY=true`. `JAM_ALLOWED_ORIGINS` hanya perlu diisi untuk origin browser yang memang dipakai.

## Bitchord workflow

Gunakan Bitchord sebagai client musik eksternal, bukan sebagai iframe atau widget.

1. Semua peserta memasang Bitchord versi Android atau client desktop/web yang mendukung Listen Together.
2. Host mengatur custom server Bitchord ke `https://party.intercom.gravbox.art`. Link undangan custom server juga membawa alamat server saat membuka aplikasi.
3. Host membuat party di Bitchord dan membagikan URL seperti `https://party.intercom.gravbox.art/invite/ABC123`.
4. Peserta lain membuka URL, masuk ke party lewat Bitchord, lalu memutar stream lagu di perangkat masing-masing.
5. Host dapat mengaktifkan host-only control jika hanya host yang boleh mengatur playback.

Integrasi Intercom yang sudah diimplementasikan:

- Room state memiliki `links.bitchord` dan `links.maps`.
- Host menempel link party yang dibuat di Bitchord melalui form `Link party Bitchord`.
- Semua peserta menerima link lewat state room dan membukanya lewat `Buka party musik`.
- Link Maps dapat ditempel atau dibuat sebagai snapshot lokasi saat ini melalui geolocation. Ini bukan live tracking.
- Saat dibuka dari APK, external link diteruskan melalui Capacitor Browser.
- Jangan membuat party lewat akun palsu dari backend Intercom. Token party bersifat per-device dan host tetap perlu menjadi anggota melalui client Bitchord.
- Pertahankan pemutar musik bawaan Intercom sebagai fallback sampai alur Bitchord terbukti pada perangkat nyata.

Batas yang terverifikasi dari dokumentasi resmi:

- Default party adalah lima device. UI/server saat ini mendukung pengaturan dua sampai sepuluh device.
- Listen Together memerlukan sign-in YouTube Music/Google pada client.
- Server menyinkronkan metadata, queue, dan posisi playback. Server tidak mengalirkan audio.
- Setiap device menyelesaikan stream dan kualitas audionya sendiri. Sinkronisasi bukan jaminan sample-accurate karena buffering dan latency perangkat tetap berbeda.
- Tidak ditemukan client iOS resmi.
- Tidak ditemukan embed widget atau JavaScript SDK publik. REST/WebSocket tersedia, tetapi integrasi langsung berarti harus membangun player dan resolver musik sendiri.
- Kode enam karakter dan invite link adalah kredensial masuk. Bagikan hanya ke peserta yang dipercaya.
- Backend dan client Bitchord menggunakan GPLv3. Deep link tanpa menyalin source adalah opsi integrasi paling sederhana.

Sumber resmi:

- https://github.com/TeamBitChord/BitChord/blob/main/backend/README.md
- https://github.com/TeamBitChord/BitChord/blob/main/app/src/main/java/com/music/bitchord/data/listentogether/JamInviteLink.kt
- https://github.com/TeamBitChord/BitChord/blob/main/backend/main.go
- https://github.com/TeamBitChord/BitChord-PC

## Android APK

Targetnya adalah APK Android setelah web deployment stabil. Capacitor menjadi kandidat utama karena aplikasi memerlukan microphone, audio background, dan deep link.

Yang perlu dikerjakan saat fase APK:

- Pisahkan base URL API/WebSocket dari origin web agar build native selalu menuju `intercom.gravbox.art`.
- Konfigurasikan permission microphone dan foreground service sesuai kebutuhan Android.
- Uji audio route Bluetooth, screen lock, app switch, dan voice saat Bitchord berada di foreground.
- Buka party link melalui intent/Browser plugin agar dapat diteruskan ke aplikasi Bitchord.
- Jangan menganggap APK WebView polos cukup. Voice browser yang dibuka lalu ditinggal ke aplikasi musik dapat berubah perilaku karena lifecycle dan kebijakan background OS.

Urutan yang disarankan:

1. Deploy Intercom dan LiveKit melalui Coolify.
2. Deploy party backend Bitchord sebagai service terpisah.
3. Uji party link resmi di HP Android tanpa mengubah Intercom.
4. Tambahkan penyimpanan party link di room Intercom.
5. Uji voice Intercom dan musik Bitchord bersamaan pada HP serta helmet nyata.
6. Bungkus Intercom menjadi APK setelah perilaku web dan audio background terbukti.
