import React, { ReactNode } from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GRADIENTS, PALETTE } from '../../theme/colors';

interface GradientBackgroundProps {
  preset?: 'midnightFade' | 'velvetAura' | 'solid';
  children: ReactNode;
  style?: ViewStyle;
}

export const GradientBackground: React.FC<GradientBackgroundProps> = ({
  preset = 'midnightFade',
  children,
  style,
}) => {
  if (preset === 'solid') {
    return (
      <View
        style={[
          { flex: 1, backgroundColor: PALETTE.base },
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  const gradientConfig = GRADIENTS[preset];

  return (
    <LinearGradient
      colors={gradientConfig.colors as any}
      locations={gradientConfig.locations as any}
      start={gradientConfig.start}
      end={gradientConfig.end}
      style={[styles.container, style]}
    >
      {children}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
