import 'react-native-gesture-handler';
import React, { Component, ErrorInfo, ReactNode, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, LogBox, Animated, Easing } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/navigation/AppNavigator';
import { AnimatedSplashScreen } from './src/components/common/AnimatedSplashScreen';
import { PlayerManager } from './src/services/audio/playerManager';
import { getDatabase } from './src/services/storage/database';
import { initProfileStore } from './src/store/useProfileStore';

// Suppress third-party/Expo Go platform notices that render a bottom LogBox bar over navigation tabs
LogBox.ignoreLogs([
  'Due to changes in Android\'s permission requirements',
  'ImageBackground is deprecated',
  'expo-audio playback service',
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
          <Text style={styles.errorTitle}>Vemodra Diagnostic Error</Text>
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
  const homeRevealOpacity = useRef(new Animated.Value(0)).current;
  const homeRevealScale = useRef(new Animated.Value(0.965)).current;
  const homeRevealTranslateY = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    // Warm up native audio engine & SQLite storage & profile on app mount
    PlayerManager.initialize().catch(() => {});
    initProfileStore().catch(() => {});
    getDatabase().catch(() => {});
  }, []);

  const handleRevealHome = () => {
    Animated.parallel([
      Animated.timing(homeRevealOpacity, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(homeRevealScale, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(homeRevealTranslateY, {
        toValue: 0,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  };

  return (
    <RootErrorBoundary>
      <SafeAreaProvider style={{ flex: 1, backgroundColor: '#09080D' }}>
        <StatusBar style="light" />
        <Animated.View
          style={{
            flex: 1,
            backgroundColor: '#09080D',
            opacity: isSplashActive ? homeRevealOpacity : 1,
            transform: isSplashActive
              ? [{ scale: homeRevealScale }, { translateY: homeRevealTranslateY }]
              : [],
          }}
        >
          <AppNavigator />
        </Animated.View>
        {isSplashActive && (
          <AnimatedSplashScreen
            onStartReveal={handleRevealHome}
            onFinish={() => setIsSplashActive(false)}
          />
        )}
      </SafeAreaProvider>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    backgroundColor: '#09080D',
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  errorTitle: {
    color: '#F87171',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
  },
  errorMessage: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 16,
  },
  errorScroll: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 8,
    padding: 12,
  },
  errorStack: {
    color: '#94A3B8',
    fontSize: 11,
    fontFamily: 'monospace',
    lineHeight: 16,
  },
});
