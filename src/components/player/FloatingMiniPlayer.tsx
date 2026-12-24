import React, { useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  PanResponder,
  Easing,
  ActivityIndicator,
} from 'react-native';
import Image from '../common/ArtworkImage';
import { Play, Pause, SkipForward, Music, X } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { usePlayerStore, usePlaybackPosition } from '../../store/usePlayerStore';
import { GRADIENTS, PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';
import { TactileButton } from '../common/TactileButton';

interface FloatingMiniPlayerProps {
  bottomOffset?: number;
}

export const FloatingMiniPlayer: React.FC<FloatingMiniPlayerProps> = ({
  bottomOffset = 84,
}) => {
  const {
    currentTrack,
    isPlaying,
    isLoadingTrack,
    togglePlayPause,
    skipNext,
    openNowPlaying,
    dismissPlayer,
  } = usePlayerStore();
  const { position, duration } = usePlaybackPosition();

  const panY = useRef(new Animated.Value(60)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;
  const isDismissingRef = useRef(false);
  const prevTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (currentTrack) {
      if (prevTrackIdRef.current === null) {
        isDismissingRef.current = false;
        panY.setValue(60);
        opacityAnim.setValue(0);
        scaleAnim.setValue(0.95);
        Animated.parallel([
          Animated.spring(panY, {
            toValue: 0,
            tension: 90,
            friction: 9,
            useNativeDriver: true,
          }),
          Animated.timing(opacityAnim, {
            toValue: 1,
            duration: 220,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.spring(scaleAnim, {
            toValue: 1,
            tension: 90,
            friction: 9,
            useNativeDriver: true,
          }),
        ]).start();
      } else {
        isDismissingRef.current = false;
        panY.setValue(0);
        opacityAnim.setValue(1);
        scaleAnim.setValue(1);
      }
      prevTrackIdRef.current = currentTrack.id;
    } else {
      prevTrackIdRef.current = null;
    }
  }, [currentTrack?.id]);

  const animateAndDismiss = useCallback(() => {
    if (isDismissingRef.current) return;
    isDismissingRef.current = true;

    dismissPlayer().catch(() => {});

    Animated.parallel([
      Animated.timing(panY, {
        toValue: 100,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 0,
        duration: 160,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 0.92,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [panY, opacityAnim, scaleAnim, dismissPlayer]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (isDismissingRef.current) return false;
        return gestureState.dy > 10 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.5;
      },
      onPanResponderGrant: () => {
        panY.stopAnimation();
        opacityAnim.stopAnimation();
        scaleAnim.stopAnimation();
      },
      onPanResponderMove: (_, gestureState) => {
        if (isDismissingRef.current) return;
        if (gestureState.dy > 0) {
          panY.setValue(gestureState.dy);
          const progress = Math.min(gestureState.dy / 100, 1);
          opacityAnim.setValue(Math.max(1 - progress * 0.85, 0.15));
          scaleAnim.setValue(Math.max(1 - progress * 0.08, 0.92));
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (isDismissingRef.current) return;
        if (gestureState.dy > 35 || gestureState.vy > 0.45) {
          animateAndDismiss();
        } else {
          Animated.parallel([
            Animated.spring(panY, {
              toValue: 0,
              tension: 100,
              friction: 9,
              useNativeDriver: true,
            }),
            Animated.timing(opacityAnim, {
              toValue: 1,
              duration: 160,
              useNativeDriver: true,
            }),
            Animated.spring(scaleAnim, {
              toValue: 1,
              tension: 100,
              friction: 9,
              useNativeDriver: true,
            }),
          ]).start();
        }
      },
    })
  ).current;

  const [imageFailed, setImageFailed] = React.useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [currentTrack?.id, currentTrack?.artwork]);

  const resolvedMiniArtwork = React.useMemo(() => {
    if (!imageFailed && currentTrack?.artwork && !currentTrack.artwork.includes('photo-1511671782779-c97d3d27a1d4')) {
      return currentTrack.artwork;
    }
    if (currentTrack?.id?.startsWith('yt_')) {
      return `https://i.ytimg.com/vi/${currentTrack.id.replace('yt_', '')}/hqdefault.jpg`;
    }
    return !imageFailed ? currentTrack?.artwork : undefined;
  }, [currentTrack?.artwork, currentTrack?.id, imageFailed]);

  if (!currentTrack) return null;

  const progressPercent = duration > 0 ? Math.min((position / duration) * 100, 100) : 0;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          bottom: bottomOffset,
          opacity: opacityAnim,
          transform: [
            { translateY: panY },
            { scale: scaleAnim },
          ],
        },
      ]}
      {...panResponder.panHandlers}
    >
      {/* Top thin brushed-steel progress line */}
      <View style={styles.progressBarBackground}>
        <LinearGradient
          colors={GRADIENTS.steelProgress.colors as any}
          start={GRADIENTS.steelProgress.start}
          end={GRADIENTS.steelProgress.end}
          style={[
            styles.progressBarFill,
            { width: `${progressPercent}%` },
          ]}
        />
      </View>

      <TactileButton
        onPress={() => {
          if (!isDismissingRef.current) {
            openNowPlaying();
          }
        }}
        style={styles.contentWrapper}
        accessibilityLabel={`Buka pemutar ${currentTrack.title} oleh ${currentTrack.artist}`}
      >
        <View style={styles.innerRow}>
          <View style={styles.artworkContainer}>
            {resolvedMiniArtwork ? (
              <Image
                source={{ uri: resolvedMiniArtwork, cache: 'force-cache' }}
                style={styles.artwork}
                alt={`Sampul ${currentTrack.title}`}
                onError={() => setImageFailed(true)}
              />
            ) : (
              <View style={styles.placeholderArtwork}>
                <Music size={18} color={PALETTE.accent} />
              </View>
            )}
          </View>

          <View style={styles.textContainer}>
            <Text numberOfLines={1} style={styles.title}>
              {currentTrack.title}
            </Text>
            <Text numberOfLines={1} style={styles.artist}>
              {currentTrack.artist}
            </Text>
          </View>

          <View style={styles.actionsContainer}>
            <TactileButton
              onPress={togglePlayPause}
              style={styles.playBtn}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityLabel={isPlaying ? 'Jeda lagu' : 'Putar lagu'}
            >
              {isLoadingTrack && !isPlaying ? (
                <ActivityIndicator size="small" color={PALETTE.accentInk} />
              ) : isPlaying ? (
                <Pause size={16} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
              ) : (
                <Play size={16} color={PALETTE.accentInk} fill={PALETTE.accentInk} style={{ marginLeft: 1.5 }} />
              )}
            </TactileButton>

            <TactileButton
              onPress={skipNext}
              style={styles.iconBtn}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityLabel="Lagu berikutnya"
            >
              <SkipForward size={19} color={PALETTE.textPrimary} />
            </TactileButton>

            <TactileButton
              onPress={animateAndDismiss}
              style={styles.closeBtn}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityLabel="Tutup pemutar mini"
            >
              <X size={17} color={PALETTE.textMuted} />
            </TactileButton>
          </View>
        </View>
      </TactileButton>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    backgroundColor: PALETTE.surfaceElevated,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 10,
  },
  progressBarBackground: {
    height: 2.5,
    backgroundColor: PALETTE.steelSoft,
    width: '100%',
  },
  progressBarFill: {
    height: '100%',
  },
  contentWrapper: {
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  innerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  artworkContainer: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
    backgroundColor: PALETTE.surfaceContainerHigh,
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  placeholderArtwork: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    flex: 1,
    minWidth: 0,
    marginLeft: SPACING.md,
    marginRight: SPACING.sm,
  },
  title: {
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  artist: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  actionsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: PALETTE.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 36,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 34,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
