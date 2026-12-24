import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import { Track } from '../../types/music';
import { hdArtworkUrl } from '../../utils/artwork';
import { MMKVService, StorageKeys } from '../storage/mmkvStorage';
import { DatabaseService } from '../storage/database';
import {
  initializeStreamResolver,
  invalidateStreamUrl,
  isStreamResolverAvailable,
  prewarmStreamUrl,
  resolveAudioUrl,
} from './streamResolver';

const NativeKotlinAudio: any =
  Platform.OS === 'android' ? NativeModules.VemodraNativeAudio : null;

// Detect Expo Go accurately without checking expoGoConfig (SDK 58 returns embedded app.json for expoGoConfig in standalone APKs)
const IS_EXPO_GO =
  Constants.executionEnvironment === 'storeClient' ||
  (Constants as any).appOwnership === 'expo' ||
  (Platform.OS === 'android' && !NativeKotlinAudio);

const USE_NATIVE_KOTLIN_AUDIO = Boolean(NativeKotlinAudio && !IS_EXPO_GO);

let ExpoAudioModule: any = null;
if (!USE_NATIVE_KOTLIN_AUDIO) {
  try {
    ExpoAudioModule = require('expo-audio');
  } catch {
    ExpoAudioModule = null;
  }
}

export interface PlaybackStatusUpdate {
  isPlaying: boolean;
  position: number;
  duration: number;
  isBuffering?: boolean;
  playWhenReady?: boolean;
  isSuppressed?: boolean;
  failed?: boolean;
}

let isPlayerInitialized = false;
let isSwitchingTrack = false;
let expoAudioPlayerInstance: any = null;
let statusSub: { remove?: () => void } | null = null;
let nativeStatusSub: { remove?: () => void } | null = null;
let nativeCommandSub: { remove?: () => void } | null = null;
let activeTrackRef: Track | null = null;
let onStatusUpdateCallback: ((status: PlaybackStatusUpdate) => void) | null = null;
let onPlaybackFinishedCallback: (() => void) | null = null;
let onPlaybackErrorCallback: ((info: { track: Track | null; reason: string }) => void) | null = null;
let onRemoteNextCallback: (() => void) | null = null;
let onRemotePreviousCallback: (() => void) | null = null;
let lastTrackFinishedTimestamp = 0;
let lastPlaybackErrorTimestamp = 0;
let currentPlayRequestId = 0;
let notificationPermissionRequested = false;

/**
 * Android 13+ needs POST_NOTIFICATIONS before the media notification can be
 * shown. Requested lazily on the first play so the prompt has context. If the
 * request could not be shown (no foreground activity yet) or was denied, allow
 * a later play to ask again instead of locking the flag forever.
 */
function ensureNotificationPermission(): void {
  if (!NativeKotlinAudio || notificationPermissionRequested) return;
  notificationPermissionRequested = true;
  try {
    const request = NativeKotlinAudio.requestNotificationPermission?.();
    request?.then?.((granted: boolean) => {
      if (!granted) notificationPermissionRequested = false;
    })?.catch?.(() => {
      notificationPermissionRequested = false;
    });
  } catch {
    notificationPermissionRequested = false;
  }
}

/**
 * Resolve the audio URL fully on-device. There is no server fallback anymore:
 * every stream is extracted locally through NewPipeExtractor.
 */
async function resolvePlaybackUrl(track: Track, force: boolean = false): Promise<string> {
  const rawUrl = track.url || '';
  if (
    track.isLocal ||
    rawUrl.startsWith('file://') ||
    rawUrl.startsWith('content://') ||
    rawUrl.startsWith('asset://')
  ) {
    return rawUrl;
  }

  try {
    const nativeUrl = await resolveAudioUrl(track, { force });
    if (nativeUrl) return nativeUrl;
  } catch {}

  return '';
}

function attachPlayerListener(player: any) {
  if (statusSub && typeof statusSub.remove === 'function') {
    try { statusSub.remove(); } catch {}
    statusSub = null;
  }

  if (typeof player.addListener !== 'function') return;

  statusSub = player.addListener('playbackStatusUpdate', (status: any) => {
    if (isSwitchingTrack) return;
    if (player.volume !== undefined && player.volume < 1.0) {
      try { player.volume = 1.0; } catch {}
    }

    const activeTrack = activeTrackRef;
    const currentTime = status.currentTime || 0;
    const trackDuration = status.duration || activeTrack?.duration || 0;

    onStatusUpdateCallback?.({
      isPlaying: Boolean(status.playing),
      position: currentTime,
      duration: trackDuration,
      isBuffering: Boolean(status.isBuffering),
    });

    const isFinished = Boolean(
      status.didJustFinish ||
      (trackDuration > 8 && currentTime >= trackDuration - 0.75)
    );
    if (isFinished) {
      const now = Date.now();
      if (now - lastTrackFinishedTimestamp > 2500) {
        lastTrackFinishedTimestamp = now;
        onPlaybackFinishedCallback?.();
      }
    }
  });
}

function sendPrewarmRequest(_ids: string[]) {
  // Legacy no-op: prewarming now happens on-device via prewarmStreamUrl().
}

let nextPreloadTimer: ReturnType<typeof setTimeout> | null = null;
const clientPreloadedUrls: string[] = [];
const MAX_CLIENT_PRELOADED = 2;

async function preloadStreamToDeviceRam(track?: Track | null) {
  if (!track) return;
  if (
    track.isLocal ||
    track.url?.startsWith('file://') ||
    track.url?.startsWith('content://') ||
    track.url?.startsWith('asset://')
  ) {
    return;
  }

  let url: string | null = null;
  try {
    url = await resolveAudioUrl(track);
  } catch {}
  if (!url) return;
  if (url.startsWith('file://')) return;

  if (USE_NATIVE_KOTLIN_AUDIO) {
    try {
      NativeKotlinAudio.preload(url, 512 * 1024);
    } catch {}
    return;
  }

  if (!ExpoAudioModule?.preload || clientPreloadedUrls.includes(url)) return;

  if (clientPreloadedUrls.length >= MAX_CLIENT_PRELOADED) {
    const oldest = clientPreloadedUrls.shift();
    if (oldest && typeof ExpoAudioModule.clearPreloadedSource === 'function') {
      try {
        ExpoAudioModule.clearPreloadedSource(oldest)?.catch?.(() => {});
      } catch {}
    }
  }

  clientPreloadedUrls.push(url);
  try {
    ExpoAudioModule.preload(url, 8)?.catch?.(() => {});
  } catch {}
}

function attachNativeKotlinListeners() {
  if (!NativeKotlinAudio || nativeStatusSub) return;
  const emitter = new NativeEventEmitter(NativeKotlinAudio);

  nativeStatusSub = emitter.addListener('VemodraAudioStatus', (status: any) => {
    if (isSwitchingTrack) return;
    const activeTrack = activeTrackRef;
    const pos = typeof status?.position === 'number' ? status.position : 0;
    const dur = typeof status?.duration === 'number' && status.duration > 0
      ? status.duration
      : (activeTrack?.duration || 0);

    onStatusUpdateCallback?.({
      isPlaying: Boolean(status?.isPlaying),
      position: pos,
      duration: dur,
      isBuffering: Boolean(status?.isBuffering),
      playWhenReady: typeof status?.playWhenReady === 'boolean' ? status.playWhenReady : undefined,
      isSuppressed: typeof status?.isSuppressed === 'boolean' ? status.isSuppressed : undefined,
    });

    const metadataDuration = Number(activeTrack?.duration || 0);
    const errorMessage =
      typeof status?.error === 'string' && status.error.length > 0
        ? status.error
        : null;
    const endedEarly = Boolean(
      status?.didJustFinish &&
        metadataDuration > 8 &&
        pos > 0 &&
        pos < metadataDuration - 8
    );

    if (errorMessage || endedEarly) {
      const now = Date.now();
      if (now - lastPlaybackErrorTimestamp > 1500) {
        lastPlaybackErrorTimestamp = now;
        onPlaybackErrorCallback?.({
          track: activeTrack,
          reason: errorMessage || 'stream-ended-early',
        });
      }
      return;
    }

    if (status?.didJustFinish) {
      const now = Date.now();
      if (now - lastTrackFinishedTimestamp > 2000) {
        lastTrackFinishedTimestamp = now;
        onPlaybackFinishedCallback?.();
      }
    }
  });

  nativeCommandSub = emitter.addListener('VemodraAudioCommand', (evt: any) => {
    const cmd = evt?.command;
    if (cmd === 'next') {
      onRemoteNextCallback?.();
    } else if (cmd === 'previous') {
      onRemotePreviousCallback?.();
    }
  });
}

function scheduleNextTrackBufferPreload(nextTrack?: Track) {
  if (nextPreloadTimer) {
    clearTimeout(nextPreloadTimer);
    nextPreloadTimer = null;
  }
  if (!nextTrack) return;

  nextPreloadTimer = setTimeout(() => {
    void preloadStreamToDeviceRam(nextTrack);
  }, 1200);
}

export const PlayerManager = {
  isUsingExpoGo: IS_EXPO_GO,
  isUsingNativeKotlinAudio: USE_NATIVE_KOTLIN_AUDIO,

  setOnStatusUpdate(cb: (status: PlaybackStatusUpdate) => void) {
    onStatusUpdateCallback = cb;
  },

  setOnPlaybackFinished(cb: () => void) {
    onPlaybackFinishedCallback = cb;
  },

  setOnPlaybackError(cb: (info: { track: Track | null; reason: string }) => void) {
    onPlaybackErrorCallback = cb;
  },

  /** Drop cached URLs for a track after a playback failure. */
  invalidateTrack(track: Track | null | undefined): void {
    invalidateStreamUrl(track);
  },

  setOnRemoteNext(cb: () => void) {
    onRemoteNextCallback = cb;
  },

  setOnRemotePrevious(cb: () => void) {
    onRemotePreviousCallback = cb;
  },

  async initialize(): Promise<void> {
    if (isPlayerInitialized) return;

    if (USE_NATIVE_KOTLIN_AUDIO) {
      try {
        attachNativeKotlinListeners();
        await NativeKotlinAudio.initialize();
        ensureNotificationPermission();
      } catch (err) {
        console.warn('VemodraNativeAudio initialize warning:', err);
      }
      // Warm up NewPipeExtractor in the background; cheap and makes the first
      // on-device resolve a little faster.
      void initializeStreamResolver();
      isPlayerInitialized = true;
      return;
    }

    if (ExpoAudioModule?.setAudioModeAsync) {
      try {
        await ExpoAudioModule.setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: 'doNotMix',
          shouldPlayInBackground: true,
          shouldRouteThroughEarpiece: false,
        });
      } catch (err) {
        console.warn('setAudioModeAsync warning:', err);
      }
    }

    if (ExpoAudioModule?.setIsAudioActiveAsync) {
      try {
        await ExpoAudioModule.setIsAudioActiveAsync(true);
      } catch {}
    }

    isPlayerInitialized = true;
  },

  async playTrack(
    track: Track,
    queueList?: Track[],
    forceResolve: boolean = false,
    startPositionSec: number = 0
  ): Promise<void> {
    const requestId = ++currentPlayRequestId;
    activeTrackRef = track;
    isSwitchingTrack = true;

    if (!isPlayerInitialized) {
      await this.initialize();
    }

    if (USE_NATIVE_KOTLIN_AUDIO) {
      ensureNotificationPermission();
    }

    const finalPlayUrl = await resolvePlaybackUrl(track, forceResolve);
    if (!finalPlayUrl || requestId !== currentPlayRequestId) {
      if (requestId === currentPlayRequestId) {
        isSwitchingTrack = false;
        // Extraction failed (age-gated/region-blocked/network). Clear the
        // loading state so the UI doesn't spin forever.
        onStatusUpdateCallback?.({
          isPlaying: false,
          position: 0,
          duration: track.duration || 0,
          isBuffering: false,
          playWhenReady: false,
          failed: true,
        });
      }
      return;
    }

    if (USE_NATIVE_KOTLIN_AUDIO) {
      try {
        await NativeKotlinAudio.playTrack(
          finalPlayUrl,
          track.title || 'Vemodra Track',
          track.artist || 'Vemodra',
          track.album || '',
          hdArtworkUrl(track.artwork) || null,
          Number(track.duration || 0),
          Number(startPositionSec > 0.5 ? startPositionSec : 0)
        );
        if (requestId !== currentPlayRequestId) {
          return;
        }
        isSwitchingTrack = false;
      } catch (err) {
        console.warn('VemodraNativeAudio playTrack warning:', err);
        if (requestId === currentPlayRequestId) {
          isSwitchingTrack = false;
          onStatusUpdateCallback?.({
            isPlaying: false,
            position: 0,
            duration: track.duration || 0,
            isBuffering: false,
            playWhenReady: false,
            failed: true,
          });
        }
      }
    } else if (ExpoAudioModule?.createAudioPlayer) {
      try {
        let player = expoAudioPlayerInstance;

        if (player && typeof player.replace === 'function') {
          try { player.pause(); } catch {}
          player.replace(finalPlayUrl);
        } else {
          if (player) {
            try {
              player.pause();
              if (typeof player.remove === 'function') player.remove();
            } catch {}
            expoAudioPlayerInstance = null;
          }
          player = ExpoAudioModule.createAudioPlayer(finalPlayUrl, {
            updateInterval: 250,
            keepAudioSessionActive: true,
          });
          attachPlayerListener(player);
          expoAudioPlayerInstance = player;
        }

        if (requestId !== currentPlayRequestId) {
          return;
        }

        player.volume = 1.0;
        player.muted = false;
        if (startPositionSec > 0.5 && typeof player.seekTo === 'function') {
          try {
            await player.seekTo(startPositionSec);
          } catch {}
        }
        player.play();

        if (requestId !== currentPlayRequestId) {
          return;
        }
        isSwitchingTrack = false;

        // iOS standalone / custom dev builds only (Android uses VemodraMediaService, Expo Go lacks AudioControlsService)
        if (Platform.OS === 'ios' && !IS_EXPO_GO && typeof player.setActiveForLockScreen === 'function') {
          try {
            player.setActiveForLockScreen(
              true,
              {
                title: track.title,
                artist: `${track.artist} - Vemodra`,
                albumTitle: track.album ? `${track.album} - Vemodra` : 'Vemodra Music',
                artworkUrl:
                  hdArtworkUrl(track.artwork) ||
                  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80',
              },
              {
                showNextTrack: true,
                showPreviousTrack: true,
                showSeekForward: true,
                showSeekBackward: true,
              }
            );
          } catch {}
        }
      } catch (err) {
        console.warn('Expo Audio playback warning:', err);
        if (requestId === currentPlayRequestId) {
          isSwitchingTrack = false;
          onStatusUpdateCallback?.({
            isPlaying: false,
            position: 0,
            duration: track.duration || 0,
            isBuffering: false,
            playWhenReady: false,
            failed: true,
          });
        }
      }
    }

    // Prewarm up to 3 upcoming tracks on VPS & buffer the immediate next track into RAM after playback begins
    if (Array.isArray(queueList) && queueList.length > 1) {
      const idx = queueList.findIndex((t) => t.id === track.id);
      const upcoming = idx >= 0
        ? [queueList[idx + 1], queueList[idx + 2], queueList[idx + 3]].filter(
            (t): t is Track => Boolean(t)
          )
        : queueList.filter((t) => t.id !== track.id).slice(0, 3);
      if (isStreamResolverAvailable) {
        upcoming.forEach((t) => prewarmStreamUrl(t));
      } else {
        sendPrewarmRequest(upcoming.map((t) => t.id));
      }
      scheduleNextTrackBufferPreload(upcoming[0]);
    }

    MMKVService.setObject(StorageKeys.LAST_PLAYED_TRACK, track);
    DatabaseService.recordHistory(track).catch(() => {});
  },

  async togglePlayPause(isPlaying: boolean): Promise<void> {
    if (isPlaying && isSwitchingTrack) {
      currentPlayRequestId++;
      isSwitchingTrack = false;
    }
    if (USE_NATIVE_KOTLIN_AUDIO) {
      try {
        if (isPlaying) {
          await NativeKotlinAudio.pause();
        } else {
          await NativeKotlinAudio.resume();
        }
      } catch {}
      return;
    }
    if (expoAudioPlayerInstance) {
      try {
        if (isPlaying) {
          expoAudioPlayerInstance.pause();
        } else {
          expoAudioPlayerInstance.volume = 1.0;
          expoAudioPlayerInstance.play();
        }
      } catch {}
    }
  },

  async skipToNext(): Promise<void> {},

  async skipToPrevious(): Promise<void> {},

  async seekTo(position: number): Promise<void> {
    if (USE_NATIVE_KOTLIN_AUDIO) {
      try {
        await NativeKotlinAudio.seekTo(position);
      } catch {}
      return;
    }
    if (expoAudioPlayerInstance) {
      try {
        if (typeof expoAudioPlayerInstance.seekTo === 'function') {
          await expoAudioPlayerInstance.seekTo(position);
          expoAudioPlayerInstance.volume = 1.0;
        }
      } catch {}
    }
  },

  async setRepeatMode(mode: 'off' | 'track' | 'queue'): Promise<void> {
    if (USE_NATIVE_KOTLIN_AUDIO) {
      try {
        await NativeKotlinAudio.setRepeatTrack(mode === 'track');
      } catch {}
    } else if (expoAudioPlayerInstance) {
      try {
        if (typeof expoAudioPlayerInstance.setLooping === 'function') {
          expoAudioPlayerInstance.setLooping(mode === 'track');
        }
      } catch {}
    }
    MMKVService.setString(StorageKeys.REPEAT_MODE, mode);
  },

  async stop(): Promise<void> {
    currentPlayRequestId++;
    isSwitchingTrack = false;
    activeTrackRef = null;
    if (USE_NATIVE_KOTLIN_AUDIO) {
      try {
        await NativeKotlinAudio.stop();
      } catch {}
      return;
    }
    if (statusSub && typeof statusSub.remove === 'function') {
      try { statusSub.remove(); } catch {}
      statusSub = null;
    }
    if (expoAudioPlayerInstance) {
      try {
        if (Platform.OS === 'ios' && !IS_EXPO_GO && typeof expoAudioPlayerInstance.clearLockScreenControls === 'function') {
          expoAudioPlayerInstance.clearLockScreenControls();
        }
        expoAudioPlayerInstance.pause();
        if (typeof expoAudioPlayerInstance.remove === 'function') {
          expoAudioPlayerInstance.remove();
        }
      } catch {}
      expoAudioPlayerInstance = null;
    }
  },

  /**
   * Pre-resolve stream URL on-device and begin instant RAM preload on finger down.
   */
  prewarmTrack(track?: Track | null): void {
    if (!track) return;
    if (
      track.isLocal ||
      track.url?.startsWith('file://') ||
      track.url?.startsWith('content://') ||
      track.url?.startsWith('asset://')
    ) {
      return;
    }

    if (isStreamResolverAvailable) {
      prewarmStreamUrl(track);
    } else if (track.id) {
      sendPrewarmRequest([track.id]);
    }
  },

  /**
   * Pre-resolve up to 4 visible remote tracks on-device & preload the #1 lead
   * track into device RAM.
   */
  prewarmTracks(tracks: Track[]): void {
    if (!Array.isArray(tracks) || tracks.length === 0) return;
    const remoteTracks = tracks.filter(
      (t) =>
        t &&
        t.id &&
        !t.isLocal &&
        !t.url?.startsWith('file://') &&
        !t.url?.startsWith('content://') &&
        !t.url?.startsWith('asset://')
    );
    if (remoteTracks.length === 0) return;

    if (isStreamResolverAvailable) {
      remoteTracks.slice(0, 8).forEach((t) => prewarmStreamUrl(t));
    } else {
      sendPrewarmRequest(remoteTracks.slice(0, 10).map((t) => t.id));
    }

    remoteTracks.slice(0, 2).forEach((t) => {
      void preloadStreamToDeviceRam(t);
    });
  },
};
