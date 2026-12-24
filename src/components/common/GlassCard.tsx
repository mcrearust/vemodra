import React, { ReactNode } from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { PALETTE, RADIUS } from '../../theme/colors';
import { TactileButton } from './TactileButton';

interface GlassCardProps {
  children: ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
  variant?: 'surface' | 'glass';
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  style,
  onPress,
  variant = 'surface',
}) => {
  const baseCardStyle = [
    styles.card,
    variant === 'glass' ? styles.glass : styles.surface,
    style,
  ];

  if (onPress) {
    return (
      <TactileButton onPress={onPress}>
        <View style={baseCardStyle}>{children}</View>
      </TactileButton>
    );
  }

  return <View style={baseCardStyle}>{children}</View>;
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: PALETTE.border,
    overflow: 'hidden',
  },
  surface: {
    backgroundColor: PALETTE.surface,
  },
  glass: {
    backgroundColor: PALETTE.surfaceElevated,
  },
});
