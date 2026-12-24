import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Platform,
  AccessibilityInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  SharedValue,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Home, Search, ListMusic, User } from 'lucide-react-native';
import { RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';

export type TabRouteName = 'Beranda' | 'Cari' | 'Koleksi' | 'Profil';

export interface IOSGlassTabBarProps {
  activeIndex: number;
  onSelectTab: (routeName: TabRouteName) => void;
  blurTarget?: React.RefObject<React.ComponentRef<typeof View> | null>;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BAR_SIDE_MARGIN = 16;
const INNER_PADDING = 5;
const NUM_TABS = 4;

const ROUTES: ReadonlyArray<TabRouteName> = ['Beranda', 'Cari', 'Koleksi', 'Profil'];
const ICONS = [Home, Search, ListMusic, User];
const LABELS = ['Beranda', 'Cari', 'Koleksi', 'Profil'];

const FOLLOW_SPRING = { damping: 24, stiffness: 520, mass: 0.35 };
const SQUISH_SPRING = { damping: 11, stiffness: 240, mass: 0.5 };
const SETTLE_SIZE_SPRING = { damping: 12, stiffness: 210, mass: 0.65 };
const DOCK_SPRING = { damping: 16, stiffness: 260, mass: 0.6 };

interface LiquidTabItemProps {
  index: number;
  label: string;
  isSelected: boolean;
  IconComponent: typeof Home;
  lensX: SharedValue<number>;
  lensPresence: SharedValue<number>;
  tabWidthSv: SharedValue<number>;
}

const LiquidTabItem: React.FC<LiquidTabItemProps> = React.memo(({
  index,
  label,
  isSelected,
  IconComponent,
  lensX,
  lensPresence,
  tabWidthSv,
}) => {
  const waveStyle = useAnimatedStyle(() => {
    const tw = tabWidthSv.value;
    if (tw <= 0) {
      return { transform: [{ scale: 1 }, { translateY: 0 }] };
    }
    const dist = Math.abs(lensX.value - index * tw);
    const proximity = Math.max(0, 1 - dist / tw);
    const activeWave = proximity * lensPresence.value;
    return {
      transform: [
        { scale: 1 + activeWave * 0.14 },
        { translateY: -1.8 * activeWave },
      ],
    };
  });

  return (
    <Animated.View
      accessibilityRole="tab"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={label}
      style={[styles.tabItem, waveStyle]}
    >
      <IconComponent
        size={19}
        color={isSelected ? '#FFFFFF' : 'rgba(224, 231, 240, 0.72)'}
        strokeWidth={isSelected ? 2.25 : 1.75}
      />
      <Text
        style={[styles.tabLabel, isSelected && styles.tabLabelActive]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Animated.View>
  );
});

/**
 * UI-thread 120fps iOS 26 Liquid Glass bottom dock.
 *
 * Uses Gesture.Pan() + Reanimated v4 spring physics with zero React re-renders
 * during drag and a permanently mounted crystal lens (no mid-swipe BlurView
 * mount/unmount), delivering fluid water-droplet stretch, wave magnification,
 * subtle chromatic rim refraction, and momentum settle.
 */
export const IOSGlassTabBar: React.FC<IOSGlassTabBarProps> = ({
  activeIndex,
  onSelectTab,
  blurTarget,
}) => {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 12) + 4;

  const [barWidth, setBarWidth] = useState(SCREEN_WIDTH - BAR_SIDE_MARGIN * 2);
  const usableWidth = Math.max(0, barWidth - INNER_PADDING * 2);
  const tabWidth = usableWidth > 0 ? usableWidth / NUM_TABS : (SCREEN_WIDTH - 42) / NUM_TABS;

  const onSelectTabRef = useRef(onSelectTab);
  onSelectTabRef.current = onSelectTab;

  const tabWidthSv = useSharedValue(tabWidth);
  const activeIdxSv = useSharedValue(activeIndex);
  const reduceMotionSv = useSharedValue(0);

  const lensX = useSharedValue(activeIndex * tabWidth);
  const lensPresence = useSharedValue(0);
  const lensScaleX = useSharedValue(1);
  const lensScaleY = useSharedValue(1);
  const dockScale = useSharedValue(1);
  const dockNudgeX = useSharedValue(0);
  const prismShiftX = useSharedValue(0);
  const hasDragged = useSharedValue(0);
  const isGesturing = useSharedValue(0);
  const lastTargetX = useSharedValue(activeIndex * tabWidth);

  useEffect(() => {
    tabWidthSv.value = tabWidth;
  }, [tabWidth, tabWidthSv]);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotionSv.value = enabled ? 1 : 0;
      })
      .catch(() => {});
  }, [reduceMotionSv]);

  useEffect(() => {
    activeIdxSv.value = activeIndex;
    if (isGesturing.value === 1) return;
    const tw = tabWidthSv.value;
    const targetX = activeIndex * tw;
    lastTargetX.value = targetX;
    if (reduceMotionSv.value === 1) {
      lensX.value = targetX;
      return;
    }
    lensX.value = withSpring(targetX, { damping: 16, stiffness: 210, mass: 0.7 });
  }, [activeIndex, tabWidth, activeIdxSv, isGesturing, lensX, lastTargetX, reduceMotionSv, tabWidthSv]);

  const commitTabIndex = useCallback((idx: number) => {
    const safeIdx = Math.max(0, Math.min(ROUTES.length - 1, idx));
    const routeName = ROUTES[safeIdx];
    if (routeName) {
      onSelectTabRef.current(routeName);
    }
  }, []);

  const dockGesture = useMemo(() => {
    const panGesture = Gesture.Pan()
      .minDistance(6)
      .onBegin((e) => {
        'worklet';
        const tw = tabWidthSv.value;
        if (tw <= 0) return;

        isGesturing.value = 1;
        hasDragged.value = 0;

        if (reduceMotionSv.value === 1) return;

        dockScale.value = withSpring(1.022, DOCK_SPRING);

        const relX = e.x - INNER_PADDING;
        const touchedIdx = Math.max(0, Math.min(NUM_TABS - 1, Math.floor(relX / tw)));
        if (touchedIdx === activeIdxSv.value) {
          lensPresence.value = withTiming(1, {
            duration: 120,
            easing: Easing.out(Easing.cubic),
          });
          lensScaleX.value = withSpring(1.16, SQUISH_SPRING);
          lensScaleY.value = withSpring(1.28, SQUISH_SPRING);
        }
      })
      .onUpdate((e) => {
        'worklet';
        const tw = tabWidthSv.value;
        if (tw <= 0) return;

        const reduced = reduceMotionSv.value === 1;
        if (hasDragged.value === 0) {
          hasDragged.value = 1;
          lensPresence.value = withTiming(1, {
            duration: reduced ? 80 : 110,
            easing: Easing.out(Easing.cubic),
          });
        }

        const maxX = tw * (NUM_TABS - 1);
        const rawX = e.x - INNER_PADDING - tw / 2;

        let visualX = rawX;
        let nudge = 0;
        if (rawX < 0) {
          visualX = rawX * 0.22;
          nudge = Math.max(-5, rawX * 0.08);
        } else if (rawX > maxX) {
          const overflow = rawX - maxX;
          visualX = maxX + overflow * 0.22;
          nudge = Math.min(5, overflow * 0.08);
        }

        lastTargetX.value = Math.max(0, Math.min(maxX, rawX));

        if (reduced) {
          lensX.value = lastTargetX.value;
          return;
        }

        lensX.value = withSpring(visualX, FOLLOW_SPRING);
        dockNudgeX.value = withSpring(nudge, FOLLOW_SPRING);

        const normVel = Math.min(Math.abs(e.velocityX) / 1800, 1);
        const dir = Math.max(-1, Math.min(1, e.velocityX / 2400));
        lensScaleX.value = withSpring(1.18 + normVel * 0.22, SQUISH_SPRING);
        lensScaleY.value = withSpring(1.3 - normVel * 0.14, SQUISH_SPRING);
        prismShiftX.value = withSpring(dir * 5, SQUISH_SPRING);
      })
      .onEnd((e) => {
        'worklet';
        const tw = tabWidthSv.value;
        if (tw <= 0) return;

        const maxX = tw * (NUM_TABS - 1);
        const projectedX = Math.max(
          0,
          Math.min(maxX, lastTargetX.value + e.velocityX * 0.055)
        );
        const targetIdx = Math.max(0, Math.min(NUM_TABS - 1, Math.round(projectedX / tw)));
        const targetX = targetIdx * tw;
        lastTargetX.value = targetX;
        activeIdxSv.value = targetIdx;

        if (reduceMotionSv.value === 1) {
          lensX.value = targetX;
          lensPresence.value = 0;
          lensScaleX.value = 1;
          lensScaleY.value = 1;
          dockScale.value = 1;
          dockNudgeX.value = 0;
          prismShiftX.value = 0;
        } else {
          const clampedVel = Math.max(-1400, Math.min(1400, e.velocityX * 0.45));
          lensX.value = withSpring(targetX, {
            damping: 14,
            stiffness: 185,
            mass: 0.72,
            velocity: clampedVel,
          });
          lensPresence.value = withTiming(0, {
            duration: 220,
            easing: Easing.out(Easing.cubic),
          });
          lensScaleX.value = withSpring(1, SETTLE_SIZE_SPRING);
          lensScaleY.value = withSpring(1, SETTLE_SIZE_SPRING);
          dockScale.value = withSpring(1, DOCK_SPRING);
          dockNudgeX.value = withSpring(0, DOCK_SPRING);
          prismShiftX.value = withSpring(0, SETTLE_SIZE_SPRING);
        }

        runOnJS(commitTabIndex)(targetIdx);
      })
      .onFinalize(() => {
        'worklet';
        isGesturing.value = 0;
        hasDragged.value = 0;
        if (reduceMotionSv.value === 1) {
          lensPresence.value = 0;
          lensScaleX.value = 1;
          lensScaleY.value = 1;
          dockScale.value = 1;
          dockNudgeX.value = 0;
          prismShiftX.value = 0;
        } else {
          lensPresence.value = withTiming(0, {
            duration: 200,
            easing: Easing.out(Easing.cubic),
          });
          lensScaleX.value = withSpring(1, SETTLE_SIZE_SPRING);
          lensScaleY.value = withSpring(1, SETTLE_SIZE_SPRING);
          dockScale.value = withSpring(1, DOCK_SPRING);
          dockNudgeX.value = withSpring(0, DOCK_SPRING);
          prismShiftX.value = withSpring(0, SETTLE_SIZE_SPRING);
        }
      });

    const tapGesture = Gesture.Tap()
      .maxDistance(10)
      .onEnd((e, success) => {
        'worklet';
        if (!success) return;
        const tw = tabWidthSv.value;
        if (tw <= 0) return;

        const relX = e.x - INNER_PADDING;
        const tappedIdx = Math.max(0, Math.min(NUM_TABS - 1, Math.floor(relX / tw)));
        const targetX = tappedIdx * tw;
        lastTargetX.value = targetX;
        activeIdxSv.value = tappedIdx;

        if (reduceMotionSv.value === 1) {
          lensX.value = targetX;
          lensPresence.value = 0;
          lensScaleX.value = 1;
          lensScaleY.value = 1;
          dockScale.value = 1;
          dockNudgeX.value = 0;
          prismShiftX.value = 0;
        } else {
          lensX.value = withSpring(targetX, { damping: 16, stiffness: 220, mass: 0.7 });
          lensPresence.value = withTiming(0, {
            duration: 180,
            easing: Easing.out(Easing.cubic),
          });
          lensScaleX.value = withSpring(1, SETTLE_SIZE_SPRING);
          lensScaleY.value = withSpring(1, SETTLE_SIZE_SPRING);
          dockScale.value = withSpring(1, DOCK_SPRING);
          dockNudgeX.value = withSpring(0, DOCK_SPRING);
          prismShiftX.value = withSpring(0, SETTLE_SIZE_SPRING);
        }

        runOnJS(commitTabIndex)(tappedIdx);
      });

    return Gesture.Race(panGesture, tapGesture);
  }, [
    activeIdxSv,
    commitTabIndex,
    dockNudgeX,
    dockScale,
    hasDragged,
    isGesturing,
    lastTargetX,
    lensPresence,
    lensScaleX,
    lensScaleY,
    lensX,
    prismShiftX,
    reduceMotionSv,
    tabWidthSv,
  ]);

  const dockAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dockNudgeX.value },
      { scale: dockScale.value },
    ],
  }));

  const restingPillStyle = useAnimatedStyle(() => ({
    opacity: 1 - lensPresence.value,
    transform: [{ translateX: lensX.value }],
  }));

  const liquidLensStyle = useAnimatedStyle(() => ({
    opacity: lensPresence.value,
    transform: [
      { translateX: lensX.value },
      { scaleX: lensScaleX.value },
      { scaleY: lensScaleY.value },
    ],
  }));

  const prismOverlayStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: prismShiftX.value }],
  }));

  return (
    <View
      style={[styles.floatingContainer, { bottom: bottomOffset }]}
      pointerEvents="box-none"
    >
      <GestureDetector gesture={dockGesture}>
        <Animated.View
          style={[styles.dockAnchor, dockAnimatedStyle]}
          accessibilityRole="tablist"
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0 && Math.abs(w - barWidth) > 1) {
              setBarWidth(w);
            }
          }}
        >
          {/* Layer 1: Clipped translucent frosted glass dock shell + resting pill */}
          <View style={styles.glassBackgroundShell} pointerEvents="none">
            <BlurView
              blurTarget={blurTarget}
              blurMethod="dimezisBlurViewSdk31Plus"
              blurReductionFactor={3}
              intensity={Platform.OS === 'android' ? 42 : 56}
              tint="dark"
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />

            <LinearGradient
              colors={
                Platform.OS === 'android'
                  ? ['rgba(22, 26, 33, 0.38)', 'rgba(11, 15, 22, 0.50)']
                  : ['rgba(28, 34, 42, 0.28)', 'rgba(11, 15, 22, 0.42)']
              }
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />

            <View style={styles.topSpecularLine} pointerEvents="none" />
            <View style={styles.bottomRefractiveLine} pointerEvents="none" />

            {tabWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[styles.restingPill, { width: tabWidth }, restingPillStyle]}
              >
                <LinearGradient
                  colors={['rgba(255, 255, 255, 0.19)', 'rgba(220, 230, 242, 0.10)']}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            )}
          </View>

          {/* Layer 2: Continuous 120fps wave-magnifying tab icons & labels */}
          <View style={styles.tabsRow} pointerEvents="none">
            {ROUTES.map((routeName, index) => (
              <LiquidTabItem
                key={routeName}
                index={index}
                label={LABELS[index] || routeName}
                isSelected={activeIndex === index}
                IconComponent={ICONS[index] || Home}
                lensX={lensX}
                lensPresence={lensPresence}
                tabWidthSv={tabWidthSv}
              />
            ))}
          </View>

          {/* Layer 3: Permanently mounted GPU crystal lens (zero mid-drag mount jank) */}
          {tabWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[styles.liquidLens, { width: tabWidth }, liquidLensStyle]}
            >
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0.16)',
                  'rgba(255, 255, 255, 0.03)',
                  'rgba(255, 255, 255, 0.13)',
                ]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
              />

              {/* Velocity-reactive chromatic edge dispersion */}
              <Animated.View
                style={[StyleSheet.absoluteFill, prismOverlayStyle]}
                pointerEvents="none"
              >
                <LinearGradient
                  colors={[
                    'rgba(105, 232, 255, 0.24)',
                    'rgba(255, 255, 255, 0.0)',
                    'rgba(255, 132, 206, 0.24)',
                  ]}
                  start={{ x: 0, y: 0.1 }}
                  end={{ x: 1, y: 0.9 }}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
              </Animated.View>

              <View style={styles.lensChromaticRim} pointerEvents="none" />
              <View style={styles.lensSpecularArc} pointerEvents="none" />
              <View style={styles.lensBottomReflection} pointerEvents="none" />
            </Animated.View>
          )}
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  floatingContainer: {
    position: 'absolute',
    left: BAR_SIDE_MARGIN,
    right: BAR_SIDE_MARGIN,
    alignItems: 'center',
    zIndex: 99,
  },
  dockAnchor: {
    width: '100%',
    height: 64,
    paddingHorizontal: INNER_PADDING,
    overflow: 'visible',
    position: 'relative',
  },
  glassBackgroundShell: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
    backgroundColor: 'rgba(18, 22, 28, 0.34)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.42,
    shadowRadius: 20,
    elevation: 14,
  },
  topSpecularLine: {
    position: 'absolute',
    top: 0,
    left: 26,
    right: 26,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.44)',
  },
  bottomRefractiveLine: {
    position: 'absolute',
    bottom: 0,
    left: 30,
    right: 30,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  restingPill: {
    position: 'absolute',
    left: INNER_PADDING,
    top: 5,
    bottom: 5,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  tabsRow: {
    flexDirection: 'row',
    width: '100%',
    height: '100%',
    alignItems: 'center',
    zIndex: 2,
  },
  tabItem: {
    flex: 1,
    height: '100%',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: TYPE_WEIGHT.medium,
    color: 'rgba(224, 231, 240, 0.72)',
    marginTop: 2,
  },
  tabLabelActive: {
    color: '#FFFFFF',
    fontWeight: TYPE_WEIGHT.bold,
  },
  liquidLens: {
    position: 'absolute',
    left: INNER_PADDING,
    top: 4,
    bottom: 4,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.84)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 18,
    zIndex: 4,
  },
  lensChromaticRim: {
    position: 'absolute',
    top: 1,
    right: 1,
    bottom: 1,
    left: 1,
    borderRadius: RADIUS.full,
    borderWidth: 1.5,
    borderTopColor: 'rgba(110, 235, 255, 0.65)',
    borderLeftColor: 'rgba(110, 235, 255, 0.58)',
    borderBottomColor: 'rgba(255, 138, 204, 0.56)',
    borderRightColor: 'rgba(255, 138, 204, 0.52)',
  },
  lensSpecularArc: {
    position: 'absolute',
    top: 2,
    left: 16,
    right: 16,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
  },
  lensBottomReflection: {
    position: 'absolute',
    bottom: 2,
    left: 20,
    right: 20,
    height: 1,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.34)',
  },
});
