import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import React, { Component, ErrorInfo, ReactNode, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  LogBox,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/navigation/AppNavigator';
import { AnimatedSplashScreen } from './src/components/common/AnimatedSplashScreen';
import { PlayerManager } from './src/services/audio/playerManager';
import { getDatabase } from './src/services/storage/database';
import { initProfileStore } from './src/store/useProfileStore';
import { PALETTE } from './src/theme/colors';

// Suppress third-party/Expo Go platform notices that render a bottom LogBox bar over navigation tabs
LogBox.ignoreLogs([
  'Due to changes in Android\'s permission requirements',
  'ImageBackground is deprecated',
  'expo-audio playback service',
  'Failed to activate lock screen controls',
  'dimezisBlurViewSdk31Plus',
]);

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class RootErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('RootErrorBoundary caught error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Terjadi Kendala di Vemodra</Text>
          <Text style={styles.errorMessage}>
            {this.state.error?.name}: {this.state.error?.message}
          </Text>
          <ScrollView style={styles.errorScroll}>
            <Text style={styles.errorStack}>{this.state.error?.stack}</Text>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [isSplashActive, setIsSplashActive] = useState(true);
  const [isAppMounted, setIsAppMounted] = useState(false);
  const homeRevealOpacity = useRef(new Animated.Value(0)).current;
  const homeRevealScale = useRef(new Animated.Value(0.97)).current;
  const homeRevealTranslateY = useRef(new Animated.Value(12)).current;
  const reduceMotionRef = useRef(false);
  const mountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Warm up native audio engine & SQLite storage & profile on app mount
    PlayerManager.initialize().catch(() => {});
    initProfileStore().catch(() => {});
    getDatabase().catch(() => {});
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotionRef.current = Boolean(enabled);
      })
      .catch(() => {});

    // Fallback in case the splash video takes too long to report readyToPlay
    mountTimerRef.current = setTimeout(() => {
      setIsAppMounted(true);
      mountTimerRef.current = null;
    }, 2800);

    return () => {
      if (mountTimerRef.current) {
        clearTimeout(mountTimerRef.current);
        mountTimerRef.current = null;
      }
    };
  }, []);

  const handleVideoPlaying = () => {
    // Keep JS/UI thread idle during the first 1.25s of the logo draw animation
    if (mountTimerRef.current) {
      clearTimeout(mountTimerRef.current);
    }
    mountTimerRef.current = setTimeout(() => {
      setIsAppMounted(true);
      mountTimerRef.current = null;
    }, 1250);
  };

  const handleRevealHome = () => {
    if (mountTimerRef.current) {
      clearTimeout(mountTimerRef.current);
      mountTimerRef.current = null;
    }
    setIsAppMounted(true);

    if (reduceMotionRef.current) {
      homeRevealScale.setValue(1);
      homeRevealTranslateY.setValue(0);
      Animated.timing(homeRevealOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      return;
    }

    Animated.parallel([
      Animated.timing(homeRevealOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(homeRevealScale, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(homeRevealTranslateY, {
        toValue: 0,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  };

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: isSplashActive ? '#000000' : PALETTE.base }}>
      <RootErrorBoundary>
        <SafeAreaProvider style={{ flex: 1, backgroundColor: isSplashActive ? '#000000' : PALETTE.base }}>
          <StatusBar style="light" />
          <Animated.View
            style={{
              flex: 1,
              backgroundColor: PALETTE.base,
              opacity: isSplashActive ? homeRevealOpacity : 1,
              transform: isSplashActive
                ? [{ scale: homeRevealScale }, { translateY: homeRevealTranslateY }]
                : [],
            }}
          >
            {isAppMounted ? <AppNavigator /> : null}
          </Animated.View>
          {isSplashActive && (
            <AnimatedSplashScreen
              onVideoPlaying={handleVideoPlaying}
              onStartReveal={handleRevealHome}
              onFinish={() => setIsSplashActive(false)}
            />
          )}
        </SafeAreaProvider>
      </RootErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    backgroundColor: PALETTE.base,
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  errorTitle: {
    color: PALETTE.destructive,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
  },
  errorMessage: {
    color: PALETTE.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 16,
  },
  errorScroll: {
    flex: 1,
    backgroundColor: PALETTE.surface,
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  errorStack: {
    color: PALETTE.textMuted,
    fontSize: 11,
    fontFamily: 'monospace',
    lineHeight: 16,
  },
});
