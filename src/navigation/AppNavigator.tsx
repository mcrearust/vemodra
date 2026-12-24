import React from 'react';
import { View, StyleSheet } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/HomeScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { LibraryScreen } from '../screens/LibraryScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { FloatingMiniPlayer } from '../components/player/FloatingMiniPlayer';
import { NowPlayingModal } from '../components/player/NowPlayingModal';
import { ArtistProfileModal } from '../components/artist/ArtistProfileModal';
import { IOSGlassTabBar } from '../components/navigation/IOSGlassTabBar';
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

  return (
    <NavigationContainer theme={customDarkTheme}>
      <View style={styles.rootContainer}>
        <Tab.Navigator
          detachInactiveScreens={false}
          tabBar={(props) => <IOSGlassTabBar {...props} />}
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
});
