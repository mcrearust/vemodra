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
  AccessibilityInfo,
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
import { GRADIENTS, PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';
import { TactileButton } from '../common/TactileButton';
import { TrackMenuModal } from './TrackMenuModal';
import { LyricCardModal } from './LyricCardModal';
import { CanvasVideoBackdrop } from './CanvasVideoBackdrop';
import { AppleMusicLyricLine, LyricWordTiming } from './AppleMusicLyricLine';
import { useProfileStore } from '../../store/useProfileStore';
import { MusicSearchService } from '../../services/metadata/musicSearchService';
import { useArtistStore } from '../../store/useArtistStore';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const ARTWORK_SIZE = Math.min(SCREEN_WIDTH - 76, Math.max(220, SCREEN_HEIGHT * 0.32));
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
  endTime: number;
  text: string;
  words: LyricWordTiming[];
}

const buildProportionalWords = (cleanText: string): LyricWordTiming[] => {
  const tokens = cleanText.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const weights = tokens.map((word) => {
    let w = Math.max(1.2, word.length);
    if (/[,.!?;:]$/.test(word)) w += 1.4;
    return w;
  });
  const total = weights.reduce((acc, w) => acc + w, 0) || 1;
  let cursor = 0;
  return tokens.map((word, idx) => {
    const share = weights[idx] / total;
    const startRatio = cursor;
    const endRatio = idx === tokens.length - 1 ? 1 : Math.min(1, cursor + share);
    cursor = endRatio;
    return { text: word, startRatio, endRatio };
  });
};

const parseInlineWordTimings = (
  rawAfterStamp: string,
  lineStartTime: number
): { cleanText: string; inlineWords: LyricWordTiming[] | null; lastInlineTime: number | null } => {
  const inlineRegex = /<(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?>/g;
  const matches = [...rawAfterStamp.matchAll(inlineRegex)];
  if (matches.length === 0) {
    return { cleanText: rawAfterStamp.trim(), inlineWords: null, lastInlineTime: null };
  }

  const toSec = (m: RegExpMatchArray) => {
    const mins = parseInt(m[1], 10);
    const secs = parseInt(m[2], 10);
    let frac = 0;
    if (m[3]) {
      const len = m[3].length;
      frac = parseInt(m[3], 10) / (len === 1 ? 10 : len === 2 ? 100 : 1000);
    }
    return mins * 60 + secs + frac;
  };

  const parts: Array<{ text: string; start: number }> = [];
  let cursor = 0;
  let currentStart = lineStartTime;
  for (const m of matches) {
    const seg = rawAfterStamp.slice(cursor, m.index ?? cursor).trim();
    if (seg) {
      parts.push({ text: seg, start: currentStart });
    }
    currentStart = toSec(m);
    cursor = (m.index ?? 0) + m[0].length;
  }
  const tail = rawAfterStamp.slice(cursor).trim();
  if (tail) {
    parts.push({ text: tail, start: currentStart });
  }

  const cleanText = rawAfterStamp.replace(inlineRegex, '').replace(/\s+/g, ' ').trim();
  if (parts.length === 0 || !cleanText) {
    return { cleanText, inlineWords: null, lastInlineTime: null };
  }

  const lastStart = parts[parts.length - 1].start;
  const estimatedEnd = Math.max(lastStart + 0.6, lineStartTime + 1.2);
  const span = Math.max(0.5, estimatedEnd - lineStartTime);
  const inlineWords: LyricWordTiming[] = parts.map((p, idx) => {
    const s = Math.max(0, Math.min(1, (p.start - lineStartTime) / span));
    const nextStart = idx < parts.length - 1 ? parts[idx + 1].start : estimatedEnd;
    const e = idx === parts.length - 1 ? 1 : Math.max(s + 0.02, Math.min(1, (nextStart - lineStartTime) / span));
    return { text: p.text, startRatio: s, endRatio: e };
  });

  return { cleanText, inlineWords, lastInlineTime: estimatedEnd };
};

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

const parseLRC = (lrcString: string, trackDuration?: number): LyricLine[] => {
  if (!lrcString) return [];
  const rawLines = lrcString.split('\n');
  const syncedList: Array<LyricLine & { lastInlineTime?: number | null }> = [];
  const plainList: LyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  let offsetSeconds = 0;

  for (const line of rawLines) {
    const offsetMatch = line.match(/\[offset:\s*([+-]?\d+)\]/i);
    if (offsetMatch) {
      const ms = parseInt(offsetMatch[1], 10);
      if (!isNaN(ms)) {
        const rawOffset = ms / 1000;
        // Ignore corrupted offsets outside +-10s
        if (Math.abs(rawOffset) <= 10) {
          offsetSeconds = rawOffset;
        }
      }
    }
  }

  rawLines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (isCreditOrMetaLine(trimmed)) return;

    const matches = [...trimmed.matchAll(timeRegex)];
    if (matches.length > 0) {
      const rawContent = trimmed.replace(timeRegex, '').trim();
      const plainCandidate = rawContent.replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, '').trim();
      if (plainCandidate && !isCreditOrMetaLine(plainCandidate)) {
        matches.forEach((m) => {
          const minutes = parseInt(m[1], 10);
          const seconds = parseInt(m[2], 10);
          let frac = 0;
          if (m[3]) {
            const len = m[3].length;
            frac = parseInt(m[3], 10) / (len === 1 ? 10 : len === 2 ? 100 : 1000);
          }
          const adjustedTime = Math.max(0, minutes * 60 + seconds + frac - offsetSeconds);
          const { cleanText, inlineWords, lastInlineTime } = parseInlineWordTimings(
            rawContent,
            adjustedTime
          );
          if (cleanText && !isCreditOrMetaLine(cleanText)) {
            syncedList.push({
              id: idx,
              time: adjustedTime,
              endTime: -1,
              text: cleanText,
              words: inlineWords || buildProportionalWords(cleanText),
              lastInlineTime,
            });
          }
        });
      }
    } else if (!isCreditOrMetaLine(trimmed)) {
      plainList.push({
        id: idx,
        time: -1,
        endTime: -1,
        text: trimmed,
        words: buildProportionalWords(trimmed),
      });
    }
  });

  if (syncedList.length > 0) {
    const zeroTimeCount = syncedList.filter((l) => l.time === 0).length;
    if (syncedList.length >= 4 && zeroTimeCount / syncedList.length > 0.5) {
      // Corrupt LRC where most timestamps collapsed to 00:00: show as plain text
      return syncedList.map((l) => ({
        id: l.id,
        time: -1,
        endTime: -1,
        text: l.text,
        words: l.words,
      }));
    }

    const sorted = syncedList.sort((a, b) => a.time - b.time);
    return sorted.map((line, i) => {
      const wordCount = Math.max(1, line.words.length);
      const naturalDur = Math.max(1.8, Math.min(8.5, wordCount * 0.44 + 0.7));
      let endTime: number;
      if (line.lastInlineTime && line.lastInlineTime > line.time + 0.3) {
        endTime = line.lastInlineTime;
      } else if (i < sorted.length - 1) {
        const gap = Math.max(0.6, sorted[i + 1].time - line.time);
        endTime = line.time + Math.min(gap, naturalDur);
      } else {
        const maxEnd =
          trackDuration && trackDuration > line.time
            ? trackDuration
            : line.time + naturalDur;
        endTime = Math.min(maxEnd, line.time + naturalDur);
      }
      return {
        id: line.id,
        time: line.time,
        endTime,
        text: line.text,
        words: line.words,
      };
    });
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
  const reduceMotionRef = useRef(false);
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
  const [lyricsTrackId, setLyricsTrackId] = useState<string | null>(null);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState<boolean>(false);
  const [isUserDraggingLyrics, setIsUserDraggingLyrics] = useState<boolean>(false);
  const [lyricsViewportHeight, setLyricsViewportHeight] = useState<number>(Math.round(SCREEN_HEIGHT * 0.56));
  const [isTrackMenuVisible, setIsTrackMenuVisible] = useState<boolean>(false);
  const [isLyricCardVisible, setIsLyricCardVisible] = useState<boolean>(false);
  const [longPressedLine, setLongPressedLine] = useState<{ index: number; text: string } | null>(null);
  const [initialCardLineIndex, setInitialCardLineIndex] = useState<number | null>(null);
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
  const lyricsScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const dragTimerRef = useRef<any>(null);
  const lineOffsetsRef = useRef<Record<number, number>>({});

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotionRef.current = Boolean(enabled);
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    setImageFailed(false);
    setOptimisticSeekPos(null);
    setLongPressedLine(null);
    setInitialCardLineIndex(null);
    lineOffsetsRef.current = {};
  }, [currentTrack?.id]);

  useEffect(() => {
    if (isNowPlayingModalVisible) {
      setShouldRender(true);
      if (reduceMotionRef.current) {
        modalTranslateY.setValue(0);
        modalOpacity.setValue(1);
        return;
      }
      modalTranslateY.setValue(48);
      modalOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(modalTranslateY, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(modalOpacity, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (shouldRender) {
      if (reduceMotionRef.current) {
        setShouldRender(false);
        setActiveView('player');
        return;
      }
      Animated.parallel([
        Animated.timing(modalTranslateY, {
          toValue: 48,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(modalOpacity, {
          toValue: 0,
          duration: 160,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setShouldRender(false);
        setActiveView('player');
      });
    }
  }, [isNowPlayingModalVisible]);

  useEffect(() => {
    if (reduceMotionRef.current) {
      tabContentOpacity.setValue(1);
      tabContentOffsetY.setValue(0);
      return;
    }
    tabContentOpacity.setValue(0.4);
    tabContentOffsetY.setValue(8);
    Animated.parallel([
      Animated.timing(tabContentOpacity, {
        toValue: 1,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(tabContentOffsetY, {
        toValue: 0,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeView]);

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
    if (!currentTrack) return;
    let cancelled = false;
    const requestedTrackId = currentTrack.id;
    setIsLoadingLyrics(true);
    setLyrics('');
    setLyricsTrackId(null);

    MusicSearchService.getLyrics(
      currentTrack.title,
      currentTrack.artist,
      currentTrack.duration || durationRef.current
    )
      .then((res) => {
        if (cancelled) return;
        setLyrics(res.lyrics || '');
        setLyricsTrackId(requestedTrackId);
      })
      .catch(() => {
        if (cancelled) return;
        setLyrics('');
        setLyricsTrackId(requestedTrackId);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLyrics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  const currentDisplayPos = isScrubbing
    ? scrubPosition
    : optimisticSeekPos !== null
      ? optimisticSeekPos
      : position;
  const progressPercent = duration > 0 ? Math.min((currentDisplayPos / duration) * 100, 100) : 0;

  const calculateScrubPosition = (pageX: number) => {
    const startX = sliderLayoutXRef.current;
    const width = sliderWidthRef.current || SCREEN_WIDTH - 48;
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
        } catch { }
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

  const parsedLyrics = React.useMemo(() => {
    if (!currentTrack || lyricsTrackId !== currentTrack.id) return [];
    return parseLRC(lyrics, currentTrack.duration || duration);
  }, [lyrics, lyricsTrackId, currentTrack?.id, currentTrack?.duration, duration]);
  const isLrcSynced = parsedLyrics.some((l) => l.time >= 0);

  let activeLineIndex = -1;
  if (isLrcSynced && parsedLyrics.length > 0) {
    const effectiveTime = currentDisplayPos + 0.08;
    if (effectiveTime >= parsedLyrics[0].time) {
      for (let i = 0; i < parsedLyrics.length; i++) {
        if (parsedLyrics[i].time <= effectiveTime) {
          activeLineIndex = i;
        } else {
          break;
        }
      }
    }
  }

  useEffect(() => {
    if (
      activeView === 'lyrics' &&
      activeLineIndex >= 0 &&
      lyricsScrollRef.current &&
      !isUserDraggingLyrics
    ) {
      const measuredY = lineOffsetsRef.current[activeLineIndex];
      const centerOffset = Math.round(lyricsViewportHeight * 0.34);
      const targetY =
        measuredY !== undefined
          ? Math.max(0, measuredY - centerOffset)
          : Math.max(0, activeLineIndex * 58 - centerOffset);
      lyricsScrollRef.current.scrollTo({
        y: targetY,
        animated: !reduceMotionRef.current,
      });
    }
  }, [activeView, activeLineIndex, isUserDraggingLyrics, lyricsViewportHeight]);

  useEffect(() => {
    if (!isNowPlayingModalVisible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (longPressedLine) {
        setLongPressedLine(null);
        return true;
      }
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
  }, [isNowPlayingModalVisible, longPressedLine, isLyricCardVisible, isTrackMenuVisible, closeNowPlaying]);

  if (!currentTrack || !shouldRender) return null;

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
        {activeView === 'player' &&
          (activeCanvasUrl ? (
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
                alt=""
              />
              <LinearGradient
                colors={[
                  'rgba(11, 13, 16, 0.22)',
                  'rgba(11, 13, 16, 0.46)',
                  'rgba(11, 13, 16, 0.86)',
                  PALETTE.base,
                ]}
                locations={[0, 0.45, 0.82, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </View>
          ))}

        <View style={styles.container}>
          {/* Header Bar */}
          <View style={styles.header}>
            <TouchableOpacity
              activeOpacity={0.72}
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
            </View>

            <TouchableOpacity
              activeOpacity={0.72}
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
                <View style={styles.artworkContainer}>
                  <View style={styles.artworkFrame}>
                    <Image
                      source={{
                        uri: resolvedNowPlayingArtwork,
                        cache: 'force-cache',
                      }}
                      style={styles.artworkImage}
                      alt={`Sampul ${currentTrack.title}`}
                      onError={() => setImageFailed(true)}
                    />
                  </View>
                </View>

                <View style={styles.trackInfoSection}>
                  <View style={styles.titleWrapper}>
                    <Text numberOfLines={1} style={styles.trackTitle}>
                      {currentTrack.title}
                    </Text>
                    <TouchableOpacity
                      activeOpacity={0.74}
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
                    activeOpacity={0.74}
                    onPress={toggleLikeCurrentTrack}
                    accessibilityRole="button"
                    accessibilityLabel={isLiked ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                    style={styles.likeHeartBtn}
                  >
                    <Heart
                      size={24}
                      color={isLiked ? PALETTE.steelAccent : PALETTE.textSecondary}
                      fill={isLiked ? PALETTE.steelAccent : 'transparent'}
                    />
                  </TouchableOpacity>
                </View>

                <View style={styles.progressSection}>
                  <View
                    onLayout={handleSliderLayout}
                    {...sliderPanResponder.panHandlers}
                    style={styles.sliderTouchTarget}
                    accessibilityRole="adjustable"
                    accessibilityLabel="Posisi pemutaran lagu"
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

                <View style={styles.controlsDeck}>
                  <TactileButton
                    onPress={toggleShuffle}
                    style={styles.deckAuxBtn}
                    accessibilityLabel={isShuffleEnabled ? 'Matikan acak lagu' : 'Aktifkan acak lagu'}
                    accessibilityState={{ selected: isShuffleEnabled }}
                  >
                    <View style={styles.auxToggleInner}>
                      <Shuffle
                        size={22}
                        color={isShuffleEnabled ? PALETTE.steelAccent : PALETTE.textMuted}
                      />
                      {isShuffleEnabled && <View style={styles.activeToggleIndicator} />}
                    </View>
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
                    <LinearGradient
                      colors={GRADIENTS.chromeButton.colors as any}
                      start={GRADIENTS.chromeButton.start}
                      end={GRADIENTS.chromeButton.end}
                      style={styles.mainPlayBtn}
                    >
                      {isLoadingTrack && !isPlaying ? (
                        <ActivityIndicator size="large" color={PALETTE.accentInk} />
                      ) : isPlaying ? (
                        <Pause size={32} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
                      ) : (
                        <Play size={32} color={PALETTE.accentInk} fill={PALETTE.accentInk} style={{ marginLeft: 3 }} />
                      )}
                    </LinearGradient>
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
                    accessibilityState={{ selected: repeatMode !== 'off' }}
                  >
                    <View style={styles.auxToggleInner}>
                      {repeatMode === 'track' ? (
                        <Repeat1 size={22} color={PALETTE.steelAccent} />
                      ) : (
                        <Repeat
                          size={22}
                          color={repeatMode === 'queue' ? PALETTE.steelAccent : PALETTE.textMuted}
                        />
                      )}
                      {repeatMode !== 'off' && <View style={styles.activeToggleIndicator} />}
                    </View>
                  </TactileButton>
                </View>
              </View>
            ) : (
              <View style={styles.lyricsScreenContainer}>
                <View style={styles.lyricsMiniHeader}>
                  <Image
                    source={{ uri: resolvedNowPlayingArtwork, cache: 'force-cache' }}
                    style={styles.lyricsMiniArt}
                    alt={`Sampul ${currentTrack.title}`}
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
                    activeOpacity={0.74}
                    onPress={toggleLikeCurrentTrack}
                    accessibilityRole="button"
                    accessibilityLabel={isLiked ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                    style={styles.lyricsMiniIconBtn}
                  >
                    <Heart
                      size={20}
                      color={isLiked ? PALETTE.steelAccent : PALETTE.textSecondary}
                      fill={isLiked ? PALETTE.steelAccent : 'transparent'}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={togglePlayPause}
                    accessibilityRole="button"
                    accessibilityLabel={isPlaying ? 'Jeda lagu' : 'Putar lagu'}
                    style={styles.lyricsMiniPlayBtn}
                  >
                    {isPlaying ? (
                      <Pause size={18} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
                    ) : (
                      <Play size={18} color={PALETTE.accentInk} fill={PALETTE.accentInk} style={{ marginLeft: 2 }} />
                    )}
                  </TouchableOpacity>
                </View>

                <View
                  style={styles.fullLyricsViewport}
                  onLayout={(e) => {
                    const h = e.nativeEvent.layout.height;
                    if (h > 100) setLyricsViewportHeight(h);
                  }}
                >
                  {isLoadingLyrics ? (
                    <View style={styles.lyricsCenterNotice}>
                      <ActivityIndicator size="small" color={PALETTE.accent} />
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
                        <View style={{ height: Math.round(lyricsViewportHeight * 0.22) }} />

                        <Text style={styles.lyricsHintText}>
                          Tekan lama baris lirik untuk buat Card Lirik
                        </Text>

                        {parsedLyrics.map((line, idx) => (
                          <AppleMusicLyricLine
                            key={`${line.id}_${idx}`}
                            text={line.text}
                            words={line.words}
                            isActive={activeLineIndex === idx}
                            isPast={activeLineIndex >= 0 && idx < activeLineIndex}
                            isPlaying={isPlaying}
                            startTime={line.time}
                            endTime={line.endTime}
                            currentTime={currentDisplayPos}
                            distance={activeLineIndex >= 0 ? Math.abs(idx - activeLineIndex) : 2}
                            isInteractive={line.time >= 0}
                            onLayoutLine={(y) => {
                              lineOffsetsRef.current[idx] = y;
                            }}
                            onPress={() => handleLyricLinePress(line)}
                            onLongPress={() => setLongPressedLine({ index: idx, text: line.text })}
                          />
                        ))}

                        <View style={{ height: Math.round(lyricsViewportHeight * 0.45) }} />
                      </ScrollView>

                      <LinearGradient
                        colors={[PALETTE.base, 'rgba(11, 13, 16, 0.72)', 'transparent']}
                        style={styles.fullTopVignette}
                        pointerEvents="none"
                      />

                      <LinearGradient
                        colors={['transparent', 'rgba(11, 13, 16, 0.72)', PALETTE.base]}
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

      {longPressedLine && (
        <View style={styles.lyricActionBackdrop}>
          <TouchableOpacity
            activeOpacity={1}
            style={StyleSheet.absoluteFill}
            onPress={() => setLongPressedLine(null)}
            accessibilityLabel="Tutup menu lirik"
          />
          <View style={styles.lyricActionSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.lyricActionLabel}>Baris lirik dipilih</Text>
            <Text numberOfLines={3} style={styles.lyricActionQuote}>
              &quot;{longPressedLine.text}&quot;
            </Text>

            <TouchableOpacity
              activeOpacity={0.84}
              onPress={() => {
                setInitialCardLineIndex(longPressedLine.index);
                setLongPressedLine(null);
                setIsLyricCardVisible(true);
              }}
              accessibilityRole="button"
              style={styles.lyricActionPrimaryBtn}
            >
              <Text style={styles.lyricActionPrimaryText}>Buat Card Lirik</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.76}
              onPress={() => setLongPressedLine(null)}
              accessibilityRole="button"
              style={styles.lyricActionCancelBtn}
            >
              <Text style={styles.lyricActionCancelText}>Batal</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {currentTrack && (
        <LyricCardModal
          visible={isLyricCardVisible}
          track={currentTrack}
          artworkUrl={resolvedNowPlayingArtwork}
          lyrics={parsedLyrics}
          initialSelectedIndex={initialCardLineIndex}
          onClose={() => {
            setIsLyricCardVisible(false);
            setInitialCardLineIndex(null);
          }}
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
    opacity: 0.82,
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
    paddingHorizontal: SPACING.md,
    paddingBottom: 10,
    zIndex: 20,
  },
  headerBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  modeSwitcherPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 24, 29, 0.88)',
    borderRadius: RADIUS.full,
    padding: 3,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  modeTab: {
    minWidth: 56,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabActive: {
    backgroundColor: PALETTE.accent,
  },
  modeTabText: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textSecondary,
  },
  modeTabTextActive: {
    color: PALETTE.accentInk,
    fontWeight: TYPE_WEIGHT.bold,
  },
  lyricsHintText: {
    fontSize: 12,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textMuted,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  lyricActionBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(9, 12, 16, 0.72)',
    justifyContent: 'flex-end',
    zIndex: 9999,
    elevation: 40,
  },
  lyricActionSheet: {
    backgroundColor: PALETTE.surfaceElevated,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: PALETTE.borderStrong,
    paddingHorizontal: SPACING.xl,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 38 : 28,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: PALETTE.borderStrong,
    alignSelf: 'center',
    marginBottom: 14,
  },
  lyricActionLabel: {
    fontSize: 12,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textMuted,
    marginBottom: 6,
  },
  lyricActionQuote: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    marginBottom: 18,
  },
  lyricActionPrimaryBtn: {
    minHeight: 48,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  lyricActionPrimaryText: {
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
  lyricActionCancelBtn: {
    minHeight: 46,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricActionCancelText: {
    fontSize: 14.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textSecondary,
  },
  playerBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingBottom: Platform.OS === 'ios' ? 38 : 30,
  },
  artworkContainer: {
    marginTop: SPACING.sm,
    marginBottom: 10,
    alignItems: 'center',
  },
  artworkFrame: {
    width: ARTWORK_SIZE,
    height: ARTWORK_SIZE,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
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
    paddingHorizontal: SPACING.xxl,
    marginBottom: 6,
  },
  titleWrapper: {
    flex: 1,
    marginRight: 10,
    alignItems: 'flex-start',
  },
  trackTitle: {
    fontSize: 22,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.4,
  },
  artistPressable: {
    minHeight: 32,
    justifyContent: 'center',
  },
  trackArtist: {
    fontSize: 15,
    color: PALETTE.steelAccent,
    marginTop: 2,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  likeHeartBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressSection: {
    width: '100%',
    paddingHorizontal: SPACING.xxl,
    marginBottom: SPACING.xs,
  },
  sliderTouchTarget: {
    paddingVertical: 14,
  },
  sliderTouchTargetCompact: {
    paddingVertical: 10,
  },
  trackBackground: {
    height: 5,
    backgroundColor: 'rgba(231, 235, 237, 0.18)',
    borderRadius: 3,
    position: 'relative',
    overflow: 'visible',
  },
  trackFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: PALETTE.steelAccent,
  },
  sliderThumb: {
    position: 'absolute',
    top: -5.5,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: PALETTE.textPrimary,
  },
  sliderThumbActive: {
    transform: [{ scale: 1.35 }],
    backgroundColor: PALETTE.accent,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
  },
  timeText: {
    fontSize: 12,
    color: PALETTE.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  controlsDeck: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: SPACING.xxl,
    marginBottom: 10,
  },
  deckAuxBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  auxToggleInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeToggleIndicator: {
    width: 16,
    height: 2,
    borderRadius: 1,
    backgroundColor: PALETTE.steelAccent,
    marginTop: 4,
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
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  lyricsMiniArt: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: PALETTE.surface,
  },
  lyricsMiniMeta: {
    flex: 1,
    marginLeft: SPACING.md,
    marginRight: SPACING.sm,
  },
  lyricsMiniTitle: {
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  lyricsMiniArtist: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textSecondary,
    marginTop: 2,
  },
  lyricsMiniIconBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsMiniPlayBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PALETTE.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: SPACING.xs,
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
    paddingHorizontal: SPACING.xxl,
    paddingTop: 6,
    paddingBottom: Platform.OS === 'ios' ? 28 : 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PALETTE.border,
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
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  lyricsNoticeText: {
    fontSize: 13.5,
    color: PALETTE.textSecondary,
    marginTop: SPACING.sm,
    textAlign: 'center',
  },
});
