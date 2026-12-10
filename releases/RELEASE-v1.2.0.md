# Vemodra v1.2.0 — Full On-Device Release

Rilis ini menghapus ketergantungan ke VPS/backend. Semua pencarian, metadata,
dan streaming audio sekarang berjalan langsung di HP (model yang sama dengan
Metrolist/BitChord).

## Yang berubah

- **Search on-device** — `/api/search` diganti NewPipeExtractor native
  (`VemodraCatalogResolver.kt`): lagu, album, dan artis.
- **Album & artist on-device** — `/api/album` dan `/api/artist` diganti
  extractor playlist/channel lokal.
- **Home on-device** — Rekomendasi memakai kiosk `trending_music`; Lagu Baru
  memakai hasil pencarian rilisan terbaru. Tidak ada lagi `/api/recommendations`
  atau `/api/new-releases`.
- **Streaming tetap on-device** — resolusi audio lewat NewPipeExtractor ke CDN
  googlevideo. Fallback proxy `/api/stream` ke VPS dihapus.
- **Lirik langsung ke LRCLIB** — `/api/lyrics` diganti panggilan langsung ke
  `lrclib.net` (synced + plain lyrics).
- **Artwork dari YouTube CDN** — `/api/artwork` diganti lookup katalog lokal dan
  `i.ytimg.com`.
- **Spotify import on-device** — membaca halaman embed publik Spotify lalu
  memetakan tiap lagu ke video YouTube lewat katalog lokal (maks. 50 lagu).
- **Prewarm server dihapus** — prewarm sekarang murni native (URL cache +
  buffer RAM).
- **Database lama dibersihkan** — URL `.../api/stream?...` dari versi lama
  di-nol-kan; playback memakai track id, jadi playlist/lagu lama tetap bisa
  diputar selama id-nya `yt_<videoId>`.
- **Artwork lebih tajam** — cover lagu/album/artis sekarang meminta thumbnail
  HD (`maxresdefault.jpg` 1280x720) dan avatar/artist resolusi tinggi, dengan
  fallback otomatis ke thumbnail lama kalau versi HD tidak tersedia.
- Versi: `1.2.0` (versionCode 3).

## Yang perlu diketahui

- APK ini **arm64-v8a** (sama seperti rilis sebelumnya).
- Fitur yang butuh jaringan tetap butuh internet: pencarian, streaming,
  lirik, dan import Spotify. Tidak butuh server Vemodra.
- Konten age-gated/region-block bisa gagal diekstrak; tidak ada fallback VPS
  lagi. UI akan berhenti loading, bukan menggantung.
- Animated canvas di Now Playing dimatikan (butuh lookup server-side).

## Aset rilis

| File | Keterangan |
| --- | --- |
| `Vemodra-v1.2.0.apk` | APK Android arm64 |
| `Vemodra-Setup-v1.0.0.exe` | Installer Windows (opsional) |
| `Vemodra-Windows-Portable.zip` | Windows portable (opsional) |

SHA-256 APK:

```
143faa977ffcb134a36579878480692751d2436b7192adfc5a030c622a0b588f  Vemodra-v1.2.0.apk
```

Checksum lengkap ada di `releases/SHA256SUMS.txt`.

## Cara publish (manual, tanpa CLI)

1. Buka repo GitHub kamu → **Releases** → **Draft a new release**.
2. Tag: `v1.2.0` (buat tag baru dari `main`).
3. Judul: `Vemodra v1.2.0 — On-Device`.
4. Upload ketiga aset di atas (nama file harus persis).
5. Publish release.
6. Di `vemodra-web/src/App.tsx`, ganti:
   ```ts
   const GITHUB_REPO = 'GANTI_USER/vemodra';
   ```
   dengan `username/repo` kamu, lalu `npm run build` dan deploy folder
   `vemodra-web` ke Vercel.

Kalau pakai GitHub CLI:

```bash
gh release create v1.2.0 \
  releases/Vemodra-v1.2.0.apk \
  releases/pc/Vemodra-Setup-v1.0.0.exe \
  releases/pc/Vemodra-Windows-Portable.zip \
  --title "Vemodra v1.2.0 — On-Device" \
  --notes-file releases/RELEASE-v1.2.0.md
```

## Deploy website ke Vercel

1. Import folder/repo `vemodra-web` di Vercel.
2. Framework preset: **Vite**.
3. Build command: `npm run build`, output: `dist`.
4. Deploy. Tidak perlu environment variable atau backend.
