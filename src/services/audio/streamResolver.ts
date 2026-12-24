import { NativeModules, Platform } from 'react-native';
import { Track } from '../../types/music';
import {
  innerTubeSongs,
  resolveInnerTubeAudioStream,
} from '../metadata/youtubeInnerTubeClient';

/**
 * On-device YouTube audio resolution.
 *
 * On Android APKs, uses NewPipeExtractor (`VemodraStreamResolver`) to obtain a
 * signed googlevideo URL (audio-only m4a/opus). On iPhone (iOS) and Expo Go
 * where the Kotlin module is unavailable, falls back to the pure TypeScript
 * InnerTube client (`youtubeInnerTubeClient.ts`).
 */

const NativeStreamResolver: any =
  Platform.OS === 'android' ? NativeModules.VemodraStreamResolver : null;

export const isNativeStreamResolverAvailable = Boolean(NativeStreamResolver);
export const isStreamResolverAvailable = true;

const NATIVE_TIMEOUT_MS = 10_000;
const CACHE_SAFETY_MARGIN_MS = 60_000;
const DEFAULT_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;
const PREWARM_DEDUPE_MS = 30_000;

interface ResolvedAudio {
  url: string;
  mimeType?: string;
  bitrate?: number;
  videoId?: string;
  title?: string;
  duration?: number;
  expiresAt: number;
  itag?: number;
  quality?: string;
}

const resolvedCache = new Map<string, ResolvedAudio>();
const prewarmRequestedAt = new Map<string, number>();
const inFlightResolves = new Map<string, Promise<string | null>>();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('stream-resolve-timeout'));
    }, ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function extractVideoId(track: Track): string | null {
  const id = (track.id || '').replace(/^yt_/, '').trim();
  if (!id || id.startsWith('sp_')) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;

  const url = track.url || '';
  const match = url.match(
    /(?:[?&]v=|\/v\/|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

function cacheKeyFor(track: Track): string | null {
  const videoId = extractVideoId(track);
  if (videoId) return `id:${videoId}`;

  const title = (track.title || '').trim();
  if (!title) return null;
  const artist = (track.artist || '').trim();
  return `q:${`${title} ${artist}`.trim().toLowerCase()}`;
}

function isLocalTrack(track: Track): boolean {
  const url = track.url || '';
  return Boolean(
    track.isLocal ||
      url.startsWith('file://') ||
      url.startsWith('content://') ||
      url.startsWith('asset://')
  );
}

function storeResolved(key: string, result: any): string | null {
  if (!result || typeof result.url !== 'string' || result.url.length === 0) {
    return null;
  }

  const expiresAt =
    typeof result.expiresAt === 'number' && result.expiresAt > 0
      ? result.expiresAt
      : Date.now() + DEFAULT_TTL_MS;

  resolvedCache.set(key, {
    url: result.url,
    mimeType: result.mimeType,
    bitrate: result.bitrate,
    videoId: result.videoId,
    title: result.title,
    duration: result.duration,
    expiresAt,
    itag: result.itag,
    quality: result.quality,
  });

  if (resolvedCache.size > MAX_CACHE_ENTRIES) {
    const now = Date.now();
    for (const [cacheKey, value] of resolvedCache) {
      if (value.expiresAt - CACHE_SAFETY_MARGIN_MS <= now) {
        resolvedCache.delete(cacheKey);
      }
    }
    while (resolvedCache.size > MAX_CACHE_ENTRIES) {
      const oldest = resolvedCache.keys().next().value;
      if (!oldest) break;
      resolvedCache.delete(oldest);
    }
  }

  return result.url;
}

function getCached(key: string): string | null {
  const entry = resolvedCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt - CACHE_SAFETY_MARGIN_MS <= Date.now()) {
    resolvedCache.delete(key);
    return null;
  }
  return entry.url;
}

/**
 * Drop a resolved URL from both the JS mirror and the native cache.
 *
 * Called when playback fails mid-stream: a googlevideo URL can die before its
 * nominal TTL (403/throttle/expired signature), and retrying the same URL will
 * keep failing. Clearing it forces the next play to extract a fresh stream.
 */
export function invalidateStreamUrl(track: Track | null | undefined): void {
  if (!track) return;

  const key = cacheKeyFor(track);
  if (key) {
    resolvedCache.delete(key);
    prewarmRequestedAt.delete(key);
  }

  const videoId = extractVideoId(track);
  const title = (track.title || '').trim();
  const artist = (track.artist || '').trim();

  try {
    NativeStreamResolver?.invalidate?.(
      videoId,
      title || null,
      artist || null
    );
  } catch {}
}

/**
 * Resolve a playable audio URL on-device.
 *
 * Returns `null` when the native resolver is unavailable, the track is not a
 * YouTube track, or extraction failed. Callers should then fall back to the
 * VPS stream endpoint.
 */
export async function resolveAudioUrl(
  track: Track,
  options?: { force?: boolean }
): Promise<string | null> {
  if (!track) return null;

  if (isLocalTrack(track)) {
    return track.url || null;
  }

  const key = cacheKeyFor(track);
  if (!key) return null;

  if (options?.force) {
    inFlightResolves.delete(key);
    invalidateStreamUrl(track);
  }

  const cached = getCached(key);
  if (cached) return cached;

  const existingInFlight = inFlightResolves.get(key);
  if (existingInFlight) {
    return existingInFlight;
  }

  const videoId = extractVideoId(track);
  const title = (track.title || '').trim();
  const artist = (track.artist || '').trim();
  if (!videoId && !title) return null;

  const task = (async (): Promise<string | null> => {
    if (!NativeStreamResolver) {
      try {
        let targetVideoId = videoId;
        if (!targetVideoId && title) {
          const candidates = await innerTubeSongs(`${title} ${artist}`.trim(), 3);
          const firstId = candidates[0]?.id?.replace(/^yt_/, '') || '';
          if (/^[A-Za-z0-9_-]{11}$/.test(firstId)) {
            targetVideoId = firstId;
          }
        }
        if (!targetVideoId) return null;
        const resolved = await resolveInnerTubeAudioStream(targetVideoId);
        if (!resolved) return null;
        return storeResolved(key, resolved);
      } catch (error) {
        if (__DEV__) {
          console.warn(
            '[StreamResolver] InnerTube resolve failed:',
            (error as any)?.message || error
          );
        }
        return null;
      }
    }

    const nativePromise: Promise<any> = NativeStreamResolver.resolve(
      videoId,
      title || null,
      artist || null
    );

    // The native call keeps running after a JS-side timeout; cache the late
    // result so the next tap is instant.
    nativePromise.catch(() => {});

    try {
      const result = await withTimeout(nativePromise, NATIVE_TIMEOUT_MS);
      return storeResolved(key, result);
    } catch (error) {
      nativePromise
        .then((result: any) => storeResolved(key, result))
        .catch(() => {});
      if (__DEV__) {
        console.warn(
          '[StreamResolver] native resolve failed:',
          (error as any)?.message || error
        );
      }
      return null;
    }
  })().finally(() => {
    if (inFlightResolves.get(key) === task) {
      inFlightResolves.delete(key);
    }
  });

  inFlightResolves.set(key, task);
  return task;
}

/**
 * Start resolving in the background. Used on press-in and list renders so the
 * URL is ready before the user taps play. Deduplicated for a short window.
 */
export function prewarmStreamUrl(track: Track | null | undefined): void {
  if (!track || isLocalTrack(track)) return;

  const key = cacheKeyFor(track);
  if (!key) return;
  if (getCached(key)) return;

  const now = Date.now();
  const lastRequested = prewarmRequestedAt.get(key) || 0;
  if (now - lastRequested < PREWARM_DEDUPE_MS) return;
  prewarmRequestedAt.set(key, now);

  if (prewarmRequestedAt.size > MAX_CACHE_ENTRIES * 2) {
    for (const [cacheKey, requestedAt] of prewarmRequestedAt) {
      if (now - requestedAt > PREWARM_DEDUPE_MS * 4) {
        prewarmRequestedAt.delete(cacheKey);
      }
    }
  }

  if (!NativeStreamResolver) {
    void resolveAudioUrl(track).catch(() => {});
    return;
  }

  const videoId = extractVideoId(track);
  const title = (track.title || '').trim();
  const artist = (track.artist || '').trim();
  if (!videoId && !title) return;

  try {
    NativeStreamResolver.prewarm(
      videoId,
      title || null,
      artist || null
    );
  } catch {}
}

/** Clear both the JS mirror cache and the native URL cache. */
export function clearStreamResolverCache(): void {
  resolvedCache.clear();
  prewarmRequestedAt.clear();
  try {
    NativeStreamResolver?.clearCache?.();
  } catch {}
}

/** Optional early init so the first resolve does not pay NewPipe setup cost. */
export async function initializeStreamResolver(): Promise<void> {
  if (!NativeStreamResolver?.initialize) return;
  try {
    await NativeStreamResolver.initialize();
  } catch {}
}
