import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, Animated } from 'react-native';
import Image from '../common/ArtworkImage';
import { useVideoPlayer, VideoView } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { PALETTE } from '../../theme/colors';

interface CanvasVideoBackdropProps {
  videoUrl: string;
  fallbackArtwork: string;
  isPlaying: boolean;
  height: number;
}

const CLIP_START_SECONDS = 8;
const CLIP_END_SECONDS = 20;

/**
 * Top-half bounded Spotify Canvas looping video snippet rendered cleanly behind the
 * album cover and fading seamlessly into solid Obsidian right at the song title row.
 */
export const CanvasVideoBackdrop: React.FC<CanvasVideoBackdropProps> = ({
  videoUrl,
  fallbackArtwork,
  isPlaying,
  height,
}) => {
  const [isReady, setIsReady] = useState(false);
  const videoOpacity = useRef(new Animated.Value(0)).current;
  const hasSeekedInitialRef = useRef(false);

  const player = useVideoPlayer(videoUrl, (p) => {
    p.loop = true;
    p.muted = true;
    p.volume = 0;
    p.audioMixingMode = 'mixWithOthers';
    p.timeUpdateEventInterval = 0.5;
  });

  useEffect(() => {
    setIsReady(false);
    hasSeekedInitialRef.current = false;
    videoOpacity.setValue(0);
  }, [videoUrl]);

  useEffect(() => {
    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') {
        setIsReady(true);
        if (!hasSeekedInitialRef.current && player.duration > 28) {
          hasSeekedInitialRef.current = true;
          try {
            player.currentTime = CLIP_START_SECONDS;
          } catch {}
        }
        if (isPlaying) {
          try {
            player.play();
          } catch {}
        }
        Animated.timing(videoOpacity, {
          toValue: 0.78,
          duration: 380,
          useNativeDriver: true,
        }).start();
      } else if (status === 'error') {
        setIsReady(false);
        videoOpacity.setValue(0);
      }
    });

    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      if (player.duration > 28 && currentTime >= CLIP_END_SECONDS) {
        try {
          player.currentTime = CLIP_START_SECONDS;
        } catch {}
      }
    });

    return () => {
      statusSub.remove();
      timeSub.remove();
    };
  }, [player, isPlaying]);

  useEffect(() => {
    if (!isReady) return;
    try {
      if (isPlaying) {
        player.play();
      } else {
        player.pause();
      }
    } catch {}
  }, [isPlaying, isReady, player]);

  return (
    <View style={[styles.canvasRegion, { height }]} pointerEvents="none">
      {/* Rich blurred album artwork glow matching cover palette when no video plays */}
      <Image
        source={{ uri: fallbackArtwork, cache: 'force-cache' }}
        style={styles.ambientArtwork}
        blurRadius={26}
        resizeMode="cover"
      />

      {/* Muted looping video snippet bounded strictly to the top half */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: videoOpacity }]}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          nativeControls={false}
          surfaceType="textureView"
        />
      </Animated.View>

      {/* Smooth vertical fade ending at 100% Obsidian at the song title edge */}
      <LinearGradient
        colors={[
          'rgba(9, 8, 13, 0.22)',
          'rgba(9, 8, 13, 0.44)',
          'rgba(9, 8, 13, 0.84)',
          PALETTE.base,
        ]}
        locations={[0, 0.45, 0.82, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  canvasRegion: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: PALETTE.base,
    overflow: 'hidden',
  },
  ambientArtwork: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    opacity: 0.86,
  },
});
