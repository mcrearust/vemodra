import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Image from '../common/ArtworkImage';
import { LinearGradient } from 'expo-linear-gradient';
import { Play, Pause, MoreVertical, Music } from 'lucide-react-native';
import { Track } from '../../types/music';
import { GRADIENTS, PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';
import { PlayerManager } from '../../services/audio/playerManager';

interface SpotlightTrackCardProps {
  track: Track;
  sectionLabel: string;
  isActive: boolean;
  isPlaying: boolean;
  onPress: () => void;
  onMorePress: (track: Track) => void;
}

/**
 * Focal album sleeve card for the #1 ranked track on Beranda.
 */
export const SpotlightTrackCard: React.FC<SpotlightTrackCardProps> = React.memo(({
  track,
  sectionLabel,
  isActive,
  isPlaying,
  onPress,
  onMorePress,
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [track.id, track.artwork]);

  const resolvedArtwork = useMemo(() => {
    if (!imageFailed && track.artwork && !track.artwork.includes('photo-1511671782779-c97d3d27a1d4')) {
      return track.artwork;
    }
    if (track.id?.startsWith('yt_')) {
      return `https://i.ytimg.com/vi/${track.id.replace('yt_', '')}/hqdefault.jpg`;
    }
    return !imageFailed ? track.artwork : undefined;
  }, [track.artwork, track.id, imageFailed]);

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPressIn={() => PlayerManager.prewarmTrack(track)}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Putar sorotan utama ${track.title} oleh ${track.artist}`}
      style={[styles.card, isActive && styles.cardActive]}
    >
      {resolvedArtwork ? (
        <Image
          source={{ uri: resolvedArtwork, cache: 'force-cache' }}
          style={styles.coverImage}
          resizeMode="cover"
          alt={`Sampul ${track.title}`}
          onError={() => setImageFailed(true)}
        />
      ) : (
        <View style={styles.placeholderBg}>
          <Music size={48} color={PALETTE.textMuted} />
        </View>
      )}

      <LinearGradient
        colors={[PALETTE.scrimTop, PALETTE.scrimMid, PALETTE.scrimBottom]}
        locations={[0, 0.48, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.overlayContent}>
        <View style={styles.topRow}>
          <View style={styles.indexTag}>
            <Text style={styles.indexNumber}>01</Text>
            <Text style={styles.indexDivider}>·</Text>
            <Text style={styles.indexLabel}>{sectionLabel}</Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.74}
            onPress={() => onMorePress(track)}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            style={styles.moreButton}
            accessibilityRole="button"
            accessibilityLabel={`Opsi untuk ${track.title}`}
          >
            <MoreVertical size={18} color={PALETTE.textPrimary} />
          </TouchableOpacity>
        </View>

        <View style={styles.bottomRow}>
          <View style={styles.metaColumn}>
            <Text numberOfLines={2} style={styles.titleText}>
              {track.title}
            </Text>
            <Text numberOfLines={1} style={styles.artistText}>
              {track.artist}
              {track.album ? ` · ${track.album}` : ''}
            </Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.82}
            onPressIn={() => PlayerManager.prewarmTrack(track)}
            onPress={onPress}
            style={styles.playButtonWrap}
            accessibilityRole="button"
            accessibilityLabel={isActive && isPlaying ? `Jeda ${track.title}` : `Putar ${track.title}`}
          >
            <LinearGradient
              colors={GRADIENTS.chromeButton.colors as any}
              start={GRADIENTS.chromeButton.start}
              end={GRADIENTS.chromeButton.end}
              style={styles.playButton}
            >
              {isActive && isPlaying ? (
                <Pause size={15} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
              ) : (
                <Play size={15} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
              )}
              <Text style={styles.playButtonText}>
                {isActive && isPlaying ? 'Jeda' : 'Putar'}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  card: {
    marginHorizontal: SPACING.lg,
    height: 236,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  cardActive: {
    borderColor: PALETTE.steelAccent,
  },
  coverImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  placeholderBg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: PALETTE.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayContent: {
    flex: 1,
    justifyContent: 'space-between',
    padding: SPACING.lg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  indexTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(9, 12, 16, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  indexNumber: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.steelAccent,
    fontVariant: ['tabular-nums'],
  },
  indexDivider: {
    fontSize: 12,
    color: PALETTE.textMuted,
  },
  indexLabel: {
    fontSize: 12,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  moreButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(9, 12, 16, 0.68)',
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  metaColumn: {
    flex: 1,
    minWidth: 0,
  },
  titleText: {
    fontSize: 22,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.4,
    lineHeight: 27,
  },
  artistText: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textSecondary,
  },
  playButtonWrap: {
    borderRadius: RADIUS.md,
    overflow: 'hidden',
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
  },
  playButtonText: {
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
});
