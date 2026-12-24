# Vemodra Visual Direction (`DESIGN.md`)

Dial: ENERGY 2 / RHYTHM 3 / MOTION 2

## Design Read
**Forged Studio**: local-first Android music player designed like a precision Hi-Fi audio deck built around the Liquid Chrome **V** emblem (`logovemodranew.png`) and 3-second opening animation (`opening-logo-v.mp4` on `#000000`).

## Palette (WCAG AA+ Verified via `antislop-human/contrast-check.py`)
- **Chassis Base (`PALETTE.base`)**: `#090C10`
- **Recessed Track (`PALETTE.surfaceRecessed`)**: `#0E1217` (segmented tab wells, recessed controls)
- **Gunmetal Deck (`PALETTE.surface`)**: `#131820` (chart rack, genre tiles, stat boxes)
- **Elevated Rack (`PALETTE.surfaceElevated`)**: `#1B222C` (mini-player, active segmented pill, bottom sheets)
- **Container High (`PALETTE.surfaceContainerHigh`)**: `#242E3A` (inputs, switches, emblem frames)
- **Hairline Border (`PALETTE.border`)**: `rgba(220, 228, 238, 0.09)`
- **Metallic Bevel (`PALETTE.borderStrong`)**: `rgba(231, 235, 237, 0.20)`
- **Primary Focal CTA (`PALETTE.accent`)**: `#EEF2F6` (`chromeButton` gradient `#F6F8FA` to `#D3DCE6`) with `#090C10` ink (**16.5:1+**)
- **Anodized Steel Accent (`PALETTE.steelAccent`)**: `#8FA8C2` for active playback rail, status text, progress bar, focus borders, and links
- **Text**: `#F2F5F8` (primary), `#C4CDD6` (secondary), `#8E9BA8` (muted)
- **Destructive**: `#F87171`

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
- **Cari**: Clean search header, recessed input (`#8FA8C2` focus border), picked tracks, and 2-column machined genre tiles with top bevel catchlight and chevron cues.
- **Koleksi**: `"Koleksi"` title + compact Liquid Chrome `+ Baru` button, grounded `Lagu Favorit` horizontal deck, 2-column square playlist grid, and bottom-sheet actions.
- **Profil**: 16:9 banner with subtle bottom blend into `#090C10`, overlapping avatar, recessed 3-tab segmented switcher (`Utama` | `Aktivitas` | `Pengaturan`), real SQLite 3-stat cards, unified settings deck, inline toast, and bottom-sheet language picker.
- **Now Playing**: Ambient artwork fading into `#090C10`, compact `Lagu` | `Lirik` | `Card` pill, machined Liquid Chrome Play button, `#8FA8C2` progress fill and active underline ticks, and smooth `ScrollView` synced lyrics.
