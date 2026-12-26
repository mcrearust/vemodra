import React, { useEffect, useRef } from 'react';
import {
  Text,
  StyleSheet,
  TouchableOpacity,
  AccessibilityInfo,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { PALETTE, TYPE_WEIGHT } from '../../theme/colors';

export interface LyricWordTiming {
  text: string;
  startRatio: number;
  endRatio: number;
}

interface AppleMusicLyricLineProps {
  text: string;
  words?: LyricWordTiming[];
  isActive: boolean;
  isPast: boolean;
  isPlaying?: boolean;
  startTime?: number;
  endTime?: number;
  currentTime?: number;
  distance: number;
  isInteractive: boolean;
  onLayoutLine?: (y: number) => void;
  onPress: () => void;
  onLongPress?: () => void;
}

/**
 * Smooth whole-line synced lyric row with uniform typography metrics
 * so switching active lines never triggers text re-wrap or scroll jitter.
 */
export const AppleMusicLyricLine: React.FC<AppleMusicLyricLineProps> = React.memo(({
  text,
  isActive,
  isPast,
  distance,
  isInteractive,
  onLayoutLine,
  onPress,
  onLongPress,
}) => {
  const targetOpacity = isActive ? 1 : isPast ? 0.36 : distance === 1 ? 0.56 : 0.34;
  const targetScale = isActive ? 1.03 : 0.97;

  const reduceMotionRef = useRef(false);

  const opacity = useSharedValue(targetOpacity);
  const scale = useSharedValue(targetScale);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotionRef.current = Boolean(enabled);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (reduceMotionRef.current) {
      opacity.value = targetOpacity;
      scale.value = 1;
      return;
    }
    opacity.value = withTiming(targetOpacity, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
    scale.value = withTiming(targetScale, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
  }, [targetOpacity, targetScale, opacity, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <TouchableOpacity
      activeOpacity={isInteractive || onLongPress ? 0.72 : 1}
      delayLongPress={360}
      onLayout={onLayoutLine ? (e) => onLayoutLine(e.nativeEvent.layout.y) : undefined}
      onPress={isInteractive ? onPress : undefined}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityHint={
        onLongPress ? 'Tekan lama untuk membuat Card Lirik dari baris ini' : undefined
      }
      style={styles.lineButton}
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
    minHeight: 46,
    paddingVertical: 11,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  animatedWrap: {
    transformOrigin: 'left center',
  },
  lyricText: {
    fontSize: 22,
    lineHeight: 31,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.3,
  },
  lyricTextActive: {
    color: '#FFFFFF',
  },
});
