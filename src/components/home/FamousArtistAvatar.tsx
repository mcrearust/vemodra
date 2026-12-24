import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Image from '../common/ArtworkImage';
import { FamousArtistItem } from '../../data/famousArtists';
import { PALETTE, SPACING, TYPE_WEIGHT } from '../../theme/colors';

interface FamousArtistAvatarProps {
  artist: FamousArtistItem;
  onPress: (name: string) => void;
}

export const FamousArtistAvatar: React.FC<FamousArtistAvatarProps> = React.memo(({
  artist,
  onPress,
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  const initials = artist.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <TouchableOpacity
      activeOpacity={0.78}
      onPress={() => onPress(artist.name)}
      accessibilityRole="button"
      accessibilityLabel={`Buka profil artis ${artist.name}`}
      style={styles.artistCard}
    >
      <View style={styles.avatarWrapper}>
        {!imageFailed && artist.artwork ? (
          <Image
            source={{ uri: artist.artwork, cache: 'force-cache' }}
            style={styles.avatarImage}
            alt={`Foto ${artist.name}`}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <View style={styles.fallbackCircle}>
            <Text style={styles.fallbackInitials}>{initials}</Text>
          </View>
        )}
      </View>
      <Text style={styles.artistName} numberOfLines={2}>
        {artist.name}
      </Text>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  artistCard: {
    alignItems: 'center',
    marginRight: 14,
    width: 78,
    minHeight: 48,
  },
  avatarWrapper: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 36,
  },
  fallbackCircle: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.surfaceElevated,
  },
  fallbackInitials: {
    fontSize: 20,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  artistName: {
    marginTop: SPACING.sm,
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textSecondary,
    textAlign: 'center',
    lineHeight: 17,
  },
});
