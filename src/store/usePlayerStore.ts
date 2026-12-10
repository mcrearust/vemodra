import { useState, useEffect, useCallback } from 'react';
import { Track, RepeatMode } from '../types/music';
import { PlayerManager } from '../services/audio/playerManager';
import { MMKVService, StorageKeys } from '../services/storage/mmkvStorage';
import { DatabaseService } from '../services/storage/database';
import { MusicSearchService } from '../services/metadata/musicSearchService';

export type PlayContext = 'catalog' | 'liked' | 'playlist' | 'album' | 'offline' | 'profile_favorites';

export interface PlayerStoreState {
  currentTrack: Track | null;
  isPlaying: boolean;
  isLoadingTrack: boolean;
  position: number;
  duration: number;
  repeatMode: RepeatMode;
  isShuffleEnabled: boolean;
  isNowPlayingModalVisible: boolean;
  isLiked: boolean;
  queue: Track[];
  playContext: PlayContext;
  playTrack: (track: Track, queue?: Track[], context?: PlayContext) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  skipNext: () => Promise<void>;
  skipPrevious: () => Promise<void>;
  seekTo: (position: number) => Promise<void>;
  toggleRepeat: () => Promise<void>;
  toggleShuffle: () => void;
  toggleLikeCurrentTrack: () => Promise<void>;
  openNowPlaying: () => void;
  closeNowPlaying: () => void;
  dismissPlayer: () => Promise<void>;
}

let globalCurrentTrack: Track | null = MMKVService.getObject<Track>(StorageKeys.LAST_PLAYED_TRACK, null);
let globalIsModalVisible = false;
let globalRepeatMode: RepeatMode = (MMKVService.getString(StorageKeys.REPEAT_MODE, 'off') as RepeatMode) || 'off';
let globalIsShuffleEnabled: boolean = MMKVService.getBoolean('shuffle_enabled', true);
let globalQueue: Track[] = [];
let globalPlayContext: PlayContext = 'catalog';
let globalIsLiked = false;
let globalIsPlaying = false;
let globalIsLoadingTrack = false;
let globalPlaybackFailed = false;
let globalPosition = 0;
let globalDuration = 0;

// Tracks already played in this session so shuffle never repeats songs until pool exhausted
const sessionPlayedIds = new Set<string>();
const playbackHistoryStack: Track[] = [];
if (globalCurrentTrack?.id) {
  sessionPlayedIds.add(globalCurrentTrack.id);
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

const positionListeners = new Set<() => void>();
const notifyPosition = () => positionListeners.forEach((fn) => fn());

const pickRandomTrack = (pool: Track[]): Track | null => {
  if (!pool || pool.length === 0) return null;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] || null;
};

/**
 * Isolated hook for high-frequency progress & synced lyrics ticks inside NowPlayingModal.
 */
export const usePlaybackPosition = () => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    positionListeners.add(fn);
    return () => {
      positionListeners.delete(fn);
    };
  }, []);
  return { position: globalPosition, duration: globalDuration };
};

PlayerManager.setOnStatusUpdate((status) => {
  const prevLoading = globalIsLoadingTrack;
  const prevPlaying = globalIsPlaying;

  if (status.isPlaying || status.position > 0 || !status.isBuffering) {
    globalIsLoadingTrack = false;
  }

  // While a freshly requested track is still buffering, keep the optimistic
  // "playing" state so the UI never flashes "Dijeda" / a pause icon on start.
  globalIsPlaying = status.isPlaying || (Boolean(status.isBuffering) && globalIsLoadingTrack);
  globalPosition = status.position;
  globalDuration = status.duration;

  // Progress listeners live in the mini player and the Now Playing modal, so
  // they must tick even when the full-screen modal is closed.
  notifyPosition();

  if (prevPlaying !== globalIsPlaying || prevLoading !== globalIsLoadingTrack) {
    notify();
  }
});

const fetchFreshRandomPool = async (): Promise<Track[]> => {
  const [trending, fresh] = await Promise.all([
    MusicSearchService.getTrendingTracks().catch(() => []),
    MusicSearchService.getNewReleaseTracks().catch(() => []),
  ]);
  const combined = [...trending, ...fresh];
  const seen = new Set<string>();
  const deduped: Track[] = [];
  for (const t of combined) {
    if (t && t.id && !seen.has(t.id)) {
      seen.add(t.id);
      deduped.push(t);
    }
  }
  return deduped;
};

/**
 * Smart non-repeating shuffle & queue advance handler.
 */
const autoAdvancePlayback = async () => {
  if (globalRepeatMode === 'track' && globalCurrentTrack) {
    await PlayerManager.seekTo(0);
    await PlayerManager.togglePlayPause(false);
    return;
  }

  if (globalCurrentTrack?.id) {
    sessionPlayedIds.add(globalCurrentTrack.id);
  }

  const isCollectionContext =
    globalPlayContext === 'liked' ||
    globalPlayContext === 'playlist' ||
    globalPlayContext === 'album' ||
    globalPlayContext === 'offline' ||
    globalPlayContext === 'profile_favorites';

  // 1. Sequential collection mode when shuffle is OFF
  if (isCollectionContext && !globalIsShuffleEnabled && globalQueue.length > 0 && globalCurrentTrack) {
    const currentIdx = globalQueue.findIndex((t) => t.id === globalCurrentTrack?.id);

    if (currentIdx !== -1 && currentIdx < globalQueue.length - 1) {
      const nextTrack = globalQueue[currentIdx + 1];
      await playTrackInternal(nextTrack, globalQueue, globalPlayContext, true);
      return;
    }

    if (globalRepeatMode === 'queue') {
      const firstTrack = globalQueue[0];
      if (firstTrack) {
        await playTrackInternal(firstTrack, globalQueue, globalPlayContext, true);
        return;
      }
    }

    // Reached end of collection: transition to unplayed catalog tracks
    try {
      const freshPool = await fetchFreshRandomPool();
      const collectionIds = new Set(globalQueue.map((t) => t.id));
      const outside = freshPool.filter((t) => !collectionIds.has(t.id) && !sessionPlayedIds.has(t.id));
      const next = pickRandomTrack(outside.length > 0 ? outside : freshPool.filter((t) => t.id !== globalCurrentTrack?.id));
      if (next) {
        await playTrackInternal(next, freshPool, 'catalog', true);
        return;
      }
    } catch (err) {
      console.warn('[PlayerStore] Auto-play outside collection error:', err);
    }
  }

  // 2. Collection with Shuffle ON
  if (isCollectionContext && globalIsShuffleEnabled && globalQueue.length > 0) {
    const unplayedInCollection = globalQueue.filter(
      (t) => t.id !== globalCurrentTrack?.id && !sessionPlayedIds.has(t.id)
    );

    if (unplayedInCollection.length > 0) {
      const picked = pickRandomTrack(unplayedInCollection);
      if (picked) {
        await playTrackInternal(picked, globalQueue, globalPlayContext, true);
        return;
      }
    }

    if (globalRepeatMode === 'queue' || globalPlayContext === 'profile_favorites') {
      for (const t of globalQueue) {
        if (t.id !== globalCurrentTrack?.id) {
          sessionPlayedIds.delete(t.id);
        }
      }
      const resetCandidates = globalQueue.filter((t) => t.id !== globalCurrentTrack?.id);
      const picked = pickRandomTrack(resetCandidates.length > 0 ? resetCandidates : globalQueue);
      if (picked) {
        await playTrackInternal(picked, globalQueue, globalPlayContext, true);
        return;
      }
    }
  }

  // 3. Pure Non-Repeating Random Shuffle (Catalog / Search / Recommendations / End of shuffled collection)
  try {
    const unplayedInQueue = globalQueue.filter(
      (t) => t.id !== globalCurrentTrack?.id && !sessionPlayedIds.has(t.id)
    );

    if (unplayedInQueue.length > 0) {
      const picked = pickRandomTrack(unplayedInQueue);
      if (picked) {
        await playTrackInternal(picked, globalQueue, 'catalog', true);
        return;
      }
    }

    // Queue exhausted: fetch fresh recommendations & new releases not yet played this session
    const freshPool = await fetchFreshRandomPool();
    const unplayedFresh = freshPool.filter(
      (t) => t.id !== globalCurrentTrack?.id && !sessionPlayedIds.has(t.id)
    );

    if (unplayedFresh.length > 0) {
      const picked = pickRandomTrack(unplayedFresh);
      if (picked) {
        await playTrackInternal(picked, freshPool, 'catalog', true);
        return;
      }
    }

    // Entire catalog pool heard in this session: reset history while excluding only the current track
    sessionPlayedIds.clear();
    if (globalCurrentTrack?.id) {
      sessionPlayedIds.add(globalCurrentTrack.id);
    }
    const fallbackPool = (freshPool.length > 0 ? freshPool : globalQueue).filter(
      (t) => t.id !== globalCurrentTrack?.id
    );
    const picked = pickRandomTrack(fallbackPool);
    if (picked) {
      await playTrackInternal(picked, freshPool.length > 0 ? freshPool : globalQueue, 'catalog', true);
    }
  } catch (err) {
    console.warn('[PlayerStore] Auto-play random catalog error:', err);
  }
};

// One automatic re-resolve per track per session. A dead stream URL is the
// usual reason playback dies mid-song; the retry extracts a fresh one.
const playbackRetryCounts = new Map<string, number>();
const MAX_PLAYBACK_RETRIES = 1;

const playTrackInternal = async (
  track: Track,
  queue?: Track[],
  context: PlayContext = 'catalog',
  pushPreviousToHistory: boolean = false,
  isRetry: boolean = false
) => {
  if (pushPreviousToHistory && globalCurrentTrack && globalCurrentTrack.id !== track.id) {
    playbackHistoryStack.push(globalCurrentTrack);
    if (playbackHistoryStack.length > 50) {
      playbackHistoryStack.shift();
    }
  }

  if (track.id) {
    sessionPlayedIds.add(track.id);
    if (!isRetry) {
      playbackRetryCounts.delete(track.id);
    }
  }

  globalCurrentTrack = track;
  globalIsPlaying = true;
  globalIsLoadingTrack = true;
  globalPlaybackFailed = false;
  globalPosition = 0;
  globalDuration = track.duration || 0;
  globalPlayContext = context;
  if (queue && queue.length > 0) {
    globalQueue = queue;
  }
  notify();
  await PlayerManager.playTrack(track, queue || globalQueue, isRetry);
};

const skipPreviousInternal = async () => {
  globalIsLoadingTrack = true;
  notify();
  await PlayerManager.skipToPrevious();

  if (playbackHistoryStack.length > 0) {
    const prevTrack = playbackHistoryStack.pop();
    if (prevTrack) {
      await playTrackInternal(prevTrack, globalQueue, globalPlayContext, false);
      return;
    }
  }

  if (globalQueue.length > 0 && globalCurrentTrack) {
    const idx = globalQueue.findIndex((t) => t.id === globalCurrentTrack?.id);
    if (idx > 0) {
      const prevTrack = globalQueue[idx - 1];
      await playTrackInternal(prevTrack, globalQueue, globalPlayContext, false);
      return;
    }
  }

  await PlayerManager.seekTo(0);
  globalIsLoadingTrack = false;
  notify();
};

PlayerManager.setOnPlaybackFinished(() => {
  autoAdvancePlayback();
});

PlayerManager.setOnPlaybackError(({ track, reason }) => {
  const target = track || globalCurrentTrack;
  if (!target) return;

  const id = target.id || `${target.title}|${target.artist}`;
  const attempts = playbackRetryCounts.get(id) || 0;

  // The signed URL died mid-stream (403/throttle/expired). Drop it so the next
  // resolve extracts a fresh one instead of retrying the dead URL for 2 hours.
  PlayerManager.invalidateTrack(target);

  if (attempts < MAX_PLAYBACK_RETRIES) {
    playbackRetryCounts.set(id, attempts + 1);
    globalIsLoadingTrack = true;
    notify();
    playTrackInternal(target, globalQueue, globalPlayContext, false, true).catch(
      () => {}
    );
    return;
  }

  playbackRetryCounts.delete(id);

  if (reason === 'stream-ended-early') {
    // Truncated twice: let the queue advance rather than leaving the player
    // sitting paused at the cut-off point.
    autoAdvancePlayback();
    return;
  }

  // Give up on this attempt, but keep the track selected. The next play tap
  // re-resolves the URL from scratch (see togglePlayPause / playTrack).
  globalPlaybackFailed = true;
  globalIsPlaying = false;
  globalIsLoadingTrack = false;
  notify();
});

PlayerManager.setOnRemoteNext(() => {
  globalIsLoadingTrack = true;
  notify();
  autoAdvancePlayback();
});

PlayerManager.setOnRemotePrevious(() => {
  skipPreviousInternal();
});

export const usePlayerStore = (): PlayerStoreState => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const rerender = () => setTick((t) => t + 1);
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  useEffect(() => {
    if (globalCurrentTrack) {
      DatabaseService.isSongLiked(globalCurrentTrack.id).then((liked) => {
        globalIsLiked = liked;
        notify();
      });
    }
  }, [globalCurrentTrack?.id]);

  const playTrack = useCallback(async (track: Track, queue?: Track[], context: PlayContext = 'catalog') => {
    await playTrackInternal(track, queue, context, true);
  }, []);

  const togglePlayPause = useCallback(async () => {
    // A failed stream leaves the native player in an error state; resuming it
    // does nothing. Re-play the track instead so a fresh URL is extracted.
    if (globalPlaybackFailed && globalCurrentTrack) {
      globalPlaybackFailed = false;
      await playTrackInternal(
        globalCurrentTrack,
        globalQueue,
        globalPlayContext,
        false,
        false
      );
      return;
    }

    globalIsLoadingTrack = false;
    const nextState = !globalIsPlaying;
    globalIsPlaying = nextState;
    notify();
    await PlayerManager.togglePlayPause(!nextState);
  }, []);

  const skipNext = useCallback(async () => {
    globalIsLoadingTrack = true;
    notify();
    await PlayerManager.skipToNext();
    await autoAdvancePlayback();
  }, []);

  const skipPrevious = useCallback(async () => {
    await skipPreviousInternal();
  }, []);

  const seekTo = useCallback(async (pos: number) => {
    globalPosition = pos;
    notify();
    await PlayerManager.seekTo(pos);
  }, []);

  const toggleRepeat = useCallback(async () => {
    const nextMode: RepeatMode =
      globalRepeatMode === 'off' ? 'track' : globalRepeatMode === 'track' ? 'queue' : 'off';
    globalRepeatMode = nextMode;
    notify();
    await PlayerManager.setRepeatMode(nextMode);
  }, []);

  const toggleShuffle = useCallback(() => {
    globalIsShuffleEnabled = !globalIsShuffleEnabled;
    MMKVService.setBoolean('shuffle_enabled', globalIsShuffleEnabled);
    notify();
  }, []);

  const toggleLikeCurrentTrack = useCallback(async () => {
    if (!globalCurrentTrack) return;
    if (globalIsLiked) {
      await DatabaseService.removeLikedSong(globalCurrentTrack.id);
      globalIsLiked = false;
    } else {
      await DatabaseService.addLikedSong(globalCurrentTrack);
      globalIsLiked = true;
    }
    notify();
  }, []);

  const openNowPlaying = useCallback(() => {
    globalIsModalVisible = true;
    notify();
  }, []);

  const closeNowPlaying = useCallback(() => {
    globalIsModalVisible = false;
    notify();
  }, []);

  const dismissPlayer = useCallback(async () => {
    globalIsPlaying = false;
    globalIsLoadingTrack = false;
    globalCurrentTrack = null;
    globalIsModalVisible = false;
    notify();
    await PlayerManager.stop();
  }, []);

  return {
    currentTrack: globalCurrentTrack,
    isPlaying: globalIsPlaying,
    isLoadingTrack: globalIsLoadingTrack,
    position: globalPosition,
    duration: globalDuration,
    repeatMode: globalRepeatMode,
    isShuffleEnabled: globalIsShuffleEnabled,
    isNowPlayingModalVisible: globalIsModalVisible,
    isLiked: globalIsLiked,
    queue: globalQueue,
    playContext: globalPlayContext,
    playTrack,
    togglePlayPause,
    skipNext,
    skipPrevious,
    seekTo,
    toggleRepeat,
    toggleShuffle,
    toggleLikeCurrentTrack,
    openNowPlaying,
    closeNowPlaying,
    dismissPlayer,
  };
};
