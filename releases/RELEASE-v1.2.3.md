# Vemodra v1.2.3 — Fix Media Notification

Perbaikan lanjutan setelah v1.2.2: media player notification tetap tidak muncul
karena `MediaSession` tidak pernah didaftarkan ke `MediaSessionService`.

## Akar masalah

`MediaSessionService` hanya memantau sesi yang:

- dikembalikan dari `onGetSession()` saat ada `MediaController` yang bind, atau
- didaftarkan eksplisit lewat `addSession()`.

App ini mengontrol ExoPlayer langsung dari native bridge dan **tidak pernah**
membuat `MediaController`, jadi `MediaNotificationManager` tidak pernah tahu ada
sesi yang harus dinotifikasi. Akibatnya tidak ada notifikasi, walaupun service
sudah berjalan dan musik berbunyi.

## Perbaikan

- `VemodraMediaService.onCreate()` sekarang memanggil `addSession(mediaSession)`
  setelah sesi dibuat. Dengan begitu Media3 langsung memantau player dan
  menampilkan notifikasi saat playback dimulai.
- Service tetap di-start ulang di setiap `playTrack()` dan `resume()`.
- Swipe dari Recents tetap menghentikan playback dan menghapus notifikasi.

## Versi

- versionName: `1.2.3`
- versionCode: `6`
- APK: arm64-v8a, ditandatangani dengan keystore yang sama seperti versi
  sebelumnya (bisa update langsung tanpa uninstall).

SHA-256 APK:

```
a415c780d09d2d420e6b292fa6ccf92bdc0207bc9d9b25c6e5fbffad0fff9903  Vemodra-v1.2.3.apk
```
