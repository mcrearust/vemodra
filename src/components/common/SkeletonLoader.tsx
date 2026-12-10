import React, { useEffect } from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { PALETTE } from '../../theme/colors';

interface SkeletonProps {
  width: number | string;
  height: number;
  borderRadius?: number;
  style?: ViewStyle;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  width,
  height,
  borderRadius = 8,
  style,
}) => {
  const opacity = useSharedValue(0.35);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(0.85, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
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
        <Skeleton width={52} height={52} borderRadius={10} />
        <View style={styles.skeletonTextContainer}>
          <Skeleton width="75%" height={16} borderRadius={4} style={{ marginBottom: 6 }} />
          <Skeleton width="45%" height={12} borderRadius={4} />
        </View>
      </View>
    ))}
  </View>
);

const styles = StyleSheet.create({
  skeleton: {
    backgroundColor: '#1E1933',
    borderColor: PALETTE.surfaceBorder,
    borderWidth: 0.5,
  },
  listSkeleton: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  skeletonTextContainer: {
    flex: 1,
    marginLeft: 14,
  },
});
