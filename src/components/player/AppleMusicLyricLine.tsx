import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  AccessibilityInfo,
} from 'react-native';
import Animated, {
  SharedValue,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  cancelAnimation,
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
  words: LyricWordTiming[];
  isActive: boolean;
  isPast: boolean;
  isPlaying: boolean;
  startTime: number;
  endTime: number;
  currentTime: number;
  distance: number;
  isInteractive: boolean;
  onLayoutLine?: (y: number) => void;
  onPress: () => void;
  onLongPress?: () => void;
}

interface AnimatedLyricWordProps {
  word: LyricWordTiming;
  lineProgress: SharedValue<number>;
}

const AnimatedLyricWord: React.FC<AnimatedLyricWordProps> = React.memo(({
  word,
  lineProgress,
}) => {
  const wordWidth = useSharedValue(0);

  const wrapperLiftStyle = useAnimatedStyle(() => {
    const denom = Math.max(0.001, word.endRatio - word.startRatio);
    const local = Math.max(0, Math.min(1, (lineProgress.value - word.startRatio) / denom));
    const lift = local > 0 && local < 1 ? Math.sin(local * Math.PI) * -1.6 : 0;
    return {
      transform: [{ translateY: lift }],
    };
  });

  const clipStyle = useAnimatedStyle(() => {
    const denom = Math.max(0.001, word.endRatio - word.startRatio);
    const local = Math.max(0, Math.min(1, (lineProgress.value - word.startRatio) / denom));
    if (wordWidth.value > 0) {
      return {
        width: wordWidth.value * local,
        opacity: 1,
      };
    }
    return {
      opacity: local,
    };
  });

  const litTextWidthStyle = useAnimatedStyle(() => {
    return wordWidth.value > 0 ? { width: wordWidth.value + 2 } : {};
  });

  return (
    <Animated.View style={[styles.wordSlot, wrapperLiftStyle]}>
      <Text
        style={styles.wordDim}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0) {
            wordWidth.value = w;
          }
        }}
      >
        {word.text}
      </Text>
      <Animated.View style={[styles.wordClip, clipStyle]} pointerEvents="none">
        <Animated.Text
          numberOfLines={1}
          style={[styles.wordLit, litTextWidthStyle]}
        >
          {word.text}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
});

export const AppleMusicLyricLine: React.FC<AppleMusicLyricLineProps> = React.memo(({
  text,
  words,
  isActive,
  isPast,
  isPlaying,
  startTime,
  endTime,
  currentTime,
  distance,
  isInteractive,
  onLayoutLine,
  onPress,
  onLongPress,
}) => {
  const isSyncedActive = isActive && startTime >= 0 && endTime > startTime;
  const targetOpacity = isActive ? 1 : isPast ? 0.34 : distance === 1 ? 0.56 : 0.36;
  const targetScale = isActive ? 1.015 : 0.985;

  const reduceMotionRef = useRef(false);
  const wasRunningRef = useRef(false);

  const opacity = useSharedValue(targetOpacity);
  const scale = useSharedValue(targetScale);
  const lineProgress = useSharedValue(0);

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
  }, [targetOpacity, targetScale]);

  useEffect(() => {
    if (!isSyncedActive) {
      cancelAnimation(lineProgress);
      wasRunningRef.current = false;
      lineProgress.value = isPast ? 1 : 0;
      return;
    }

    const span = Math.max(0.4, endTime - startTime);
    const rawRatio = Math.max(0, Math.min(1, (currentTime - startTime) / span));

    if (reduceMotionRef.current) {
      cancelAnimation(lineProgress);
      wasRunningRef.current = false;
      lineProgress.value = 1;
      return;
    }

    if (!isPlaying) {
      cancelAnimation(lineProgress);
      wasRunningRef.current = false;
      lineProgress.value = rawRatio;
      return;
    }

    const drifted = Math.abs(lineProgress.value - rawRatio) > 0.22;
    if (!wasRunningRef.current || drifted) {
      cancelAnimation(lineProgress);
      lineProgress.value = rawRatio;
      const remainingMs = Math.max(120, (endTime - currentTime) * 1000);
      wasRunningRef.current = true;
      lineProgress.value = withTiming(1, {
        duration: remainingMs,
        easing: Easing.linear,
      });
    }
  }, [isSyncedActive, isPast, isPlaying, startTime, endTime, currentTime]);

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
        {isSyncedActive && words.length > 0 ? (
          <View style={styles.wordsWrap}>
            {words.map((word, idx) => (
              <AnimatedLyricWord
                key={`${idx}_${word.text}`}
                word={word}
                lineProgress={lineProgress}
              />
            ))}
          </View>
        ) : (
          <Text
            style={[
              styles.lyricText,
              isActive && styles.lyricTextActive,
            ]}
          >
            {text}
          </Text>
        )}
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
  wordsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  wordSlot: {
    position: 'relative',
    marginRight: 6,
    marginBottom: 2,
  },
  wordDim: {
    fontSize: 23,
    lineHeight: 32,
    fontWeight: TYPE_WEIGHT.bold,
    color: 'rgba(242, 245, 248, 0.34)',
    letterSpacing: -0.35,
  },
  wordClip: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  wordLit: {
    fontSize: 23,
    lineHeight: 32,
    fontWeight: TYPE_WEIGHT.bold,
    color: '#FFFFFF',
    letterSpacing: -0.35,
  },
  lyricText: {
    fontSize: 21,
    lineHeight: 30,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.25,
  },
  lyricTextActive: {
    fontSize: 23,
    lineHeight: 32,
    fontWeight: TYPE_WEIGHT.bold,
    color: '#FFFFFF',
    letterSpacing: -0.35,
  },
});
