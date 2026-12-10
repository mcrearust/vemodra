# Vemodra v1.2.1 — Playback Fix

Perbaikan bug playback yang dilaporkan di v1.2.0. Masih 100% on-device,
tanpa VPS/backend (search, metadata, stream tetap lewat NewPipeExtractor lokal
dan CDN YouTube).

## Yang diperbaiki

- **Tidak ada lagi kedip "Dijeda" saat mulai lagu** — track baru dianggap
  "playing" selama fase buffering awal, jadi ikon play/pause dan label status
  tidak berkedip.
- **Bar detik jalan di mini player** — progres sekarang di-push setiap 250 ms
  ke semua subscriber, bukan hanya saat layar Now Playing terbuka.
- **Lagu tidak berhenti di tengah** — kalau stream terputus sebelum durasi
  metadata (`STATE_ENDED` prematur) atau engine mengirim error, app sekarang
  mendeteksinya sebagai kegagalan stream, bukan "lagu selesai".
- **Lagu yang gagal bisa diputar lagi** — URL stream yang mati di-invalidate
  dari cache JS + native, cache media untuk URL itu dihapus, lalu dicoba ulang
  sekali dengan URL baru. Tap play manual juga memaksa resolve ulang.
- **Cache media lama dibersihkan** — pindah ke `vemodra_media3_cache_v2`;
  cache v1.2.0 yang mungkin berisi potongan stream rusak dihapus saat start.

## Detail teknis

- `src/store/usePlayerStore.ts` — status buffering awal = playing; progress
  tick selalu dikirim; retry-once + invalidasi URL saat playback error.
- `src/services/audio/streamResolver.ts` — `invalidateStreamUrl()` dan opsi
  `force` untuk resolve ulang.
- `src/services/audio/playerManager.ts` — meneruskan error/ended-early dari
  native ke store.
- `VemodraAudioEngine.kt` — deteksi ended prematur, hapus resource cache yang
  gagal, cache dir v2.
- `VemodraStreamResolver.kt` / `VemodraStreamModule.kt` — `invalidate()`.

## Versi

- versionName: `1.2.1`
- versionCode: `4`
- APK: arm64-v8a, ditandatangani dengan keystore yang sama seperti v1.2.0
  (bisa update langsung tanpa uninstall).

SHA-256 APK:

```
b3480421e70e09e012e21ea5e8c9f8478bbcd779f9e6296d7ba1ed64eb09fb68  Vemodra-v1.2.1.apk
```
