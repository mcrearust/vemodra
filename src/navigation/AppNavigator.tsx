import React, { useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  NavigationContainer,
  DarkTheme,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurTargetView } from 'expo-blur';
import { HomeScreen } from '../screens/HomeScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { LibraryScreen } from '../screens/LibraryScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { FloatingMiniPlayer } from '../components/player/FloatingMiniPlayer';
import { NowPlayingModal } from '../components/player/NowPlayingModal';
import { ArtistProfileModal } from '../components/artist/ArtistProfileModal';
import { IOSGlassTabBar, TabRouteName } from '../components/navigation/IOSGlassTabBar';
import { PALETTE } from '../theme/colors';

const Tab = createBottomTabNavigator();

const customDarkTheme = {
  ...DarkTheme,
  dark: true,
  colors: {
    ...DarkTheme.colors,
    background: PALETTE.base,
    card: PALETTE.surface,
    border: PALETTE.border,
    text: PALETTE.textPrimary,
    primary: PALETTE.accent,
  },
};

export const AppNavigator: React.FC = () => {
  const insets = useSafeAreaInsets();
  const miniPlayerBottomOffset = Math.max(insets.bottom, 12) + 74;

  const blurTargetRef = useRef<React.ComponentRef<typeof View>>(null);
  const navigationRef = useNavigationContainerRef();
  const [activeTabIndex, setActiveTabIndex] = useState(0);

  const syncActiveTabIndex = () => {
    const idx = navigationRef.getRootState()?.index;
    if (typeof idx === 'number') {
      setActiveTabIndex(idx);
    }
  };

  const handleSelectTab = (routeName: TabRouteName) => {
    if (navigationRef.isReady()) {
      navigationRef.navigate(routeName as never);
    }
  };

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={customDarkTheme}
      onReady={syncActiveTabIndex}
      onStateChange={syncActiveTabIndex}
    >
      <View style={styles.rootContainer}>
        {/* BlurTargetView wraps only the screens so the sibling dock can blur live content */}
        <BlurTargetView ref={blurTargetRef} style={styles.blurTarget}>
          <Tab.Navigator
            detachInactiveScreens={false}
            tabBar={() => null}
            screenOptions={{
              headerShown: false,
              lazy: false,
              freezeOnBlur: false,
              tabBarStyle: {
                position: 'absolute',
                backgroundColor: 'transparent',
                borderTopWidth: 0,
                elevation: 0,
                height: 0,
              },
            }}
            sceneContainerStyle={{
              backgroundColor: PALETTE.base,
            }}
          >
            <Tab.Screen name="Beranda" component={HomeScreen} />
            <Tab.Screen name="Cari" component={SearchScreen} />
            <Tab.Screen name="Koleksi" component={LibraryScreen} />
            <Tab.Screen name="Profil" component={ProfileScreen} />
          </Tab.Navigator>
        </BlurTargetView>

        {/* Global Floating Liquid Glass Bottom Dock (outside BlurTargetView for real GPU blur) */}
        <IOSGlassTabBar
          activeIndex={activeTabIndex}
          onSelectTab={handleSelectTab}
          blurTarget={blurTargetRef}
        />

        {/* Global Floating Mini-Player mounted right above the docked navigation bar */}
        <FloatingMiniPlayer bottomOffset={miniPlayerBottomOffset} />

        {/* Global Full-Screen Artist Profile Modal */}
        <ArtistProfileModal />

        {/* Global Full-Screen Now Playing Modal */}
        <NowPlayingModal />
      </View>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: PALETTE.base,
  },
  blurTarget: {
    flex: 1,
    backgroundColor: PALETTE.base,
  },
});
