import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  BackHandler,
  Animated,
  Easing,
  Dimensions,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  PanResponder,
  Platform,
  StatusBar,
} from 'react-native';
import Image from '../common/ArtworkImage';
import {
  ChevronDown,
  Heart,
  MoreVertical,
  Shuffle,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Repeat,
  Repeat1,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { usePlayerStore, usePlaybackPosition } from '../../store/usePlayerStore';
import { PALETTE } from '../../theme/colors';
import { TactileButton } from '../common/TactileButton';
import { TrackMenuModal } from './TrackMenuModal';
import { LyricCardModal } from './LyricCardModal';
import { CanvasVideoBackdrop } from './CanvasVideoBackdrop';
import { AppleMusicLyricLine } from './AppleMusicLyricLine';
import { useProfileStore } from '../../store/useProfileStore';
import { MusicSearchService } from '../../services/metadata/musicSearchService';
import { useArtistStore } from '../../store/useArtistStore';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(SCREEN_WIDTH - 76, Math.max(220, SCREEN_HEIGHT * 0.32));
// Top-half Canvas terminates cleanly right at the Song Title & Artist boundary
const CANVAS_SECTION_HEIGHT = Math.round(
  (Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 48) +
  52 +
  ARTWORK_SIZE +
  96
);

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

interface LyricLine {
  id: number;
  time: number;
  text: string;
}

const isCreditOrMetaLine = (rawText: string): boolean => {
  const text = rawText.trim();
  if (!text) return true;

  if (/^\[(ar|ti|al|by|au|length|offset|re|ve):.*\]$/i.test(text)) return true;
  if (/^(ar|ti|al|by|au|length|offset|re|ve):/i.test(text)) return true;

  const junkPattern = /^(by\s+|lyrics?(\s+by|\s+ke|\s+dari)?[\s:]|synced?(\s+by|\s+ke|\s+dari)?[\s:]|written\s+(by|ke|dari)?[\s:]|composed?(\s+by|\s+ke|\s+dari)?[\s:]|arranger?[\s:]|arr\.\s*|producer?[\s:]|produced\s+(by)?[\s:]|translated\s+(by)?[\s:]|transcribed\s+(by)?[\s:]|encoded\s+(by)?[\s:]|created\s+(by)?[\s:]|source[\s:]|author[\s:]|artist[\s:]|album[\s:]|title[\s:]|karaoke\s+by|lrc\s+by|edit\s+(by)?[\s:]|uploaded\s+(by)?[\s:]|editor[\s:]|provided\s+by|qq[\s:]|ig[\s:@]|instagram[\s:@]|tiktok[\s:@]|youtube[\s:@])/i;

  if (junkPattern.test(text)) return true;
  if (/^by\b/i.test(text)) return true;
  if (/^--+.*--+$/.test(text)) return true;
  if (/^\[\s*\]$/.test(text)) return true;

  return false;
};

const parseLRC = (lrcString: string): LyricLine[] => {
  if (!lrcString) return [];
  const rawLines = lrcString.split('\n');
  const syncedList: LyricLine[] = [];
  const plainList: LyricLine[] = [];
  const timeRegex = /\[(\d{2}):(\d{2}(?:\.\d{2,3})?)\]/g;
  let offsetSeconds = 0;

  for (const line of rawLines) {
    const offsetMatch = line.match(/\[offset:\s*([+-]?\d+)\]/i);
    if (offsetMatch) {
      const ms = parseInt(offsetMatch[1], 10);
      if (!isNaN(ms)) {
        offsetSeconds = ms / 1000;
      }
    }
  }

  rawLines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (isCreditOrMetaLine(trimmed)) return;

    const matches = [...trimmed.matchAll(timeRegex)];
    if (matches.length > 0) {
      const cleanText = trimmed.replace(timeRegex, '').trim();
      if (cleanText && !isCreditOrMetaLine(cleanText)) {
        matches.forEach((m) => {
          const minutes = parseInt(m[1], 10);
          const seconds = parseFloat(m[2]);
          const adjustedTime = Math.max(0, minutes * 60 + seconds - offsetSeconds);
          syncedList.push({
            id: idx,
            time: adjustedTime,
            text: cleanText,
          });
        });
      }
    } else if (!isCreditOrMetaLine(trimmed)) {
      plainList.push({ id: idx, time: -1, text: trimmed });
    }
  });

  if (syncedList.length > 0) {
    return syncedList.sort((a, b) => a.time - b.time);
  }

  return plainList;
};

export const NowPlayingModal: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    isLoadingTrack,
    repeatMode,
    isShuffleEnabled,
    isNowPlayingModalVisible,
    isLiked,
    togglePlayPause,
    skipNext,
    skipPrevious,
    seekTo,
    toggleRepeat,
    toggleShuffle,
    toggleLikeCurrentTrack,
    closeNowPlaying,
  } = usePlayerStore();

  const { position, duration } = usePlaybackPosition();
  const { openArtist } = useArtistStore();
  const { refreshProfileSongs } = useProfileStore();

  const [shouldRender, setShouldRender] = useState<boolean>(false);
  const modalTranslateY = useRef(new Animated.Value(56)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const tabContentOpacity = useRef(new Animated.Value(1)).current;
  const tabContentOffsetY = useRef(new Animated.Value(0)).current;
  const [activeView, setActiveView] = useState<'player' | 'lyrics'>('player');
  const [optimisticSeekPos, setOptimisticSeekPos] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubPosition, setScrubPosition] = useState<number>(0);
  const scrubPositionRef = useRef<number>(0);
  const durationRef = useRef<number>(duration);
  durationRef.current = duration;
  const sliderWidthRef = useRef<number>(SCREEN_WIDTH - 48);
  const sliderLayoutXRef = useRef<number>(24);
  const [lyrics, setLyrics] = useState<string>('');
  const [isLoadingLyrics, setIsLoadingLyrics] = useState<boolean>(false);
  const [isUserDraggingLyrics, setIsUserDraggingLyrics] = useState<boolean>(false);
  const [lyricsViewportHeight, setLyricsViewportHeight] = useState<number>(Math.round(SCREEN_HEIGHT * 0.56));
  const [isTrackMenuVisible, setIsTrackMenuVisible] = useState<boolean>(false);
  const [isLyricCardVisible, setIsLyricCardVisible] = useState<boolean>(false);
  const [imageFailed, setImageFailed] = useState<boolean>(false);
  const [activeCanvasUrl, setActiveCanvasUrl] = useState<string | null>(null);

  const resolvedNowPlayingArtwork = React.useMemo(() => {
    if (!imageFailed && currentTrack?.artwork && !currentTrack.artwork.includes('photo-1511671782779-c97d3d27a1d4')) {
      return currentTrack.artwork;
    }
    if (currentTrack?.id?.startsWith('yt_')) {
      return `https://i.ytimg.com/vi/${currentTrack.id.replace('yt_', '')}/hqdefault.jpg`;
    }
    return !imageFailed && currentTrack?.artwork
      ? currentTrack.artwork
      : 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=800&q=80';
  }, [currentTrack?.artwork, currentTrack?.id, imageFailed]);

  const seekTimeoutRef = useRef<any>(null);
  const lyricsScrollRef = useRef<any>(null);
  const dragTimerRef = useRef<any>(null);
  const lineOffsetsRef = useRef<Record<number, number>>({});

  useEffect(() => {
    setImageFailed(false);
    setOptimisticSeekPos(null);
    lineOffsetsRef.current = {};
  }, [currentTrack?.id]);

  // Reset to Player tab & animate smooth modal slide-up/down
  useEffect(() => {
    if (isNowPlayingModalVisible) {
      setShouldRender(true);
      modalTranslateY.setValue(52);
      modalOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(modalTranslateY, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(modalOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (shouldRender) {
      Animated.parallel([
        Animated.timing(modalTranslateY, {
          toValue: 56,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(modalOpacity, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setShouldRender(false);
        setActiveView('player');
      });
    }
  }, [isNowPlayingModalVisible]);

  // Smooth crossfade & subtle rise when switching between Lagu and Lirik
  useEffect(() => {
    tabContentOpacity.setValue(0.35);
    tabContentOffsetY.setValue(10);
    Animated.parallel([
      Animated.timing(tabContentOpacity, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(tabContentOffsetY, {
        toValue: 0,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeView]);

  // Animated canvas requires a server-side YouTube lookup in the old backend.
  // On-device mode skips it and simply shows the static artwork.
  useEffect(() => {
    setActiveCanvasUrl(null);
  }, [isNowPlayingModalVisible, currentTrack?.id]);

  useEffect(() => {
    return () => {
      if (seekTimeoutRef.current) clearTimeout(seekTimeoutRef.current);
      if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (currentTrack) {
      setIsLoadingLyrics(true);
      setLyrics('');
      MusicSearchService.getLyrics(currentTrack.title, currentTrack.artist, currentTrack.duration)
        .then((res) => {
          setLyrics(res.lyrics || '');
        })
        .catch(() => setLyrics(''))
        .finally(() => setIsLoadingLyrics(false));
    }
  }, [currentTrack?.id]);

  const currentDisplayPos = isScrubbing
    ? scrubPosition
    : optimisticSeekPos !== null
    ? optimisticSeekPos
    : position;
  const progressPercent = duration > 0 ? Math.min((currentDisplayPos / duration) * 100, 100) : 0;

  const calculateScrubPosition = (pageX: number) => {
    const startX = sliderLayoutXRef.current;
    const width = sliderWidthRef.current || (SCREEN_WIDTH - 48);
    const relX = pageX - startX;
    const ratio = Math.max(0, Math.min(relX / width, 1));
    return ratio * (durationRef.current || 1);
  };

  const sliderPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderGrant: (evt) => {
        setIsScrubbing(true);
        if (seekTimeoutRef.current) clearTimeout(seekTimeoutRef.current);
        const targetSeconds = calculateScrubPosition(evt.nativeEvent.pageX);
        scrubPositionRef.current = targetSeconds;
        setScrubPosition(targetSeconds);
      },
      onPanResponderMove: (evt) => {
        const targetSeconds = calculateScrubPosition(evt.nativeEvent.pageX);
        scrubPositionRef.current = targetSeconds;
        setScrubPosition(targetSeconds);
      },
      onPanResponderRelease: async (evt) => {
        const targetSeconds = calculateScrubPosition(evt.nativeEvent.pageX);
        scrubPositionRef.current = targetSeconds;
        setOptimisticSeekPos(targetSeconds);
        setIsScrubbing(false);
        try {
          await seekTo(targetSeconds);
        } catch {}
        if (seekTimeoutRef.current) clearTimeout(seekTimeoutRef.current);
        seekTimeoutRef.current = setTimeout(() => {
          setOptimisticSeekPos(null);
        }, 800);
      },
      onPanResponderTerminate: () => {
        setIsScrubbing(false);
      },
    })
  ).current;

  const handleSliderLayout = (e: any) => {
    const { width } = e.nativeEvent.layout;
    if (width > 0) {
      sliderWidthRef.current = width;
      sliderLayoutXRef.current = (SCREEN_WIDTH - width) / 2;
    }
  };

  const parsedLyrics = React.useMemo(() => parseLRC(lyrics), [lyrics]);
  const isLrcSynced = parsedLyrics.some((l) => l.time >= 0);

  let activeLineIndex = -1;
  if (isLrcSynced && parsedLyrics.length > 0) {
    const effectiveTime = currentDisplayPos + 0.32;
    for (let i = 0; i < parsedLyrics.length; i++) {
      if (parsedLyrics[i].time <= effectiveTime) {
        activeLineIndex = i;
      } else {
        break;
      }
    }
  }

  // Smooth Apple Music-style auto-scroll tracking active singer line inside full Lyrics view
  useEffect(() => {
    if (activeView === 'lyrics' && activeLineIndex >= 0 && lyricsScrollRef.current && !isUserDraggingLyrics) {
      const measuredY = lineOffsetsRef.current[activeLineIndex];
      const centerOffset = Math.round(lyricsViewportHeight * 0.34);
      const targetY = measuredY !== undefined
        ? Math.max(0, measuredY - centerOffset)
        : Math.max(0, activeLineIndex * 58 - centerOffset);
      lyricsScrollRef.current.scrollTo({ y: targetY, animated: true });
    }
  }, [activeView, activeLineIndex, isUserDraggingLyrics, lyricsViewportHeight]);

  useEffect(() => {
    if (activeView === 'lyrics' && isNowPlayingModalVisible && activeLineIndex >= 0 && lyricsScrollRef.current) {
      const timer = setTimeout(() => {
        const measuredY = lineOffsetsRef.current[activeLineIndex];
        const centerOffset = Math.round(lyricsViewportHeight * 0.34);
        const targetY = measuredY !== undefined
          ? Math.max(0, measuredY - centerOffset)
          : Math.max(0, activeLineIndex * 58 - centerOffset);
        lyricsScrollRef.current?.scrollTo({ y: targetY, animated: false });
      }, 160);
      return () => clearTimeout(timer);
    }
  }, [activeView, isNowPlayingModalVisible, parsedLyrics.length, lyricsViewportHeight]);

  useEffect(() => {
    if (!isNowPlayingModalVisible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isLyricCardVisible) {
        setIsLyricCardVisible(false);
        return true;
      }
      if (isTrackMenuVisible) {
        setIsTrackMenuVisible(false);
        return true;
      }
      closeNowPlaying();
      return true;
    });
    return () => sub.remove();
  }, [isNowPlayingModalVisible, isLyricCardVisible, isTrackMenuVisible, closeNowPlaying]);

  if (!currentTrack) return null;

  const handleLyricLinePress = (line: LyricLine) => {
    if (line.time >= 0) {
      setOptimisticSeekPos(line.time);
      if (seekTimeoutRef.current) clearTimeout(seekTimeoutRef.current);
      seekTo(line.time);
      seekTimeoutRef.current = setTimeout(() => {
        setOptimisticSeekPos(null);
      }, 800);
    }
  };

  const handleLyricsScrollBegin = () => {
    setIsUserDraggingLyrics(true);
    if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
    dragTimerRef.current = setTimeout(() => {
      setIsUserDraggingLyrics(false);
    }, 2000);
  };

  const handleLyricsScrollEnd = () => {
    if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
    dragTimerRef.current = setTimeout(() => {
      setIsUserDraggingLyrics(false);
    }, 1200);
  };

  if (!currentTrack || !shouldRender) return null;

  return (
    <Animated.View
      style={[
        styles.fullscreenOverlay,
        {
          opacity: modalOpacity,
          transform: [{ translateY: modalTranslateY }],
        },
      ]}
    >
      <View style={styles.modalRoot}>
        {/* Top-Half Bounded Video Canvas (shown in Player mode, fading cleanly at Song Title) */}
        {activeView === 'player' && (
          activeCanvasUrl ? (
            <CanvasVideoBackdrop
              videoUrl={activeCanvasUrl}
              fallbackArtwork={resolvedNowPlayingArtwork}
              isPlaying={isPlaying}
              height={CANVAS_SECTION_HEIGHT}
            />
          ) : (
            <View style={[styles.topFallbackWrap, { height: CANVAS_SECTION_HEIGHT }]} pointerEvents="none">
              <Image
                source={{ uri: resolvedNowPlayingArtwork, cache: 'force-cache' }}
                style={styles.ambientFallbackArt}
                blurRadius={26}
                resizeMode="cover"
              />
              <LinearGradient
                colors={[
                  'rgba(9, 8, 13, 0.22)',
                  'rgba(9, 8, 13, 0.44)',
                  'rgba(9, 8, 13, 0.84)',
                  PALETTE.base,
                ]}
                locations={[0, 0.45, 0.82, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </View>
          )
        )}

        <View style={styles.container}>
          {/* Header Bar with Clean Mode Toggle Pill (Lagu | Lirik) */}
          <View style={styles.header}>
            <TouchableOpacity
              activeOpacity={0.65}
              onPress={closeNowPlaying}
              accessibilityRole="button"
              accessibilityLabel="Tutup pemutar lagu"
              style={styles.headerBtn}
            >
              <ChevronDown size={26} color={PALETTE.textPrimary} />
            </TouchableOpacity>

            <View style={styles.modeSwitcherPill}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveView('player')}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeView === 'player' }}
                style={[styles.modeTab, activeView === 'player' && styles.modeTabActive]}
              >
                <Text style={[styles.modeTabText, activeView === 'player' && styles.modeTabTextActive]}>
                  Lagu
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveView('lyrics')}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeView === 'lyrics' }}
                style={[styles.modeTab, activeView === 'lyrics' && styles.modeTabActive]}
              >
                <Text style={[styles.modeTabText, activeView === 'lyrics' && styles.modeTabTextActive]}>
                  Lirik
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setIsLyricCardVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Buat Card Lirik"
                style={styles.cardActionTab}
              >
                <Text style={styles.cardActionTabText} numberOfLines={1}>
                  Buat Card Lirik
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              activeOpacity={0.65}
              onPress={() => setIsTrackMenuVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Opsi lagu"
              style={styles.headerBtn}
            >
              <MoreVertical size={22} color={PALETTE.textPrimary} />
            </TouchableOpacity>
          </View>

          <Animated.View
            style={{
              flex: 1,
              opacity: tabContentOpacity,
              transform: [{ translateY: tabContentOffsetY }],
            }}
          >
          {activeView === 'player' ? (
            <View style={styles.playerBody}>
              {/* Album Cover centered over the half-height Canvas backdrop */}
              <View style={styles.artworkContainer}>
                <View style={styles.artworkFrame}>
                  <Image
                    source={{
                      uri: resolvedNowPlayingArtwork,
                      cache: 'force-cache',
                    }}
                    style={styles.artworkImage}
                    onError={() => setImageFailed(true)}
                  />
                </View>
              </View>

              {/* Track Title, Artist & Favorite Button (marks boundary where Canvas fades to Obsidian) */}
              <View style={styles.trackInfoSection}>
                <View style={styles.titleWrapper}>
                  <Text numberOfLines={1} style={styles.trackTitle}>
                    {currentTrack.title}
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => {
                      closeNowPlaying();
                      openArtist(currentTrack.artist);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Lihat profil ${currentTrack.artist}`}
                    style={styles.artistPressable}
                  >
                    <Text numberOfLines={1} style={styles.trackArtist}>
                      {currentTrack.artist}
                    </Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={toggleLikeCurrentTrack}
                  accessibilityRole="button"
                  accessibilityLabel={isLiked ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                  style={styles.likeHeartBtn}
                >
                  <Heart
                    size={24}
                    color={isLiked ? PALETTE.coralAccent : PALETTE.zincSoft}
                    fill={isLiked ? PALETTE.coralAccent : 'transparent'}
                  />
                </TouchableOpacity>
              </View>

              {/* Progress Slider */}
              <View style={styles.progressSection}>
                <View
                  onLayout={handleSliderLayout}
                  {...sliderPanResponder.panHandlers}
                  style={styles.sliderTouchTarget}
                >
                  <View style={styles.trackBackground}>
                    <View style={[styles.trackFill, { width: `${progressPercent}%` }]} />
                    <View
                      style={[
                        styles.sliderThumb,
                        isScrubbing && styles.sliderThumbActive,
                        { left: `${Math.max(0, Math.min(progressPercent - 2, 97))}%` },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.timeRow}>
                  <Text style={styles.timeText}>{formatTime(currentDisplayPos)}</Text>
                  <Text style={styles.timeText}>{formatTime(duration)}</Text>
                </View>
              </View>

              {/* Playback Controls Deck */}
              <View style={styles.controlsDeck}>
                <TactileButton
                  onPress={toggleShuffle}
                  style={styles.deckAuxBtn}
                  accessibilityLabel={isShuffleEnabled ? 'Matikan acak lagu' : 'Aktifkan acak lagu'}
                  accessibilityState={{ selected: isShuffleEnabled }}
                >
                  <Shuffle
                    size={22}
                    color={isShuffleEnabled ? PALETTE.coralAccent : PALETTE.zincMuted}
                  />
                </TactileButton>

                <TactileButton
                  onPress={skipPrevious}
                  style={styles.deckSkipBtn}
                  accessibilityLabel="Lagu sebelumnya"
                >
                  <SkipBack size={29} color={PALETTE.textPrimary} fill={PALETTE.textPrimary} />
                </TactileButton>

                <TactileButton
                  onPress={togglePlayPause}
                  accessibilityLabel={isPlaying ? 'Jeda lagu' : 'Putar lagu'}
                >
                  <View style={styles.mainPlayBtn}>
                    {isLoadingTrack && !isPlaying ? (
                      <ActivityIndicator size="large" color={PALETTE.coralInk} />
                    ) : isPlaying ? (
                      <Pause size={32} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
                    ) : (
                      <Play size={32} color={PALETTE.coralInk} fill={PALETTE.coralInk} style={{ marginLeft: 3 }} />
                    )}
                  </View>
                </TactileButton>

                <TactileButton
                  onPress={skipNext}
                  style={styles.deckSkipBtn}
                  accessibilityLabel="Lagu berikutnya"
                >
                  <SkipForward size={29} color={PALETTE.textPrimary} fill={PALETTE.textPrimary} />
                </TactileButton>

                <TactileButton
                  onPress={toggleRepeat}
                  style={styles.deckAuxBtn}
                  accessibilityLabel={`Mode ulangi: ${repeatMode}`}
                >
                  {repeatMode === 'track' ? (
                    <Repeat1 size={22} color={PALETTE.coralAccent} />
                  ) : (
                    <Repeat
                      size={22}
                      color={repeatMode === 'queue' ? PALETTE.coralAccent : PALETTE.zincMuted}
                    />
                  )}
                </TactileButton>
              </View>
            </View>
          ) : (
            /* Full-Height Borderless Apple Music Synced Lyrics Mode */
            <View style={styles.lyricsScreenContainer}>
              {/* Compact Now-Playing Mini Header */}
              <View style={styles.lyricsMiniHeader}>
                <Image
                  source={{ uri: resolvedNowPlayingArtwork, cache: 'force-cache' }}
                  style={styles.lyricsMiniArt}
                />
                <View style={styles.lyricsMiniMeta}>
                  <Text numberOfLines={1} style={styles.lyricsMiniTitle}>
                    {currentTrack.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.lyricsMiniArtist}>
                    {currentTrack.artist}
                  </Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={toggleLikeCurrentTrack}
                  accessibilityRole="button"
                  accessibilityLabel={isLiked ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                  style={styles.lyricsMiniIconBtn}
                >
                  <Heart
                    size={20}
                    color={isLiked ? PALETTE.coralAccent : PALETTE.zincSoft}
                    fill={isLiked ? PALETTE.coralAccent : 'transparent'}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.78}
                  onPress={togglePlayPause}
                  accessibilityRole="button"
                  accessibilityLabel={isPlaying ? 'Jeda lagu' : 'Putar lagu'}
                  style={styles.lyricsMiniPlayBtn}
                >
                  {isPlaying ? (
                    <Pause size={18} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
                  ) : (
                    <Play size={18} color={PALETTE.coralInk} fill={PALETTE.coralInk} style={{ marginLeft: 2 }} />
                  )}
                </TouchableOpacity>
              </View>

              {/* Spacious Borderless Synced Lyrics Viewport */}
              <View
                style={styles.fullLyricsViewport}
                onLayout={(e) => {
                  const h = e.nativeEvent.layout.height;
                  if (h > 100) setLyricsViewportHeight(h);
                }}
              >
                {isLoadingLyrics ? (
                  <View style={styles.lyricsCenterNotice}>
                    <ActivityIndicator size="small" color={PALETTE.coralAccent} />
                    <Text style={styles.lyricsNoticeText}>Memuat lirik lagu...</Text>
                  </View>
                ) : parsedLyrics.length > 0 ? (
                  <>
                    <ScrollView
                      ref={lyricsScrollRef}
                      showsVerticalScrollIndicator={false}
                      contentContainerStyle={styles.fullLyricsScrollContent}
                      onScrollBeginDrag={handleLyricsScrollBegin}
                      onScrollEndDrag={handleLyricsScrollEnd}
                      onMomentumScrollEnd={handleLyricsScrollEnd}
                    >
                      <View style={{ height: Math.round(lyricsViewportHeight * 0.25) }} />

                      {parsedLyrics.map((line, idx) => (
                        <AppleMusicLyricLine
                          key={`${line.id}_${idx}`}
                          text={line.text}
                          isActive={activeLineIndex === idx}
                          distance={activeLineIndex >= 0 ? Math.abs(idx - activeLineIndex) : 2}
                          isInteractive={line.time >= 0}
                          onLayoutLine={(y) => {
                            lineOffsetsRef.current[idx] = y;
                          }}
                          onPress={() => handleLyricLinePress(line)}
                        />
                      ))}

                      <View style={{ height: Math.round(lyricsViewportHeight * 0.45) }} />
                    </ScrollView>

                    <LinearGradient
                      colors={[PALETTE.base, 'rgba(9, 8, 13, 0.72)', 'transparent']}
                      style={styles.fullTopVignette}
                      pointerEvents="none"
                    />

                    <LinearGradient
                      colors={['transparent', 'rgba(9, 8, 13, 0.72)', PALETTE.base]}
                      style={styles.fullBottomVignette}
                      pointerEvents="none"
                    />
                  </>
                ) : (
                  <View style={styles.lyricsCenterNotice}>
                    <Text style={styles.lyricsNoticeTitle}>Lirik Belum Tersedia</Text>
                    <Text style={styles.lyricsNoticeText}>
                      Lirik lagu ini belum tersedia di database publik.
                    </Text>
                  </View>
                )}
              </View>

              {/* Compact Bottom Scrubber in Lyrics Mode */}
              <View style={styles.lyricsFooterScrubber}>
                <View
                  onLayout={handleSliderLayout}
                  {...sliderPanResponder.panHandlers}
                  style={styles.sliderTouchTargetCompact}
                >
                  <View style={styles.trackBackground}>
                    <View style={[styles.trackFill, { width: `${progressPercent}%` }]} />
                    <View
                      style={[
                        styles.sliderThumb,
                        isScrubbing && styles.sliderThumbActive,
                        { left: `${Math.max(0, Math.min(progressPercent - 2, 97))}%` },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.timeRow}>
                  <Text style={styles.timeText}>{formatTime(currentDisplayPos)}</Text>
                  <Text style={styles.timeText}>{formatTime(duration)}</Text>
                </View>
              </View>
            </View>
          )}
          </Animated.View>
        </View>
      </View>

      {currentTrack && (
        <TrackMenuModal
          track={currentTrack}
          visible={isTrackMenuVisible}
          onClose={() => {
            setIsTrackMenuVisible(false);
            refreshProfileSongs();
          }}
          asOverlay={true}
        />
      )}

      {currentTrack && (
        <LyricCardModal
          visible={isLyricCardVisible}
          track={currentTrack}
          artworkUrl={resolvedNowPlayingArtwork}
          lyrics={parsedLyrics}
          onClose={() => setIsLyricCardVisible(false)}
        />
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  fullscreenOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: PALETTE.base,
    zIndex: 9998,
    elevation: 30,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: PALETTE.base,
    width: '100%',
    height: '100%',
  },
  topFallbackWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: PALETTE.base,
    overflow: 'hidden',
  },
  ambientFallbackArt: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    opacity: 0.86,
  },
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 48,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    zIndex: 20,
  },
  headerBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSwitcherPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 18, 26, 0.86)',
    borderRadius: 20,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  modeTab: {
    minWidth: 54,
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabActive: {
    backgroundColor: PALETTE.coralAccent,
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.zincSoft,
  },
  modeTabTextActive: {
    color: PALETTE.coralInk,
    fontWeight: '800',
  },
  cardActionTab: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.12)',
    marginLeft: 2,
  },
  cardActionTabText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: PALETTE.coralAccent,
  },
  playerBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingBottom: Platform.OS === 'ios' ? 38 : 30,
  },
  artworkContainer: {
    marginTop: 8,
    marginBottom: 10,
    alignItems: 'center',
  },
  artworkFrame: {
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 14,
  },
  artworkImage: {
    width: '100%',
    height: '100%',
  },
  trackInfoSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 24,
    marginBottom: 6,
  },
  titleWrapper: {
    flex: 1,
    marginRight: 10,
    alignItems: 'flex-start',
  },
  trackTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.4,
  },
  artistPressable: {
    minHeight: 28,
    justifyContent: 'center',
  },
  trackArtist: {
    fontSize: 15,
    color: PALETTE.coralAccent,
    marginTop: 2,
    fontWeight: '700',
  },
  likeHeartBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressSection: {
    width: '100%',
    paddingHorizontal: 24,
    marginBottom: 4,
  },
  sliderTouchTarget: {
    paddingVertical: 14,
  },
  sliderTouchTargetCompact: {
    paddingVertical: 10,
  },
  trackBackground: {
    height: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 3,
    position: 'relative',
    overflow: 'visible',
  },
  trackFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: PALETTE.coralAccent,
  },
  sliderThumb: {
    position: 'absolute',
    top: -5.5,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  sliderThumbActive: {
    transform: [{ scale: 1.4 }],
    backgroundColor: PALETTE.coralAccent,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  timeText: {
    fontSize: 12,
    color: PALETTE.zincSoft,
    fontVariant: ['tabular-nums'],
  },
  controlsDeck: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 24,
    marginBottom: 10,
  },
  deckAuxBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deckSkipBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainPlayBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsScreenContainer: {
    flex: 1,
    width: '100%',
  },
  lyricsMiniHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  lyricsMiniArt: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: PALETTE.editorialSurface,
  },
  lyricsMiniMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  lyricsMiniTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  lyricsMiniArtist: {
    fontSize: 12.5,
    fontWeight: '600',
    color: PALETTE.coralAccent,
    marginTop: 2,
  },
  lyricsMiniIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsMiniPlayBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  fullLyricsViewport: {
    flex: 1,
    position: 'relative',
  },
  fullLyricsScrollContent: {
    paddingHorizontal: 14,
  },
  fullTopVignette: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 46,
    zIndex: 10,
  },
  fullBottomVignette: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 54,
    zIndex: 10,
  },
  lyricsFooterScrubber: {
    paddingHorizontal: 24,
    paddingTop: 6,
    paddingBottom: Platform.OS === 'ios' ? 28 : 22,
    borderTopWidth: 1,
    borderTopColor: PALETTE.hairlineBorder,
    backgroundColor: PALETTE.base,
  },
  lyricsCenterNotice: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  lyricsNoticeTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  lyricsNoticeText: {
    fontSize: 13.5,
    color: PALETTE.zincSoft,
    marginTop: 8,
    textAlign: 'center',
  },
});
