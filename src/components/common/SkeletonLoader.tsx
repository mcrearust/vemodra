import React, { useEffect } from 'react';
import { View, StyleSheet, ViewStyle, AccessibilityInfo } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { PALETTE, RADIUS, SPACING } from '../../theme/colors';

interface SkeletonProps {
  width: number | string;
  height: number;
  borderRadius?: number;
  style?: ViewStyle;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  width,
  height,
  borderRadius = RADIUS.sm,
  style,
}) => {
  const opacity = useSharedValue(0.45);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduceMotion) => {
        if (!active || reduceMotion) return;
        opacity.value = withRepeat(
          withTiming(0.85, { duration: 950, easing: Easing.inOut(Easing.ease) }),
          -1,
          true
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        styles.skeleton,
        {
          width: width as any,
          height,
          borderRadius,
        },
        animatedStyle,
        style,
      ]}
    />
  );
};

export const TrackListSkeleton = () => (
  <View style={styles.listSkeleton}>
    {[1, 2, 3, 4, 5, 6].map((i) => (
      <View key={i} style={styles.skeletonRow}>
        <Skeleton width={48} height={48} borderRadius={RADIUS.sm} />
        <View style={styles.skeletonTextContainer}>
          <Skeleton width="72%" height={15} borderRadius={4} style={{ marginBottom: 6 }} />
          <Skeleton width="44%" height={12} borderRadius={4} />
        </View>
      </View>
    ))}
  </View>
);

const styles = StyleSheet.create({
  skeleton: {
    backgroundColor: PALETTE.surfaceElevated,
    borderColor: PALETTE.border,
    borderWidth: StyleSheet.hairlineWidth,
  },
  listSkeleton: {
    paddingHorizontal: SPACING.xs,
    paddingTop: SPACING.sm,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  skeletonTextContainer: {
    flex: 1,
    marginLeft: SPACING.md,
  },
});
