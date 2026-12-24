import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Dimensions,
  Platform,
  AccessibilityInfo,
  PanResponder,
} from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Home, Search, ListMusic, User } from 'lucide-react-native';
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BAR_SIDE_MARGIN = 16;
const INNER_PADDING = 5;
const NUM_TABS = 4;

const ICONS = [Home, Search, ListMusic, User];
const LABELS = ['Beranda', 'Cari', 'Koleksi', 'Profil'];

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/**
 * Interactive draggable iOS Liquid Glass bottom dock.
 * Users can tap any tab OR press-and-drag the frosted glass pill across the
 * dock; while scrubbing, a subtle radiant RGB chromatic dispersion blooms on
 * the glass rim and fades smoothly back to pure liquid glass on release.
 */
export const IOSGlassTabBar: React.FC<BottomTabBarProps> = ({
  state,
  navigation,
}) => {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 12) + 4;

  const [barWidth, setBarWidth] = useState(SCREEN_WIDTH - BAR_SIDE_MARGIN * 2);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const usableWidth = Math.max(0, barWidth - INNER_PADDING * 2);
  const tabWidth = usableWidth > 0 ? usableWidth / NUM_TABS : (SCREEN_WIDTH - 42) / NUM_TABS;

  const shellRef = useRef<React.ComponentRef<typeof View>>(null);
  const shellPageXRef = useRef(BAR_SIDE_MARGIN);
  const stateIndexRef = useRef(state.index);
  const tabWidthRef = useRef(tabWidth);
  const routesRef = useRef(state.routes);
  const navigationRef = useRef(navigation);
  const reduceMotionRef = useRef(false);

  const isDraggingRef = useRef(false);
  const isScrubbingRef = useRef(false);
  const startTouchXRef = useRef(0);
  const currentDragXRef = useRef(state.index * tabWidth);

  stateIndexRef.current = state.index;
  tabWidthRef.current = tabWidth;
  routesRef.current = state.routes;
  navigationRef.current = navigation;

  const translateX = useRef(new Animated.Value(state.index * tabWidth)).current;
  const dropletScaleX = useRef(new Animated.Value(1)).current;
  const dropletScaleY = useRef(new Animated.Value(1)).current;
  const rgbGlowOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotionRef.current = Boolean(enabled);
      })
      .catch(() => {});
  }, []);

  const showRgbGlow = () => {
    isScrubbingRef.current = true;
    setIsScrubbing(true);
    rgbGlowOpacity.stopAnimation();
    dropletScaleX.stopAnimation();
    dropletScaleY.stopAnimation();

    if (reduceMotionRef.current) {
      rgbGlowOpacity.setValue(0.8);
      return;
    }

    Animated.timing(rgbGlowOpacity, {
      toValue: 1,
      duration: 130,
      useNativeDriver: true,
    }).start();
    Animated.spring(dropletScaleX, {
      toValue: 1.06,
      useNativeDriver: true,
      damping: 15,
      stiffness: 260,
    }).start();
    Animated.spring(dropletScaleY, {
      toValue: 1.1,
      useNativeDriver: true,
      damping: 15,
      stiffness: 260,
    }).start();
  };

  const hideRgbGlow = () => {
    rgbGlowOpacity.stopAnimation();
    dropletScaleX.stopAnimation();
    dropletScaleY.stopAnimation();

    if (reduceMotionRef.current) {
      rgbGlowOpacity.setValue(0);
      dropletScaleX.setValue(1);
      dropletScaleY.setValue(1);
      isScrubbingRef.current = false;
      setIsScrubbing(false);
      return;
    }

    Animated.timing(rgbGlowOpacity, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !isDraggingRef.current) {
        isScrubbingRef.current = false;
        setIsScrubbing(false);
      }
    });
    Animated.spring(dropletScaleX, {
      toValue: 1,
      useNativeDriver: true,
      damping: 16,
      stiffness: 240,
    }).start();
    Animated.spring(dropletScaleY, {
      toValue: 1,
      useNativeDriver: true,
      damping: 16,
      stiffness: 240,
    }).start();
  };

  const measureShell = () => {
    shellRef.current?.measureInWindow((x: number) => {
      if (typeof x === 'number' && !Number.isNaN(x)) {
        shellPageXRef.current = x;
      }
    });
  };

  useEffect(() => {
    if (isDraggingRef.current) return;
    if (isScrubbingRef.current) {
      hideRgbGlow();
    }
    const targetX = state.index * tabWidth;
    currentDragXRef.current = targetX;
    if (reduceMotionRef.current) {
      translateX.setValue(targetX);
      return;
    }
    Animated.spring(translateX, {
      toValue: targetX,
      useNativeDriver: true,
      damping: 19,
      stiffness: 230,
      mass: 0.72,
    }).start();
  }, [state.index, tabWidth, translateX]);

  const navigateToIndex = (targetIndex: number) => {
    const routes = routesRef.current;
    const nav = navigationRef.current;
    const safeIdx = clamp(targetIndex, 0, routes.length - 1);
    const route = routes[safeIdx];
    if (!route) return;
    const event = nav.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    if (safeIdx !== stateIndexRef.current && !event.defaultPrevented) {
      nav.navigate(route.name);
    }
  };

  const snapDropletToIndex = (targetIndex: number) => {
    const tw = tabWidthRef.current;
    const targetX = targetIndex * tw;
    currentDragXRef.current = targetX;

    // Run independently so a tab-change translateX spring cannot cancel rgbGlowOpacity
    hideRgbGlow();

    if (reduceMotionRef.current) {
      translateX.setValue(targetX);
      return;
    }

    Animated.spring(translateX, {
      toValue: targetX,
      useNativeDriver: true,
      damping: 17,
      stiffness: 220,
      mass: 0.74,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        measureShell();
        isDraggingRef.current = false;
        startTouchXRef.current = evt.nativeEvent.pageX;
        currentDragXRef.current = stateIndexRef.current * tabWidthRef.current;
      },
      onPanResponderMove: (evt) => {
        const tw = tabWidthRef.current;
        if (tw <= 0) return;

        const pageX = evt.nativeEvent.pageX;
        const delta = Math.abs(pageX - startTouchXRef.current);

        if (!isDraggingRef.current && delta < 6) {
          return;
        }

        if (!isDraggingRef.current) {
          isDraggingRef.current = true;
          showRgbGlow();
        }

        const maxX = tw * (NUM_TABS - 1);
        const rawX = pageX - shellPageXRef.current - INNER_PADDING - tw / 2;

        // Gentle rubber-band damping past the dock edges
        let visualX = rawX;
        if (rawX < 0) {
          visualX = rawX * 0.22;
        } else if (rawX > maxX) {
          visualX = maxX + (rawX - maxX) * 0.22;
        }

        const clampedX = clamp(rawX, 0, maxX);
        currentDragXRef.current = clampedX;
        translateX.setValue(visualX);

        const nextHover = clamp(Math.round(clampedX / tw), 0, NUM_TABS - 1);
        setHoveredIndex((prev) => (prev === nextHover ? prev : nextHover));
      },
      onPanResponderRelease: (evt) => {
        const tw = tabWidthRef.current;
        if (tw <= 0) {
          isDraggingRef.current = false;
          setHoveredIndex(null);
          return;
        }

        const wasDragging = isDraggingRef.current;
        isDraggingRef.current = false;
        setHoveredIndex(null);

        if (!wasDragging) {
          const relX = evt.nativeEvent.pageX - shellPageXRef.current - INNER_PADDING;
          const tappedIdx = clamp(Math.floor(relX / tw), 0, NUM_TABS - 1);
          snapDropletToIndex(tappedIdx);
          navigateToIndex(tappedIdx);
          return;
        }

        const targetIndex = clamp(Math.round(currentDragXRef.current / tw), 0, NUM_TABS - 1);
        snapDropletToIndex(targetIndex);
        navigateToIndex(targetIndex);
      },
      onPanResponderTerminate: () => {
        isDraggingRef.current = false;
        setHoveredIndex(null);
        snapDropletToIndex(stateIndexRef.current);
      },
    })
  ).current;

  const activeHighlightIndex = hoveredIndex !== null ? hoveredIndex : state.index;

  return (
    <View
      style={[styles.floatingContainer, { bottom: bottomOffset }]}
      pointerEvents="box-none"
    >
      <View
        ref={shellRef}
        style={styles.glassOuterShell}
        accessibilityRole="tablist"
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - barWidth) > 1) {
            setBarWidth(w);
          }
          measureShell();
        }}
        {...panResponder.panHandlers}
      >
        <BlurView
          intensity={Platform.OS === 'android' ? 64 : 76}
          blurMethod="dimezisBlurViewSdk31Plus"
          blurReductionFactor={3}
          tint="dark"
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <LinearGradient
          colors={
            Platform.OS === 'android'
              ? ['rgba(30, 38, 50, 0.48)', 'rgba(11, 15, 22, 0.64)']
              : ['rgba(44, 54, 68, 0.40)', 'rgba(11, 15, 22, 0.58)']
          }
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {/* Liquid glass rim highlights */}
        <View style={styles.topSpecularLine} pointerEvents="none" />
        <View style={styles.bottomRefractiveLine} pointerEvents="none" />

        {tabWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeDroplet,
              {
                width: tabWidth,
                transform: [
                  { translateX },
                  { scaleX: dropletScaleX },
                  { scaleY: dropletScaleY },
                ],
              },
            ]}
          >
            {/* Resting iOS Liquid Glass frost */}
            <LinearGradient
              colors={[
                'rgba(255, 255, 255, 0.24)',
                'rgba(205, 220, 238, 0.10)',
                'rgba(255, 255, 255, 0.15)',
              ]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
            />

            {/* Top inner crescent reflection */}
            <View style={styles.dropletSpecularArc} />

            {/* Subtle radiant RGB chromatic dispersion mounted only while scrubbing */}
            {isScrubbing && (
              <Animated.View
                style={[
                  styles.rgbOverlay,
                  { opacity: rgbGlowOpacity },
                ]}
                pointerEvents="none"
              >
                <LinearGradient
                  colors={[
                    'rgba(86, 224, 255, 0.36)',
                    'rgba(148, 132, 255, 0.30)',
                    'rgba(255, 118, 198, 0.34)',
                    'rgba(242, 245, 248, 0.28)',
                  ]}
                  start={{ x: 0, y: 0.2 }}
                  end={{ x: 1, y: 0.8 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.rgbPrismBorder} />
              </Animated.View>
            )}
          </Animated.View>
        )}

        <View style={styles.tabsRow} pointerEvents="none">
          {state.routes.map((route, index) => {
            const isHighlighted = activeHighlightIndex === index;
            const IconComponent = ICONS[index] || Home;
            const label = LABELS[index] || route.name;

            return (
              <View
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: state.index === index }}
                accessibilityLabel={label}
                style={styles.tabItem}
              >
                <IconComponent
                  size={19}
                  color={isHighlighted ? '#FFFFFF' : 'rgba(218, 226, 235, 0.62)'}
                  strokeWidth={isHighlighted ? 2.25 : 1.75}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    isHighlighted && styles.tabLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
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
  glassOuterShell: {
    width: '100%',
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: INNER_PADDING,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: 'rgba(15, 20, 28, 0.56)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.48,
    shadowRadius: 22,
    elevation: 16,
  },
  topSpecularLine: {
    position: 'absolute',
    top: 0,
    left: 26,
    right: 26,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.48)',
  },
  bottomRefractiveLine: {
    position: 'absolute',
    bottom: 0,
    left: 30,
    right: 30,
    height: 1,
    backgroundColor: 'rgba(143, 168, 194, 0.24)',
  },
  activeDroplet: {
    position: 'absolute',
    left: INNER_PADDING,
    top: 5,
    bottom: 5,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.44)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
  },
  dropletSpecularArc: {
    position: 'absolute',
    top: 1,
    left: 14,
    right: 14,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  rgbOverlay: {
    ...StyleSheet.absoluteFill,
  },
  rgbPrismBorder: {
    ...StyleSheet.absoluteFill,
    borderRadius: RADIUS.full,
    borderWidth: 1.25,
    borderColor: 'rgba(182, 224, 255, 0.72)',
  },
  tabsRow: {
    flexDirection: 'row',
    width: '100%',
    height: '100%',
    alignItems: 'center',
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
    color: 'rgba(218, 226, 235, 0.62)',
    marginTop: 2,
  },
  tabLabelActive: {
    color: '#FFFFFF',
    fontWeight: TYPE_WEIGHT.bold,
  },
});
