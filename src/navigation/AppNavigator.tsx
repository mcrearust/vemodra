import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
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
    background: '#09080D',
    card: '#09080D',
    border: 'transparent',
    text: '#F8FAFC',
    primary: PALETTE.coralAccent,
  },
};

export const AppNavigator: React.FC = () => {
  const miniPlayerBottomOffset = Platform.OS === 'ios' ? 98 : 90;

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
            backgroundColor: '#09080D',
          }}
        >
          <Tab.Screen name="Beranda" component={HomeScreen} />
          <Tab.Screen name="Cari" component={SearchScreen} />
          <Tab.Screen name="Koleksi" component={LibraryScreen} />
          <Tab.Screen name="Profil" component={ProfileScreen} />
        </Tab.Navigator>

        {/* Global Floating Mini-Player mounted right above the floating iOS Glass TabBar */}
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
    backgroundColor: '#09080D',
  },
});
