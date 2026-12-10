# Vemodra v1.2.2 — Media Notification & Background Playback

Perbaikan notifikasi media player dan pemutaran latar belakang. Masih 100%
on-device, tanpa VPS/backend.

## Yang diperbaiki

- **Notifikasi media player kembali muncul** — `VemodraMediaService` sekarang
  selalu di-start ulang setiap kali playback dimulai/di-resume, bukan hanya
  sekali per proses. Sebelumnya, kalau service sempat dihentikan sistem,
  notifikasi tidak pernah muncul lagi sampai app di-restart total.
- **Musik tetap jalan saat app di latar belakang** — playback ditangani
  `MediaSessionService` + ExoPlayer native, jadi tetap berbunyi saat user pindah
  ke app lain. Notifikasi menampilkan judul, artis, artwork, serta tombol
  play/pause, next, dan previous.
- **Kontrol dari notifikasi / lockscreen / Bluetooth** — tombol play/pause
  langsung mengontrol ExoPlayer; next/previous diteruskan ke queue JS.
- **Swipe app dari Recents = stop total** — `VemodraTaskCleanupService` dan
  `VemodraMediaService.onTaskRemoved()` menghentikan playback, melepas
  foreground state, dan menghapus notifikasi supaya tidak stuck di shade.
- **Izin notifikasi Android 13+** — prompt `POST_NOTIFICATIONS` diminta saat
  play pertama; kalau request gagal karena belum ada activity, app mencoba lagi
  di play berikutnya (tidak terkunci selamanya).

## Detail teknis

- `VemodraAudioEngine.kt` — `ensureMediaServiceStarted()` dipanggil di
  `playTrack()` dan `resume()`; flag sekali-jalan dihapus.
- `VemodraMediaService.kt` — `onTaskRemoved()` membersihkan player, foreground
  state, dan notifikasi; `onDestroy()` melepas MediaSession dan foreground.
- `VemodraTaskCleanupService.kt` — tetap menjadi jalur cleanup saat task
  dihapus dari Recents.
- `playerManager.ts` — retry izin notifikasi kalau request sebelumnya gagal.
- `AndroidManifest.xml` — service `VemodraMediaService` sudah terdaftar dengan
  `foregroundServiceType="mediaPlayback"` dan permission
  `FOREGROUND_SERVICE_MEDIA_PLAYBACK`.

## Versi

- versionName: `1.2.2`
- versionCode: `5`
- APK: arm64-v8a, ditandatangani dengan keystore yang sama seperti versi
  sebelumnya (bisa update langsung tanpa uninstall).

SHA-256 APK:

```
69f157d161cd6161ef17024c57420668c4dd1a25d95e5d84c4ba0f59fb71a58a  Vemodra-v1.2.2.apk
```
