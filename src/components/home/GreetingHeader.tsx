import React from 'react';
import { View, Text, StyleSheet, Platform, StatusBar, TouchableOpacity } from 'react-native';
import Image from '../common/ArtworkImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { User, History } from 'lucide-react-native';
import { PALETTE, SPACING, TYPE_WEIGHT } from '../../theme/colors';

interface GreetingHeaderProps {
  displayName?: string;
  photoUri: string | null;
  onProfilePress: () => void;
  onHistoryPress: () => void;
}

/**
 * Asymmetric Forged Studio top bar:
 * Left: Liquid Chrome Vemodra mark + wordmark.
 * Right: Recessed circular History trigger + Metallic-ringed User Avatar.
 */
export const GreetingHeader: React.FC<GreetingHeaderProps> = ({
  photoUri,
  onProfilePress,
  onHistoryPress,
}) => {
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 20
  );

  return (
    <View style={[styles.container, { paddingTop: topInset + SPACING.sm }]}>
      <View style={styles.brandLeft} accessibilityRole="header">
        <Image
          source={require('../../../assets/logo_transparent.png')}
          style={styles.brandLogo}
          resizeMode="contain"
          alt="Logo Vemodra"
        />
        <Text style={styles.brandWordmark}>Vemodra</Text>
      </View>

      <View style={styles.rightActions}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={onHistoryPress}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          style={styles.historyBtn}
          accessibilityRole="button"
          accessibilityLabel="Riwayat pemutaran"
        >
          <History size={18} color={PALETTE.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.78}
          onPress={onProfilePress}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          style={styles.avatarRing}
          accessibilityRole="button"
          accessibilityLabel="Buka profil pengguna"
        >
          {photoUri ? (
            <Image
              source={{ uri: photoUri }}
              style={styles.avatarImage}
              alt="Foto profil"
            />
          ) : (
            <View style={styles.placeholderAvatar}>
              <User size={16} color={PALETTE.textPrimary} />
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandLogo: {
    width: 28,
    height: 28,
  },
  brandWordmark: {
    fontSize: 18,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.4,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  historyBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    padding: 1.5,
    backgroundColor: PALETTE.base,
    borderWidth: 1.5,
    borderColor: PALETTE.borderStrong,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 17,
  },
  placeholderAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: 17,
    backgroundColor: PALETTE.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
