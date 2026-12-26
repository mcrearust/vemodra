# Vemodra Visual Direction (`DESIGN.md`)

Dial: ENERGY 2 / RHYTHM 3 / MOTION 2

## Design Read
**Maroon Studio**: local-first Android music player designed like a precision Hi-Fi audio deck built around the Rose-Copper **V** maroon emblem (`logomaroon.png`) and 3-second opening animation (`opening-logo-maroon.mp4` on `#000000`).

## Palette (WCAG AA+ Verified via `antislop-human/contrast-check.py`)
- **Chassis Base (`PALETTE.base`)**: `#0C0608`
- **Recessed Track (`PALETTE.surfaceRecessed`)**: `#13090C` (segmented tab wells, recessed controls)
- **Maroon Deck (`PALETTE.surface`)**: `#1A0D11` (chart rack, genre tiles, stat boxes)
- **Elevated Rack (`PALETTE.surfaceElevated`)**: `#261319` (mini-player, active segmented pill, bottom sheets)
- **Container High (`PALETTE.surfaceContainerHigh`)**: `#361B23` (inputs, switches, emblem frames)
- **Hairline Border (`PALETTE.border`)**: `rgba(244, 218, 224, 0.10)`
- **Metallic Bevel (`PALETTE.borderStrong`)**: `rgba(246, 224, 229, 0.22)`
- **Primary Focal CTA (`PALETTE.accent`)**: `#F5E8EA` (`chromeButton` gradient `#FAF2F3` to `#E2C8CC`) with `#0C0608` ink (**16.8:1**)
- **Rose-Copper Accent (`PALETTE.steelAccent`)**: `#DF929E` for active playback rail, status text, progress bar, focus borders, and links
- **Text**: `#F7F0F2` (primary), `#D8C6CA` (secondary), `#AA949A` (muted)
- **Destructive**: `#FF7B7B`

## NativeWind v4 Runtime Safety Rule
Because `babel.config.js` compiles JSX through `nativewind` (`react-native-css-interop`), **never pass a function `style={({ pressed }) => ...}` to `<Pressable>`**. All interactive controls use `<TouchableOpacity activeOpacity={0.76} style={...}>` or `<TactileButton>` with static object/array styles.

## Antislop Rule Notes (R-31 Reasons)
- **Dark-only (R-21)**: Matches the dark gunmetal-chrome hardware emblem for low-light listening.
- **Glass dose cap (R-10)**: Frosted `BlurView` is applied strictly to **1** element (`IOSGlassTabBar` floating dock); cards, racks, and sheets stay matte gunmetal.
- **Gradients (R-01)**: Limited to the subtle top chassis wash (`midnightFade`), sculpted chrome Play CTA (`chromeButton`), metallic progress fill (`steelProgress`), and artwork readability scrims.
- **Typography (R-06)**: System sans-serif, weights `400`/`500`/`600`/`700`, `tabular-nums` for ranks, durations, timestamps, and counts.
- **Motion (R-19)**: Spring-animated droplet in the floating dock, opening chrome reveal, and lyric focus transitions; respects `isReduceMotionEnabled()`.

## Screen Signature
- **Beranda**: Asymmetric studio header (logo + wordmark left, recessed history button + avatar right), recessed segmented switcher (`Rekomendasi` | `Lagu Baru`) + refresh button, focal `#01` spotlight sleeve, **Machined Chart Deck** (`02`-`10` inside a single bordered gunmetal rack), and horizontal `Artis & Band Terkenal` strip.
- **Cari**: Clean search header, recessed input (`#DF929E` focus border), picked tracks, and 2-column machined genre tiles with top bevel catchlight and chevron cues.
- **Koleksi**: `"Koleksi"` title + compact Liquid Chrome `+ Baru` button, grounded `Lagu Favorit` horizontal deck, 2-column square playlist grid, and bottom-sheet actions.
- **Profil**: 16:9 banner with subtle bottom blend into `#0C0608`, overlapping avatar, recessed 3-tab segmented switcher (`Utama` | `Aktivitas` | `Pengaturan`), real SQLite 3-stat cards, unified settings deck, inline toast, and bottom-sheet language picker.
- **Now Playing**: Ambient artwork fading into `#0C0608`, compact `Lagu` | `Lirik` | `Card` pill, machined Rose-Chrome Play button, `#DF929E` progress fill and active underline ticks, and smooth `ScrollView` synced lyrics.
