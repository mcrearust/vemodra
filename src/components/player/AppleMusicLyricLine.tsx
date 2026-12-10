import React, { useEffect } from 'react';
import { Text, StyleSheet, TouchableOpacity } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { PALETTE } from '../../theme/colors';

interface AppleMusicLyricLineProps {
  text: string;
  isActive: boolean;
  distance: number;
  isInteractive: boolean;
  onLayoutLine: (y: number) => void;
  onPress: () => void;
}

/**
 * Apple Music-inspired synced lyric line with generous editorial typography
 * and smooth optical scale/opacity transitions following the vocalist.
 */
export const AppleMusicLyricLine: React.FC<AppleMusicLyricLineProps> = React.memo(({
  text,
  isActive,
  distance,
  isInteractive,
  onLayoutLine,
  onPress,
}) => {
  const targetOpacity = isActive ? 1 : distance === 1 ? 0.76 : 0.60;
  const targetScale = isActive ? 1.03 : 0.97;

  const opacity = useSharedValue(targetOpacity);
  const scale = useSharedValue(targetScale);

  useEffect(() => {
    opacity.value = withTiming(targetOpacity, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
    scale.value = withTiming(targetScale, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
  }, [targetOpacity, targetScale]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <TouchableOpacity
      activeOpacity={isInteractive ? 0.72 : 1}
      disabled={!isInteractive}
      onLayout={(e) => onLayoutLine(e.nativeEvent.layout.y)}
      onPress={onPress}
      accessibilityRole={isInteractive ? 'button' : 'text'}
      style={[
        styles.lineButton,
        isActive && styles.lineButtonActive,
      ]}
    >
      <Animated.View style={[styles.animatedWrap, animatedStyle]}>
        <Text
          style={[
            styles.lyricText,
            isActive && styles.lyricTextActive,
          ]}
        >
          {text}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  lineButton: {
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    justifyContent: 'center',
  },
  lineButtonActive: {
    backgroundColor: 'rgba(251, 103, 57, 0.12)',
  },
  animatedWrap: {
    transformOrigin: 'left center',
  },
  lyricText: {
    fontSize: 20,
    lineHeight: 29,
    fontWeight: '700',
    color: PALETTE.zincSoft,
    letterSpacing: -0.2,
  },
  lyricTextActive: {
    fontSize: 24,
    lineHeight: 33,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.4,
  },
});
