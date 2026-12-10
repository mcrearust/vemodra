import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Image from '../common/ArtworkImage';
import { LinearGradient } from 'expo-linear-gradient';
import { Play, Pause, MoreVertical, Music } from 'lucide-react-native';
import { Track } from '../../types/music';
import { PALETTE } from '../../theme/colors';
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
 * Editorial focal-point hero card for the #1 ranked track on Beranda.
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
      activeOpacity={0.88}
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
          onError={() => setImageFailed(true)}
        />
      ) : (
        <View style={styles.placeholderBg}>
          <Music size={48} color={PALETTE.zincMuted} />
        </View>
      )}

      {/* Multi-stop dark scrim guarantees >= 4.5:1 text contrast over bright covers */}
      <LinearGradient
        colors={['rgba(9, 8, 13, 0.28)', 'rgba(9, 8, 13, 0.68)', 'rgba(9, 8, 13, 0.96)']}
        locations={[0, 0.45, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.overlayContent}>
        <View style={styles.topRow}>
          <View style={styles.indexTag}>
            <Text style={styles.indexNumber}>01</Text>
            <Text style={styles.indexLabel}>{sectionLabel}</Text>
          </View>

          <TouchableOpacity
            onPress={() => onMorePress(track)}
            activeOpacity={0.7}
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
              {track.artist}{track.album ? ` • ${track.album}` : ''}
            </Text>
          </View>

          <TouchableOpacity
            onPressIn={() => PlayerManager.prewarmTrack(track)}
            onPress={onPress}
            activeOpacity={0.82}
            style={styles.playButton}
            accessibilityRole="button"
            accessibilityLabel={isActive && isPlaying ? `Jeda ${track.title}` : `Putar ${track.title}`}
          >
            {isActive && isPlaying ? (
              <Pause size={16} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
            ) : (
              <Play size={16} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
            )}
            <Text style={styles.playButtonText}>
              {isActive && isPlaying ? 'Jeda' : 'Putar'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 18,
    height: 224,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  cardActive: {
    borderColor: PALETTE.coralAccent,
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
    backgroundColor: PALETTE.editorialSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayContent: {
    flex: 1,
    justifyContent: 'space-between',
    padding: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  indexTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(9, 8, 13, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  indexNumber: {
    fontSize: 13,
    fontWeight: '800',
    color: PALETTE.coralAccent,
    fontVariant: ['tabular-nums'],
  },
  indexLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  moreButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(9, 8, 13, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  metaColumn: {
    flex: 1,
  },
  titleText: {
    fontSize: 21,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.4,
    lineHeight: 26,
  },
  artistText: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '500',
    color: PALETTE.zincSoft,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: PALETTE.coralAccent,
  },
  playButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: PALETTE.coralInk,
  },
});
