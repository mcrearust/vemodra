import React from 'react';
import { View, Text, StyleSheet, Platform, StatusBar } from 'react-native';
import Image from '../common/ArtworkImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { User, History } from 'lucide-react-native';
import { PALETTE } from '../../theme/colors';
import { TactileButton } from '../common/TactileButton';

interface GreetingHeaderProps {
  displayName?: string;
  photoUri: string | null;
  onProfilePress: () => void;
  onHistoryPress: () => void;
}

/**
 * Top bar for Beranda with white-ringed avatar (left), compact Vemodra emblem,
 * and clean transparent history trigger (right).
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
    <View style={[styles.container, { paddingTop: topInset + 4 }]}>
      <TactileButton
        onPress={onProfilePress}
        style={styles.avatarTouchTarget}
        accessibilityLabel="Buka profil pengguna"
      >
        <View style={styles.avatarRing}>
          {photoUri ? (
            <Image source={{ uri: photoUri }} style={styles.avatarImage} />
          ) : (
            <View style={styles.placeholderAvatar}>
              <User size={16} color={PALETTE.textPrimary} />
            </View>
          )}
        </View>
      </TactileButton>

      <View style={styles.brandCenter} accessibilityRole="header">
        <Image
          source={require('../../../assets/logo_transparent.png')}
          style={styles.brandLogo}
          resizeMode="contain"
        />
        <Text style={styles.brandWordmark}>Vemodra</Text>
      </View>

      <TactileButton
        onPress={onHistoryPress}
        style={styles.historyBtn}
        accessibilityLabel="Riwayat pemutaran"
      >
        <History size={20} color={PALETTE.zincSoft} />
      </TactileButton>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  avatarTouchTarget: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  avatarRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    padding: 1.5,
    backgroundColor: '#09080D',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
  },
  placeholderAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
    backgroundColor: PALETTE.editorialSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandLogo: {
    width: 24,
    height: 24,
  },
  brandWordmark: {
    fontSize: 17,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.3,
  },
  historyBtn: {
    minWidth: 44,
    minHeight: 44,
    backgroundColor: 'transparent',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
