import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Image from '../common/ArtworkImage';
import { Music, MoreVertical } from 'lucide-react-native';
import { Track } from '../../types/music';
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';
import { PlayerManager } from '../../services/audio/playerManager';

interface EditorialTrackRowProps {
  rank: number;
  track: Track;
  isActive: boolean;
  isPlaying: boolean;
  isLast?: boolean;
  onPress: () => void;
  onMorePress: (track: Track) => void;
}

const formatDuration = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

/**
 * Numbered track row inside the Forged Studio Machined Chart Deck (02-10).
 */
export const EditorialTrackRow: React.FC<EditorialTrackRowProps> = React.memo(({
  rank,
  track,
  isActive,
  isPlaying,
  isLast = false,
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

  const rankLabel = rank < 10 ? `0${rank}` : String(rank);

  return (
    <View
      style={[
        styles.rowWrapper,
        !isLast && styles.rowDivider,
        isActive && styles.rowActive,
      ]}
    >
      {isActive && <View style={styles.activeLeftEdge} />}

      <TouchableOpacity
        activeOpacity={0.74}
        onPressIn={() => PlayerManager.prewarmTrack(track)}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${rankLabel}. ${track.title} oleh ${track.artist}`}
        style={styles.mainTouch}
      >
        <Text style={[styles.rankText, isActive && styles.rankTextActive]}>
          {rankLabel}
        </Text>

        <View style={styles.artworkBox}>
          {resolvedArtwork ? (
            <Image
              source={{ uri: resolvedArtwork, cache: 'force-cache' }}
              style={styles.artworkImage}
              alt={`Sampul ${track.title}`}
              onError={() => setImageFailed(true)}
            />
          ) : (
            <View style={styles.placeholderArtwork}>
              <Music size={18} color={PALETTE.textMuted} />
            </View>
          )}
        </View>

        <View style={styles.infoColumn}>
          <Text numberOfLines={1} style={[styles.titleText, isActive && styles.titleTextActive]}>
            {track.title}
          </Text>
          <View style={styles.subtitleRow}>
            {isActive && (
              <Text style={styles.stateLabel}>
                {isPlaying ? 'Diputar' : 'Dijeda'}
              </Text>
            )}
            <Text numberOfLines={1} style={styles.artistText}>
              {isActive ? `· ${track.artist}` : track.artist}
            </Text>
          </View>
        </View>

        {track.duration > 0 && (
          <Text style={styles.durationText}>{formatDuration(track.duration)}</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        activeOpacity={0.68}
        onPress={() => onMorePress(track)}
        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        accessibilityRole="button"
        accessibilityLabel={`Menu opsi untuk ${track.title}`}
        style={styles.moreButton}
      >
        <MoreVertical size={17} color={PALETTE.textMuted} />
      </TouchableOpacity>
    </View>
  );
});

const styles = StyleSheet.create({
  rowWrapper: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 66,
    paddingLeft: 14,
    paddingRight: SPACING.xs,
    paddingVertical: SPACING.sm,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  rowActive: {
    backgroundColor: PALETTE.steelSubtle,
  },
  activeLeftEdge: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 3,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: PALETTE.steelAccent,
  },
  mainTouch: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
  },
  rankText: {
    width: 24,
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textMuted,
    fontVariant: ['tabular-nums'],
  },
  rankTextActive: {
    color: PALETTE.steelAccent,
    fontWeight: TYPE_WEIGHT.bold,
  },
  artworkBox: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
    backgroundColor: PALETTE.surfaceElevated,
    marginLeft: SPACING.xs,
  },
  artworkImage: {
    width: '100%',
    height: '100%',
  },
  placeholderArtwork: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.surfaceElevated,
  },
  infoColumn: {
    flex: 1,
    minWidth: 0,
    marginLeft: SPACING.md,
    marginRight: SPACING.sm,
  },
  titleText: {
    fontSize: 14.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  titleTextActive: {
    color: PALETTE.steelAccent,
    fontWeight: TYPE_WEIGHT.bold,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  stateLabel: {
    fontSize: 11.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.steelAccent,
  },
  artistText: {
    flex: 1,
    fontSize: 12.5,
    color: PALETTE.textMuted,
  },
  durationText: {
    fontSize: 11.5,
    color: PALETTE.textMuted,
    fontVariant: ['tabular-nums'],
    marginRight: 2,
  },
  moreButton: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
