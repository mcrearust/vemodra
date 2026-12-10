import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Image from '../common/ArtworkImage';
import { Music, MoreVertical } from 'lucide-react-native';
import { Track } from '../../types/music';
import { PALETTE } from '../../theme/colors';
import { TactileButton } from '../common/TactileButton';
import { PlayerManager } from '../../services/audio/playerManager';

interface TrackListItemProps {
  track: Track;
  isActive?: boolean;
  isPlaying?: boolean;
  onPress: () => void;
  onMorePress?: (track: Track) => void;
  onLikePress?: () => void;
  isLiked?: boolean;
}

const formatDuration = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

export const TrackListItem: React.FC<TrackListItemProps> = React.memo(({
  track,
  isActive = false,
  isPlaying = false,
  onPress,
  onMorePress,
  onLikePress,
}) => {
  const [imageFailed, setImageFailed] = React.useState(false);

  // Smart bulletproof artwork fallback:
  // 1. Genuine track artwork if present and not outdated generic stock
  // 2. YouTube high-quality video thumbnail if yt_ track
  // 3. Fallback placeholder icon
  const resolvedArtwork = React.useMemo(() => {
    if (!imageFailed && track.artwork && !track.artwork.includes('photo-1511671782779-c97d3d27a1d4')) {
      return track.artwork;
    }
    if (track.id?.startsWith('yt_')) {
      return `https://i.ytimg.com/vi/${track.id.replace('yt_', '')}/hqdefault.jpg`;
    }
    return !imageFailed ? track.artwork : undefined;
  }, [track.artwork, track.id, imageFailed]);

  const handleMore = () => {
    if (onMorePress) {
      onMorePress(track);
    } else if (onLikePress) {
      onLikePress();
    }
  };

  return (
    <View
      style={[
        styles.container,
        isActive && styles.activeContainer,
      ]}
    >
      {isActive && <View style={styles.activeLeftEdge} />}

      <TouchableOpacity
        activeOpacity={0.7}
        onPressIn={() => PlayerManager.prewarmTrack(track)}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${track.title} oleh ${track.artist}`}
        style={styles.trackMainTouch}
      >
        <View style={styles.imageWrapper}>
          {resolvedArtwork ? (
            <Image
              source={{ uri: resolvedArtwork, cache: 'force-cache' }}
              style={styles.artwork}
              onError={() => setImageFailed(true)}
            />
          ) : (
            <View style={styles.placeholderArtwork}>
              <Music size={20} color={PALETTE.zincMuted} />
            </View>
          )}
        </View>

        <View style={styles.infoWrapper}>
          <Text
            numberOfLines={1}
            style={[
              styles.title,
              isActive && styles.activeTitle,
            ]}
          >
            {track.title}
          </Text>
          <View style={styles.subtitleRow}>
            {isActive && (
              <Text style={styles.activeStateText}>
                {isPlaying ? 'Diputar' : 'Dijeda'} ·
              </Text>
            )}
            <Text
              numberOfLines={1}
              style={styles.artist}
            >
              {track.artist} {track.album ? `• ${track.album}` : ''}
            </Text>
          </View>
        </View>

        <Text style={styles.duration}>
          {formatDuration(track.duration)}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        activeOpacity={0.6}
        onPress={handleMore}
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
  container: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginVertical: 2,
  },
  trackMainTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
  },
  activeContainer: {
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
  imageWrapper: {
    position: 'relative',
    width: 48,
    height: 48,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: PALETTE.editorialSurface,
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
    backgroundColor: PALETTE.editorialSurface,
  },
  infoWrapper: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  activeTitle: {
    color: PALETTE.coralAccent,
    fontWeight: '700',
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  activeStateText: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.coralAccent,
  },
  artist: {
    flex: 1,
    fontSize: 12.5,
    color: PALETTE.zincMuted,
  },
  duration: {
    fontSize: 12,
    color: PALETTE.zincMuted,
    fontVariant: ['tabular-nums'],
    marginRight: 2,
  },
  moreButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
});
