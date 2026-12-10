import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Animated,
  Easing,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';

const CUTOFF_SECONDS = 5.75;
const FALLBACK_EXIT_MS = 7500;

interface AnimatedSplashScreenProps {
  onStartReveal?: () => void;
  onFinish: () => void;
}

/**
 * Full-portrait pitch-black (#000000) opening screen for 9:16 openingapk.mp4
 * followed by a two-stage veil dissolution into the main Home experience.
 */
export const AnimatedSplashScreen: React.FC<AnimatedSplashScreenProps> = ({
  onStartReveal,
  onFinish,
}) => {
  const curtainOpacity = useRef(new Animated.Value(0)).current;
  const veilOpacity = useRef(new Animated.Value(1)).current;
  const veilScale = useRef(new Animated.Value(1)).current;
  const [isVideoCleared, setIsVideoCleared] = useState(false);

  const hasExitedRef = useRef(false);
  const hasStartedRef = useRef(false);

  const player = useVideoPlayer(require('../../../assets/openingapk.mp4'), (p) => {
    p.loop = false;
    p.muted = false;
    p.volume = 1.0;
    p.audioMixingMode = 'mixWithOthers';
    p.timeUpdateEventInterval = 0.15;
    p.play();
  });

  const triggerExit = () => {
    if (hasExitedRef.current) return;
    hasExitedRef.current = true;

    // Stage 1: Melt video softly into pure black curtain before unmounting SurfaceView
    Animated.timing(curtainOpacity, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      try {
        player.pause();
      } catch {}
      setIsVideoCleared(true);
      onStartReveal?.();

      // Stage 2: Smoothly dissolve the Obsidian veil to reveal Home rising in
      Animated.parallel([
        Animated.timing(veilOpacity, {
          toValue: 0,
          duration: 520,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(veilScale, {
          toValue: 1.04,
          duration: 520,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        onFinish();
      });
    });
  };

  useEffect(() => {
    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay' && !hasStartedRef.current) {
        hasStartedRef.current = true;
        try {
          player.play();
        } catch {}
      } else if (status === 'error') {
        triggerExit();
      }
    });

    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      if (currentTime >= CUTOFF_SECONDS) {
        triggerExit();
      }
    });

    const endSub = player.addListener('playToEnd', () => {
      triggerExit();
    });

    const progressWatcher = setInterval(() => {
      if (hasExitedRef.current) return;
      try {
        if (player.currentTime >= CUTOFF_SECONDS) {
          triggerExit();
        }
      } catch {}
    }, 200);

    const safetyTimer = setTimeout(() => {
      triggerExit();
    }, FALLBACK_EXIT_MS);

    return () => {
      clearInterval(progressWatcher);
      clearTimeout(safetyTimer);
      statusSub.remove();
      timeSub.remove();
      endSub.remove();
    };
  }, [player]);

  return (
    <Animated.View
      style={[
        styles.overlayContainer,
        {
          opacity: veilOpacity,
          transform: [{ scale: veilScale }],
        },
      ]}
      pointerEvents={isVideoCleared ? 'none' : 'auto'}
    >
      <StatusBar style="light" />

      {!isVideoCleared && (
        <>
          <VideoView
            player={player}
            style={styles.fullPortraitVideo}
            contentFit="contain"
            nativeControls={false}
            surfaceType="surfaceView"
          />

          <LinearGradient
            colors={['#000000', 'transparent']}
            style={styles.topFeather}
            pointerEvents="none"
          />
          <LinearGradient
            colors={['transparent', '#000000']}
            style={styles.bottomFeather}
            pointerEvents="none"
          />
        </>
      )}

      {/* Stage-1 black curtain dissolves SurfaceView cleanly before Stage-2 veil fade */}
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.blackCurtain, { opacity: curtainOpacity }]}
        pointerEvents="none"
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlayContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999999,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullPortraitVideo: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  topFeather: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 44,
  },
  bottomFeather: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 44,
  },
  blackCurtain: {
    backgroundColor: '#000000',
  },
});
