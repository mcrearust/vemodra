import React, { useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Animated,
  Platform,
  PanResponder,
} from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Home, Search, ListMusic, User } from 'lucide-react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { PALETTE } from '../../theme/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const INNER_PADDING = 5;
const NUM_TABS = 4;
const DEFAULT_BAR_LEFT = 16;

const ACTIVE_COLOR = '#FFFFFF';
const INACTIVE_COLOR = '#D4D4D8';

/**
 * Floating iOS 27-style translucent Liquid Glass bottom bar using native BlurView
 * refraction, specular rim highlights, and an elastic sliding glass droplet pill.
 */
export const IOSGlassTabBar: React.FC<BottomTabBarProps> = ({
  state,
  navigation,
}) => {
  const icons = [Home, Search, ListMusic, User];
  const labels = ['Beranda', 'Cari', 'Koleksi', 'Profil'];

  const [barWidth, setBarWidth] = useState<number>(SCREEN_WIDTH - DEFAULT_BAR_LEFT * 2);
  const [activeHoverIndex, setActiveHoverIndex] = useState<number | null>(null);

  const usableWidth = Math.max(0, barWidth - INNER_PADDING * 2);
  const tabWidth = usableWidth > 0 ? usableWidth / NUM_TABS : (SCREEN_WIDTH - 42) / NUM_TABS;

  const stateRef = useRef(state);
  stateRef.current = state;

  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;

  const tabWidthRef = useRef(tabWidth);
  tabWidthRef.current = tabWidth;

  const indicatorAnim = useRef(new Animated.Value(state.index * tabWidth)).current;
  const pillScaleX = useRef(new Animated.Value(1)).current;
  const pillScaleY = useRef(new Animated.Value(1)).current;
  const isInteracting = useRef(false);

  const animatePillMove = (targetIdx: number, stretch: boolean) => {
    const currentTabW = tabWidthRef.current > 0 ? tabWidthRef.current : (SCREEN_WIDTH - 42) / NUM_TABS;

    if (stretch) {
      Animated.parallel([
        Animated.spring(indicatorAnim, {
          toValue: targetIdx * currentTabW,
          useNativeDriver: true,
          damping: 16,
          stiffness: 195,
          mass: 0.72,
        }),
        Animated.sequence([
          Animated.parallel([
            Animated.spring(pillScaleX, {
              toValue: 1.1,
              useNativeDriver: true,
              damping: 14,
              stiffness: 260,
            }),
            Animated.spring(pillScaleY, {
              toValue: 0.93,
              useNativeDriver: true,
              damping: 14,
              stiffness: 260,
            }),
          ]),
          Animated.parallel([
            Animated.spring(pillScaleX, {
              toValue: 1,
              useNativeDriver: true,
              damping: 13,
              stiffness: 185,
            }),
            Animated.spring(pillScaleY, {
              toValue: 1,
              useNativeDriver: true,
              damping: 13,
              stiffness: 185,
            }),
          ]),
        ]),
      ]).start();
    } else {
      Animated.spring(indicatorAnim, {
        toValue: targetIdx * currentTabW,
        useNativeDriver: true,
        damping: 17,
        stiffness: 190,
        mass: 0.75,
      }).start();
    }
  };

  useEffect(() => {
    if (!isInteracting.current && tabWidth > 0) {
      animatePillMove(state.index, false);
    }
  }, [state.index, tabWidth]);

  const getTabIndex = (screenX: number): number => {
    const currentTabW = tabWidthRef.current > 0 ? tabWidthRef.current : (SCREEN_WIDTH - 42) / NUM_TABS;
    const leftEdge = DEFAULT_BAR_LEFT + INNER_PADDING;
    const localX = screenX - leftEdge;
    const idx = Math.floor(localX / currentTabW);
    return Math.max(0, Math.min(NUM_TABS - 1, idx));
  };

  const getPillPosition = (screenX: number): number => {
    const currentTabW = tabWidthRef.current > 0 ? tabWidthRef.current : (SCREEN_WIDTH - 42) / NUM_TABS;
    const leftEdge = DEFAULT_BAR_LEFT + INNER_PADDING;
    const localX = screenX - leftEdge;
    const targetPos = localX - currentTabW / 2;
    const maxPos = (NUM_TABS - 1) * currentTabW;
    return Math.max(0, Math.min(maxPos, targetPos));
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,

      onPanResponderGrant: (evt, gestureState) => {
        isInteracting.current = true;

        Animated.parallel([
          Animated.spring(pillScaleX, {
            toValue: 1.08,
            useNativeDriver: true,
            damping: 14,
            stiffness: 240,
          }),
          Animated.spring(pillScaleY, {
            toValue: 0.94,
            useNativeDriver: true,
            damping: 14,
            stiffness: 240,
          }),
        ]).start();

        const screenX = evt.nativeEvent.pageX || gestureState.x0;
        const targetIdx = getTabIndex(screenX);
        setActiveHoverIndex(targetIdx);

        const currentTabW = tabWidthRef.current > 0 ? tabWidthRef.current : (SCREEN_WIDTH - 42) / NUM_TABS;
        Animated.spring(indicatorAnim, {
          toValue: targetIdx * currentTabW,
          useNativeDriver: true,
          damping: 16,
          stiffness: 205,
        }).start();
      },

      onPanResponderMove: (evt, gestureState) => {
        const screenX =
          gestureState.moveX > 0
            ? gestureState.moveX
            : evt.nativeEvent.pageX || gestureState.x0 + gestureState.dx;

        const targetPillX = getPillPosition(screenX);
        indicatorAnim.setValue(targetPillX);

        const currentHoverIdx = getTabIndex(screenX);
        setActiveHoverIndex(currentHoverIdx);
      },

      onPanResponderRelease: (evt, gestureState) => {
        isInteracting.current = false;

        const screenX =
          gestureState.moveX > 0
            ? gestureState.moveX
            : evt.nativeEvent.pageX || gestureState.x0 + gestureState.dx;

        const finalIndex = getTabIndex(screenX);
        setActiveHoverIndex(null);

        animatePillMove(finalIndex, true);

        const currentState = stateRef.current;
        const currentNav = navigationRef.current;
        const targetRoute = currentState.routes[finalIndex];

        if (targetRoute) {
          const isFocused = currentState.index === finalIndex;
          const event = currentNav.emit({
            type: 'tabPress',
            target: targetRoute.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            currentNav.navigate(targetRoute.name);
          }
        }
      },

      onPanResponderTerminate: () => {
        isInteracting.current = false;
        setActiveHoverIndex(null);
        animatePillMove(stateRef.current.index, true);
      },
    })
  ).current;

  return (
    <View style={styles.floatingContainer} pointerEvents="box-none">
      <View
        style={styles.glassOuterShell}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - barWidth) > 1) {
            setBarWidth(w);
          }
        }}
        {...panResponder.panHandlers}
      >
        <BlurView
          intensity={58}
          tint="dark"
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {/* Frosted glass tint tuned for Android & iOS so scrolling cards underneath do not clash sharply */}
        <LinearGradient
          colors={
            Platform.OS === 'android'
              ? [
                  'rgba(32, 30, 42, 0.90)',
                  'rgba(20, 19, 28, 0.94)',
                  'rgba(12, 11, 18, 0.97)',
                ]
              : [
                  'rgba(255, 255, 255, 0.20)',
                  'rgba(30, 28, 38, 0.56)',
                  'rgba(14, 13, 20, 0.68)',
                ]
          }
          locations={[0, 0.45, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {/* Top specular glass rim line */}
        <View style={styles.topSpecularLine} pointerEvents="none" />

        {/* Sliding Translucent Liquid Droplet Pill */}
        {tabWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activePill,
              {
                width: tabWidth,
                transform: [
                  { translateX: indicatorAnim },
                  { scaleX: pillScaleX },
                  { scaleY: pillScaleY },
                ],
              },
            ]}
          >
            <LinearGradient
              colors={['rgba(255, 255, 255, 0.34)', 'rgba(255, 255, 255, 0.14)']}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.pillSheen}
            />
          </Animated.View>
        )}

        <View style={styles.tabsRow} pointerEvents="none">
          {state.routes.map((route, index) => {
            const isSelected =
              activeHoverIndex !== null
                ? activeHoverIndex === index
                : state.index === index;
            const IconComponent = icons[index] || Home;
            const label = labels[index] || route.name;

            return (
              <View
                key={route.key}
                style={styles.tabItem}
                accessibilityRole="tab"
                accessibilityState={{ selected: state.index === index }}
                accessibilityLabel={label}
              >
                <View style={[styles.iconWrapper, isSelected && styles.iconWrapperActive]}>
                  <IconComponent
                    size={20}
                    color={isSelected ? ACTIVE_COLOR : INACTIVE_COLOR}
                    strokeWidth={isSelected ? 2.4 : 1.85}
                  />
                </View>

                <Text
                  style={[
                    styles.tabLabel,
                    isSelected && styles.tabLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>

                {isSelected && <View style={styles.activeAccentTick} />}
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
    bottom: Platform.OS === 'ios' ? 24 : 16,
    left: DEFAULT_BAR_LEFT,
    right: DEFAULT_BAR_LEFT,
    alignItems: 'center',
    zIndex: 99,
  },
  glassOuterShell: {
    width: '100%',
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.30)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: INNER_PADDING,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: Platform.OS === 'android' ? 'rgba(18, 17, 24, 0.92)' : 'rgba(20, 19, 26, 0.42)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 22,
    elevation: 16,
  },
  topSpecularLine: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  activePill: {
    position: 'absolute',
    left: INNER_PADDING,
    top: 5,
    bottom: 5,
    height: 54,
    borderRadius: 27,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  pillSheen: {
    flex: 1,
    borderRadius: 27,
  },
  tabsRow: {
    flexDirection: 'row',
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tabItem: {
    flex: 1,
    height: '100%',
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  iconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapperActive: {
    transform: [{ scale: 1.07 }],
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: INACTIVE_COLOR,
    marginTop: 3,
    letterSpacing: -0.2,
  },
  tabLabelActive: {
    color: ACTIVE_COLOR,
    fontWeight: '800',
  },
  activeAccentTick: {
    width: 12,
    height: 2,
    borderRadius: 1,
    backgroundColor: PALETTE.coralAccent,
    marginTop: 2,
  },
});
