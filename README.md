# 🎵 Vemodra — Mobile Music Streaming & Player Android

**Vemodra** adalah aplikasi pemutar dan streaming musik Android modern dengan prinsip **100% Zero-Ads (Bebas Iklan)**, **Local-First (Tanpa Form Login/Register)**, dan estetika **Dark-Mode Audiophile (Gradasi Ungu - Obsidian Black)**.

---

## 🏛️ 1. Arsitektur Inti & Prinsip Desain

```
+---------------------------------------------------------------------------------+
|                                 VEMODRA CLIENT                                  |
|                                                                                 |
|  +--------------------+   +-----------------------+   +----------------------+  |
|  |    UI & Screens    |   |     Player Store      |   |    Profile Store     |  |
|  | (NativeWind/Anim)  |-->|  (NowPlaying/Queue)   |   |   (Local Avatar)     |  |
|  +--------------------+   +-----------------------+   +----------------------+  |
|            |                          |                          |              |
|            v                          v                          v              |
|  +--------------------+   +-----------------------+   +----------------------+  |
|  | Decoupled Metadata |   | Native Audio Engine   |   | High-Speed Storage   |  |
|  | (Public iTunes/    |   | (react-native-track-  |   | (MMKV + SQLite +     |  |
|  |  Deezer API)       |   |  player / ExoPlayer)  |   |  expo-file-system)   |  |
|  +--------------------+   +-----------------------+   +----------------------+  |
+---------------------------------------------------------------------------------+
             |                          |                          |
             v                          v                          v
     Metadata JSON              Direct Audio Stream         Device Document Dir
     (No Ads SDK)               (.m4a / .mp3 / .webm)       (Permanent Offline)
```

1. **100% Anti-Iklan (Zero-Ads):**
   - Tidak ada SDK iklan pihak ketiga (AdMob, Meta Audience Network, Unity Ads).
   - Audio diputar melalui *direct stream URL* (`.m4a`/`.mp3`) di native ExoPlayer melalui `react-native-track-player`. Tidak menggunakan iframe web player yang menyisipkan video ads.
2. **Local-First Tanpa Akun:**
   - Tidak ada form Login, Register, atau verifikasi OTP. Pengguna langsung masuk (*instant access*).
   - Data profil, favorit, playlist, dan riwayat pemutaran tersimpan 100% di memori HP.
3. **Profil Lokal Permanen:**
   - Foto profil dipilih dari galeri HP dengan crop 1:1, lalu disalin permanen ke `FileSystem.documentDirectory` agar tidak terhapus saat cache HP dibersihkan.
   - Nama tampilan (*Display Name*) dapat diubah secara instan dan langsung tampil di sapaan Beranda.
4. **Export & Import Playlist (.json):**
   - Pengguna memiliki kepemilikan data penuh: playlist dapat diekspor menjadi file `.json` dan dibagikan atau dipulihkan kapan saja tanpa memerlukan cloud server.

---

## 🎨 2. Palet Desain & Preset Gradasi

| Token | Nilai Hex / RGBA | Penggunaan |
|---|---|---|
| **Base Background** | `#09080D` | Obsidian black dengan undertone ungu pekat |
| **Surface Card** | `#14111F` | Kontainer kartu dengan border `rgba(139, 92, 246, 0.2)` |
| **Primary Accent** | `#7C3AED` | Tombol utama Play/Pause dengan efek *purple glow* |
| **Soft Highlight** | `#C4B5FD` | Teks aktif, ikon aktif, indikator slider |
| **Text Primary** | `#F8FAFC` | Tipografi judul dan teks utama |
| **Text Muted** | `#94A3B8` | Subtitle artis, waktu durasi, metadata |

### Preset Gradasi
- **Midnight Fade (Home & Library):** Vertikal `['#241046', '#110B1D', '#09080D']` pada lokasi `[0, 0.35, 1.0]`.
- **Velvet Aura (Now Playing Modal):** Diagonal dari kiri atas ke kanan bawah `['#4C1D95', '#1E1B4B', '#09080D']`.
- **Obsidian Glass (Floating Mini-Player & Bottom Nav):** Latar `rgba(20, 17, 31, 0.88)` dengan garis batas atas `1px` berwarna `rgba(139, 92, 246, 0.25)`.

---

## 🚀 3. Panduan Instalasi & Build APK

### Persyaratan:
- Node.js >= 18
- Android SDK (jika build APK lokal via Gradle)

### Langkah Cepat:
```bash
# 1. Install dependencies
npm install

# 2. Generate native Android folder (prebuild)
npx expo prebuild --platform android

# 3. Jalankan di Emulator / Perangkat Android
npx expo run:android

# 4. Atau Build file APK mandiri (Release APK)
cd android
./gradlew assembleRelease
# Output APK akan berada di: android/app/build/outputs/apk/release/app-release.apk
```

---

## 📂 4. Struktur Folder Proyek
```
vemodra/
├── assets/
├── src/
│   ├── components/
│   │   ├── common/           # GradientBackground, GlassCard, TactileButton, SkeletonLoader
│   │   ├── home/             # GreetingHeader, QuickAccessGrid
│   │   └── player/           # FloatingMiniPlayer, NowPlayingModal, TrackListItem
│   ├── navigation/           # AppNavigator (Obsidian Glass Bottom Nav)
│   ├── screens/              # HomeScreen, SearchScreen, LibraryScreen, ProfileScreen
│   ├── services/
│   │   ├── audio/            # trackPlayerService, playerManager
│   │   ├── media/            # localAudioService (scan HP audio)
│   │   ├── metadata/         # musicSearchService (decoupled stream catalog)
│   │   └── storage/          # database (SQLite), mmkvStorage, backupService (JSON)
│   ├── store/                # useProfileStore, usePlayerStore, useLibraryStore
│   ├── theme/                # colors, typography
│   └── types/                # music domain models & interfaces
├── App.tsx
├── index.js
├── tailwind.config.js
├── babel.config.js
├── package.json
└── app.json
```
