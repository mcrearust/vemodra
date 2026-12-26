import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';

const PRELOAD_FALLBACK_MS = 8500;
const POST_PLAY_FALLBACK_MS = 3600;

interface AnimatedSplashScreenProps {
  onVideoPlaying?: () => void;
  onStartReveal?: () => void;
  onFinish: () => void;
}

/**
 * Full-portrait pure-black (#000000) opening screen for 9:16 opening-logo-maroon.mp4.
 * Uses TextureView with deferred playback until readyToPlay so the full 3.0s
 * logo draw animation plays smoothly without cropping or premature cutoff.
 */
export const AnimatedSplashScreen: React.FC<AnimatedSplashScreenProps> = ({
  onVideoPlaying,
  onStartReveal,
  onFinish,
}) => {
  const veilOpacity = useRef(new Animated.Value(1)).current;
  const veilScale = useRef(new Animated.Value(1)).current;
  const [hasFirstFrame, setHasFirstFrame] = useState(false);
  const [isVideoCleared, setIsVideoCleared] = useState(false);

  const hasExitedRef = useRef(false);
  const hasStartedRef = useRef(false);
  const reduceMotionRef = useRef(false);
  const postPlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onVideoPlayingRef = useRef(onVideoPlaying);
  const onStartRevealRef = useRef(onStartReveal);
  const onFinishRef = useRef(onFinish);

  onVideoPlayingRef.current = onVideoPlaying;
  onStartRevealRef.current = onStartReveal;
  onFinishRef.current = onFinish;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotionRef.current = Boolean(enabled);
      })
      .catch(() => {});
  }, []);

  const player = useVideoPlayer(require('../../../assets/opening-logo-maroon.mp4'), (p) => {
    p.loop = false;
    p.muted = false;
    p.volume = 1.0;
    p.audioMixingMode = 'mixWithOthers';
    p.timeUpdateEventInterval = 0.05;
  });

  const triggerExit = () => {
    if (hasExitedRef.current) return;
    hasExitedRef.current = true;

    if (postPlayTimerRef.current) {
      clearTimeout(postPlayTimerRef.current);
      postPlayTimerRef.current = null;
    }

    try {
      player.pause();
    } catch {}
    setIsVideoCleared(true);
    onStartRevealRef.current?.();

    const reduceMotion = reduceMotionRef.current;
    Animated.parallel([
      Animated.timing(veilOpacity, {
        toValue: 0,
        duration: reduceMotion ? 160 : 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      ...(reduceMotion
        ? []
        : [
            Animated.timing(veilScale, {
              toValue: 1.02,
              duration: 380,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ]),
    ]).start(() => {
      onFinishRef.current();
    });
  };

  useEffect(() => {
    const startPlayback = () => {
      if (hasStartedRef.current || hasExitedRef.current) return;
      hasStartedRef.current = true;
      try {
        player.currentTime = 0;
        player.play();
      } catch {}
      onVideoPlayingRef.current?.();
      postPlayTimerRef.current = setTimeout(() => {
        triggerExit();
      }, POST_PLAY_FALLBACK_MS);
    };

    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') {
        startPlayback();
      } else if (status === 'error') {
        triggerExit();
      }
    });

    const endSub = player.addListener('playToEnd', () => {
      triggerExit();
    });

    if (player.status === 'readyToPlay') {
      startPlayback();
    }

    const preloadSafetyTimer = setTimeout(() => {
      if (!hasStartedRef.current) {
        triggerExit();
      }
    }, PRELOAD_FALLBACK_MS);

    return () => {
      clearTimeout(preloadSafetyTimer);
      if (postPlayTimerRef.current) {
        clearTimeout(postPlayTimerRef.current);
        postPlayTimerRef.current = null;
      }
      statusSub.remove();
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
        <View style={[styles.videoWrap, { opacity: hasFirstFrame ? 1 : 0 }]}>
          <VideoView
            player={player}
            style={styles.fullPortraitVideo}
            contentFit="contain"
            nativeControls={false}
            surfaceType="textureView"
            onFirstFrameRender={() => setHasFirstFrame(true)}
          />
        </View>
      )}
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
  videoWrap: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  fullPortraitVideo: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
});
