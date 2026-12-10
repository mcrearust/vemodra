import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Image from '../common/ArtworkImage';
import { Music, MoreVertical } from 'lucide-react-native';
import { Track } from '../../types/music';
import { PALETTE } from '../../theme/colors';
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
 * Numbered chart-style track row (02 to 10) for Beranda.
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
      {/* Left accent bar marks real active playback state */}
      {isActive && <View style={styles.activeLeftEdge} />}

      <TouchableOpacity
        activeOpacity={0.75}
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
              onError={() => setImageFailed(true)}
            />
          ) : (
            <View style={styles.placeholderArtwork}>
              <Music size={18} color={PALETTE.zincMuted} />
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
                {isPlaying ? 'Diputar' : 'Dijeda'} ·
              </Text>
            )}
            <Text numberOfLines={1} style={styles.artistText}>
              {track.artist}
            </Text>
          </View>
        </View>

        <Text style={styles.durationText}>{formatDuration(track.duration)}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        activeOpacity={0.65}
        onPress={() => onMorePress(track)}
        accessibilityRole="button"
        accessibilityLabel={`Menu opsi untuk ${track.title}`}
        style={styles.moreButton}
      >
        <MoreVertical size={18} color={PALETTE.zincMuted} />
      </TouchableOpacity>
    </View>
  );
});

const styles = StyleSheet.create({
  rowWrapper: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    paddingLeft: 18,
    paddingRight: 8,
    paddingVertical: 10,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  rowActive: {
    backgroundColor: 'rgba(251, 103, 57, 0.08)',
  },
  activeLeftEdge: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 3,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: PALETTE.coralAccent,
  },
  mainTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
  },
  rankText: {
    width: 26,
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.zincMuted,
    fontVariant: ['tabular-nums'],
  },
  rankTextActive: {
    color: PALETTE.coralAccent,
    fontWeight: '800',
  },
  artworkBox: {
    width: 48,
    height: 48,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: PALETTE.editorialSurface,
    marginLeft: 4,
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
    backgroundColor: PALETTE.editorialSurface,
  },
  infoColumn: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  titleText: {
    fontSize: 15,
    fontWeight: '600',
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  titleTextActive: {
    color: PALETTE.coralAccent,
    fontWeight: '700',
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  stateLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.coralAccent,
  },
  artistText: {
    flex: 1,
    fontSize: 13,
    color: PALETTE.zincMuted,
  },
  durationText: {
    fontSize: 12,
    color: PALETTE.zincMuted,
    fontVariant: ['tabular-nums'],
    marginRight: 4,
  },
  moreButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
});
