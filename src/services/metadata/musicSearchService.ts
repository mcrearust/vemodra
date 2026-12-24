import { NativeModules, Platform } from 'react-native';
import { Track } from '../../types/music';
import {
  innerTubeArtist,
  innerTubePlaylist,
  innerTubeSearch,
  innerTubeSongs,
  innerTubeTrending,
} from './youtubeInnerTubeClient';

export interface AlbumItem {
  id: string;
  title: string;
  artist: string;
  year: number | string;
  artwork: string;
}

export interface ArtistItem {
  id: string;
  name: string;
  artwork: string;
  type?: string;
}

export interface SearchResult {
  tracks: Track[];
  albums: AlbumItem[];
  artists: ArtistItem[];
}

/**
 * On-device catalog engine.
 *
 * Everything here runs on the phone through NewPipeExtractor (native bridge
 * `VemodraCatalog`). There is no VPS/backend dependency anymore: search,
 * albums, artists, trending and new releases are all extracted locally.
 * Lyrics come straight from LRCLIB and artwork from YouTube's image CDN.
 */

const NativeCatalog: any =
  Platform.OS === 'android' ? NativeModules.VemodraCatalog : null;

const NATIVE_TIMEOUT_MS = 20_000;
const LYRICS_TIMEOUT_MS = 12_000;
const SPOTIFY_TIMEOUT_MS = 20_000;

const TRENDING_CACHE_MS = 5 * 60 * 1000;
const TRENDING_MAX_ARTISTS = 10;

const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}-timeout`)), ms);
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

async function fetchJson(url: string, timeoutMs: number, headers?: Record<string, string>): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
        ...(headers || {}),
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url: string, timeoutMs: number, headers?: Record<string, string>): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': USER_AGENT,
        ...(headers || {}),
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeTrack(raw: any, fallback?: { artist?: string; album?: string; artwork?: string }): Track | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const title = String(raw.title || '').trim();
  if (!id || !title) return null;

  const videoId = id.replace(/^yt_/, '');
  const duration = Number(raw.duration) || 0;

  return {
    id,
    title,
    artist: String(raw.artist || fallback?.artist || 'Artis').trim(),
    album: String(raw.album || fallback?.album || '').trim() || undefined,
    artwork:
      String(raw.artwork || '').trim() ||
      fallback?.artwork ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    url: '',
    duration,
    source: 'stream',
  };
}

function normalizeTracks(raw: any, fallback?: { artist?: string; album?: string; artwork?: string }): Track[] {
  if (!Array.isArray(raw)) return [];
  const result: Track[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const track = normalizeTrack(item, fallback);
    if (!track || seen.has(track.id)) continue;
    seen.add(track.id);
    result.push(track);
  }
  return result;
}

async function nativeSearch(query: string): Promise<{ tracks: Track[]; albums: AlbumItem[]; artists: ArtistItem[] }> {
  if (NativeCatalog?.search) {
    const raw = await withTimeout<any>(NativeCatalog.search(query), NATIVE_TIMEOUT_MS, 'catalog-search');
    return {
      tracks: normalizeTracks(raw?.tracks),
      albums: Array.isArray(raw?.albums) ? raw.albums : [],
      artists: Array.isArray(raw?.artists) ? raw.artists : [],
    };
  }
  return innerTubeSearch(query);
}

/**
 * Lightweight song-only search (one extraction instead of songs + albums).
 * Falls back to pure TypeScript InnerTube on iOS and Expo Go.
 */
async function nativeSongs(query: string, limit: number = 10): Promise<Track[]> {
  try {
    if (NativeCatalog) {
      if (NativeCatalog.songs) {
        const raw = await withTimeout<any>(
          NativeCatalog.songs(query, limit),
          NATIVE_TIMEOUT_MS,
          'catalog-songs'
        );
        return normalizeTracks(raw).slice(0, limit);
      }
      const res = await nativeSearch(query);
      return res.tracks.slice(0, limit);
    }
    return await innerTubeSongs(query, limit);
  } catch {
    return [];
  }
}

const trendingCache = { at: 0, tracks: [] as Track[] };
const newReleaseCache = { at: 0, tracks: [] as Track[] };
const genZPoolCache = { at: 0, tracks: [] as Track[] };
const GENZ_CACHE_MS = 10 * 60 * 1000;

const NEW_RELEASE_QUERIES = [
  'lagu baru 2026',
  'new music 2026',
  'latest hits 2026',
  'fresh releases 2026',
  'lagu populer terbaru',
];

const GENZ_INDO_QUERIES = [
  'bernadya hindia mahalini lagu indonesia viral',
  'juicy luicy sal priadi tulus hits galau indonesia',
  'niki reality club pamungkas feby putri indie indonesia',
  'lagu galau viral indonesia lyodra mahalini tiara',
];

const GENZ_GLOBAL_QUERIES = [
  'billie eilish sza sabrina carpenter the weeknd hits',
  'laufey keshi joji frank ocean chill rnb',
  'olivia rodrigo gracie abrams cigarettes after sex hits',
  'bruno mars the weeknd trending pop gen z',
];

const SPAM_TRACK_TITLE_RE =
  /(\b1\s*hour\b|\bnonstop\b|\bfull\s*album\b|\bsped\s*up\b|\bslowed\b|\bdj\s+remix\b|\bkaraoke\b|\breaction\b|\bmedley\b|\bkompilasi\b|\bmashup\b)/i;

function isQualityMusicTrack(track: Track): boolean {
  if (!track || !track.id || !track.title) return false;
  if (track.duration < 120 || track.duration > 420) return false;
  if (SPAM_TRACK_TITLE_RE.test(track.title)) return false;
  return true;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeMatchText(value: string): string {
  return (value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function lastLrcTimestampSec(lrc: string): number {
  const regex = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  let maxSec = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(lrc)) !== null) {
    const mins = parseInt(m[1], 10);
    const secs = parseInt(m[2], 10);
    let frac = 0;
    if (m[3]) {
      const len = m[3].length;
      frac = parseInt(m[3], 10) / (len === 1 ? 10 : len === 2 ? 100 : 1000);
    }
    const total = mins * 60 + secs + frac;
    if (total > maxSec) maxSec = total;
  }
  return maxSec;
}

function extractSpotifyTrackItems(items: any[]): Array<{ title: string; subtitle: string }> {
  const out: Array<{ title: string; subtitle: string }> = [];
  for (const entry of items) {
    const trackObj = entry?.track || entry?.itemV2?.data || entry;
    if (!trackObj) continue;
    const title = String(trackObj.name || trackObj.title || '').trim();
    if (!title) continue;
    let subtitle = '';
    if (Array.isArray(trackObj.artists)) {
      subtitle = trackObj.artists
        .map((a: any) => String(a?.name || a?.profile?.name || '').trim())
        .filter(Boolean)
        .join(', ');
    } else if (Array.isArray(trackObj.artists?.items)) {
      subtitle = trackObj.artists.items
        .map((a: any) => String(a?.profile?.name || a?.name || '').trim())
        .filter(Boolean)
        .join(', ');
    } else {
      subtitle = String(trackObj.subtitle || trackObj.artist || '').trim();
    }
    out.push({ title, subtitle });
  }
  return out;
}

async function fetchSpotifyGuestToken(embeddedToken?: string): Promise<string | null> {
  if (embeddedToken && embeddedToken.length > 20) return embeddedToken;

  const tokenEndpoints = [
    'https://open.spotify.com/get_access_token?reason=transport&productType=embed',
    'https://open.spotify.com/get_access_token?reason=transport&productType=web_player',
  ];
  for (const url of tokenEndpoints) {
    const data = await fetchJson(url, SPOTIFY_TIMEOUT_MS, {
      Referer: 'https://open.spotify.com/',
    });
    if (typeof data?.accessToken === 'string' && data.accessToken.length > 20) {
      return data.accessToken;
    }
  }
  return null;
}

async function fetchAllSpotifyTracks(
  playlistId: string,
  embedTracks: Array<{ title: string; subtitle: string }>,
  embeddedToken: string | undefined,
  maxImport: number,
  onProgress?: (info: { stage: string; current: number; total: number }) => void
): Promise<Array<{ title: string; subtitle: string }>> {
  if (embedTracks.length > 0 && embedTracks.length < 100) {
    return embedTracks;
  }

  const accessToken = await fetchSpotifyGuestToken(embeddedToken);
  if (!accessToken) {
    return embedTracks;
  }

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    Referer: 'https://open.spotify.com/',
  };

  // Try 1: Spotify Web API pagination (supports 100 items per page)
  const restCollected: Array<{ title: string; subtitle: string }> = [];
  let restTotal = 0;
  let offset = 0;
  let restWorked = false;
  while (offset < maxImport) {
    const pageUrl =
      `https://api.spotify.com/v1/playlists/${playlistId}/tracks` +
      `?offset=${offset}&limit=100&fields=items(track(name,artists(name),album(name,images),duration_ms)),next,total`;
    const data = await fetchJson(pageUrl, SPOTIFY_TIMEOUT_MS, authHeaders);
    if (!data || !Array.isArray(data.items)) break;
    restWorked = true;
    if (typeof data.total === 'number' && data.total > 0) restTotal = data.total;
    const parsed = extractSpotifyTrackItems(data.items);
    if (parsed.length === 0) break;
    restCollected.push(...parsed);
    onProgress?.({
      stage: 'fetching',
      current: Math.min(restCollected.length, maxImport),
      total: restTotal ? Math.min(restTotal, maxImport) : 0,
    });
    if (!data.next || data.items.length < 100) break;
    offset += 100;
  }
  if (restWorked && restCollected.length > embedTracks.length) {
    return restCollected.slice(0, maxImport);
  }

  // Try 2: Pathfinder GraphQL pagination fallback
  const pfCollected: Array<{ title: string; subtitle: string }> = [];
  let pfTotal = 0;
  let pfOffset = 0;
  const playlistUri = `spotify:playlist:${playlistId}`;
  const pfHash = '2013f9f91a9efd9bf6c18ec1b0162eb75555d9e5ff6ee8d98e7cb6c3f0bc4eb2';
  while (pfOffset < maxImport) {
    const vars = encodeURIComponent(
      JSON.stringify({ uri: playlistUri, offset: pfOffset, limit: 100 })
    );
    const ext = encodeURIComponent(
      JSON.stringify({ persistedQuery: { version: 1, sha256Hash: pfHash } })
    );
    const pfUrl =
      `https://api-partner.spotify.com/pathfinder/v1/query` +
      `?operationName=fetchPlaylist&variables=${vars}&extensions=${ext}`;
    const data = await fetchJson(pfUrl, SPOTIFY_TIMEOUT_MS, authHeaders);
    const content = data?.data?.playlistV2?.content;
    const items = content?.items;
    if (!Array.isArray(items) || items.length === 0) break;
    if (typeof content?.totalCount === 'number' && content.totalCount > 0) {
      pfTotal = content.totalCount;
    }
    const parsed = extractSpotifyTrackItems(items);
    if (parsed.length === 0) break;
    pfCollected.push(...parsed);
    onProgress?.({
      stage: 'fetching',
      current: Math.min(pfCollected.length, maxImport),
      total: pfTotal ? Math.min(pfTotal, maxImport) : 0,
    });
    if (items.length < 100) break;
    pfOffset += 100;
  }
  if (pfCollected.length > embedTracks.length) {
    return pfCollected.slice(0, maxImport);
  }

  return embedTracks;
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function uniqueArtistTracks(tracks: Track[], limit: number): Track[] {
  const seen = new Set<string>();
  const result: Track[] = [];
  for (const track of tracks) {
    if (!track || !track.id) continue;
    const norm = (track.artist || '')
      .split(/[,&/]|feat\.|ft\.|with/i)[0]
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase()
      .trim();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push(track);
    if (result.length >= limit) break;
  }
  return result;
}

export const MusicSearchService = {
  /**
   * Search songs, albums and artists entirely on-device.
   */
  async searchWithAlbums(query: string): Promise<SearchResult> {
    const trimmed = (query || '').trim();
    if (!trimmed) return { tracks: [], albums: [], artists: [] };

    try {
      const res = await nativeSearch(trimmed);
      return {
        tracks: res.tracks.filter((t) => (t.duration || 0) >= 30),
        albums: res.albums,
        artists: res.artists,
      };
    } catch (err) {
      console.warn('[MusicSearchService] searchWithAlbums warning:', err);
      return { tracks: [], albums: [], artists: [] };
    }
  },

  async search(query: string): Promise<Track[]> {
    const res = await this.searchWithAlbums(query);
    return res.tracks;
  },

  /**
   * Load tracks for an album/playlist. `albumId` is usually a YouTube
   * playlist URL produced by the on-device search.
   */
  async getAlbumTracks(
    albumId: string,
    title?: string,
    artist?: string
  ): Promise<{ title: string; artist: string; artwork: string; tracks: Track[] } | null> {
    if (NativeCatalog?.playlist) {
      try {
        const raw = await withTimeout<any>(
          NativeCatalog.playlist(albumId),
          NATIVE_TIMEOUT_MS,
          'catalog-playlist'
        );
        const tracks = normalizeTracks(raw?.tracks, {
          artist,
          album: title,
          artwork: raw?.artwork,
        });
        if (raw && tracks.length > 0) {
          return {
            title: String(raw.title || title || 'Album'),
            artist: String(raw.artist || artist || 'Artis'),
            artwork: String(raw.artwork || ''),
            tracks,
          };
        }
      } catch (e) {
        console.warn('[MusicSearchService] getAlbumTracks error:', e);
      }
    } else {
      try {
        const fallbackAlbum = await innerTubePlaylist(albumId, title, artist);
        if (fallbackAlbum && fallbackAlbum.tracks.length > 0) {
          return fallbackAlbum;
        }
      } catch {}
    }

    // Fallback: search the album name + artist and use the matching tracks.
    if (title) {
      try {
        const res = await nativeSearch(`${title} ${artist || ''}`.trim());
        if (res.tracks.length > 0) {
          const artwork = res.albums.find((a) => a.title === title)?.artwork || '';
          return {
            title,
            artist: artist || 'Artis',
            artwork,
            tracks: res.tracks,
          };
        }
      } catch {}
    }

    return null;
  },

  /**
   * Artist profile: channel tracks + albums, all on-device.
   */
  async getArtistDetails(
    artistId?: string,
    artistName?: string
  ): Promise<{
    id: string;
    name: string;
    artwork: string;
    tracks: Track[];
    albums: AlbumItem[];
  } | null> {
    if (!NativeCatalog) {
      return innerTubeArtist(artistId, artistName);
    }
    const name = (artistName || '').trim();

    try {
      let channel: any = null;
      let channelId = (artistId || '').trim();

      if (!channelId && name) {
        // Find the best matching channel through a normal on-device search.
        const probe = await nativeSearch(name);
        const bestArtist =
          probe.artists.find((a) => (a.name || '').toLowerCase().includes(name.toLowerCase())) ||
          probe.artists[0];
        if (bestArtist?.id) channelId = bestArtist.id;
      }

      if (channelId && NativeCatalog.channel) {
        channel = await withTimeout<any>(
          NativeCatalog.channel(channelId),
          NATIVE_TIMEOUT_MS,
          'catalog-channel'
        );
      }

      const tracks = normalizeTracks(channel?.tracks, {
        artist: channel?.name || name,
        artwork: channel?.artwork,
      });

      let albums: AlbumItem[] = [];
      if (name) {
        try {
          const res = await nativeSearch(name);
          albums = res.albums;
        } catch {}
      }

      if (!channel && tracks.length === 0 && albums.length === 0) return null;

      return {
        id: channelId || `art_${encodeURIComponent(name || 'artist')}`,
        name: String(channel?.name || name || 'Artis'),
        artwork: String(channel?.artwork || ''),
        tracks,
        albums,
      };
    } catch (e) {
      console.warn('[MusicSearchService] getArtistDetails error:', e);
      return null;
    }
  },

  /**
   * Kept for compatibility: returns tracks with distinct artists.
   */
  filterUniqueArtists(tracks: Track[], limit: number = 10): Track[] {
    return uniqueArtistTracks(tracks, limit);
  },

  /**
   * Trending music from YouTube's on-device "trending music" kiosk.
   */
  async getTrendingTracks(options?: { throwOnError?: boolean }): Promise<Track[]> {
    if (Date.now() - trendingCache.at < TRENDING_CACHE_MS && trendingCache.tracks.length > 0) {
      return trendingCache.tracks;
    }

    try {
      if (NativeCatalog?.kiosk) {
        const raw = await withTimeout<any>(
          NativeCatalog.kiosk('trending_music', 40),
          NATIVE_TIMEOUT_MS,
          'catalog-kiosk'
        );
        const tracks = normalizeTracks(raw).filter((t) => (t.duration || 0) >= 30);
        if (tracks.length > 0) {
          const unique = uniqueArtistTracks(tracks, TRENDING_MAX_ARTISTS);
          trendingCache.at = Date.now();
          trendingCache.tracks = unique;
          return unique;
        }
      } else {
        const ytTracks = await innerTubeTrending(40);
        const tracks = ytTracks.filter((t) => !t.duration || t.duration >= 30);
        if (tracks.length > 0) {
          const unique = uniqueArtistTracks(tracks, TRENDING_MAX_ARTISTS);
          trendingCache.at = Date.now();
          trendingCache.tracks = unique;
          return unique;
        }
      }

      // Kiosk can fail regionally; a plain search still works.
      const res = await nativeSearch('trending music hits');
      const unique = uniqueArtistTracks(
        res.tracks.filter((t) => !t.duration || t.duration >= 60),
        TRENDING_MAX_ARTISTS
      );
      if (unique.length > 0) {
        trendingCache.at = Date.now();
        trendingCache.tracks = unique;
        return unique;
      }
      if (options?.throwOnError) throw new Error('Tidak ada lagu trending ditemukan.');
      return [];
    } catch (err) {
      console.warn('[MusicSearchService] Recommendations error:', err);
      if (options?.throwOnError) throw err;
      return [];
    }
  },

  /**
   * "New releases" is approximated with fresh-search results, entirely
   * on-device. Cached for a few minutes to avoid repeated extraction.
   */
  async getNewReleaseTracks(options?: { throwOnError?: boolean }): Promise<Track[]> {
    if (Date.now() - newReleaseCache.at < TRENDING_CACHE_MS && newReleaseCache.tracks.length > 0) {
      return newReleaseCache.tracks;
    }

    try {
      if (NativeCatalog?.kiosk) {
        const raw = await withTimeout<any>(
          NativeCatalog.kiosk('trending_music', 60),
          NATIVE_TIMEOUT_MS,
          'catalog-kiosk'
        );
        const tracks = normalizeTracks(raw).filter((t) => (t.duration || 0) >= 30);
        if (tracks.length > 0) {
          // Skip the first few that already show up in "trending".
          const trendingIds = new Set(trendingCache.tracks.map((t) => t.id));
          const fresh = tracks.filter((t) => !trendingIds.has(t.id));
          const unique = uniqueArtistTracks(fresh.length > 0 ? fresh : tracks, TRENDING_MAX_ARTISTS);
          newReleaseCache.at = Date.now();
          newReleaseCache.tracks = unique;
          return unique;
        }
      } else {
        const ytTracks = await innerTubeTrending(40);
        const tracks = ytTracks.filter((t) => !t.duration || t.duration >= 30);
        if (tracks.length > 0) {
          const trendingIds = new Set(trendingCache.tracks.map((t) => t.id));
          const fresh = tracks.filter((t) => !trendingIds.has(t.id));
          const unique = uniqueArtistTracks(fresh.length > 0 ? fresh : tracks, TRENDING_MAX_ARTISTS);
          newReleaseCache.at = Date.now();
          newReleaseCache.tracks = unique;
          return unique;
        }
      }

      const res = await nativeSearch(pickRandom(NEW_RELEASE_QUERIES));
      const unique = uniqueArtistTracks(
        res.tracks.filter((t) => !t.duration || t.duration >= 60),
        TRENDING_MAX_ARTISTS
      );
      if (unique.length > 0) {
        newReleaseCache.at = Date.now();
        newReleaseCache.tracks = unique;
        return unique;
      }
      if (options?.throwOnError) throw new Error('Tidak ada lagu baru ditemukan.');
      return [];
    } catch (err) {
      console.warn('[MusicSearchService] New releases error:', err);
      if (options?.throwOnError) throw err;
      return [];
    }
  },

  /**
   * Curated Gen Z autoplay pool blending trending Indonesian, global, and galau hits.
   */
  async getGenZAutoplayPool(options?: { forceRefresh?: boolean }): Promise<Track[]> {
    if (
      !options?.forceRefresh &&
      Date.now() - genZPoolCache.at < GENZ_CACHE_MS &&
      genZPoolCache.tracks.length >= 6
    ) {
      return genZPoolCache.tracks;
    }

    try {
      const indoQuery = pickRandom(GENZ_INDO_QUERIES);
      const globalQuery = pickRandom(GENZ_GLOBAL_QUERIES);

      const [indoTracks, globalTracks, trendingTracks] = await Promise.all([
        nativeSongs(indoQuery, 14).catch(() => [] as Track[]),
        nativeSongs(globalQuery, 14).catch(() => [] as Track[]),
        this.getTrendingTracks().catch(() => [] as Track[]),
      ]);

      const combined = [...indoTracks, ...globalTracks, ...trendingTracks];
      const seenIds = new Set<string>();
      const seenTitles = new Set<string>();
      const filtered: Track[] = [];

      for (const track of combined) {
        if (!isQualityMusicTrack(track)) continue;
        const normTitle = normalizeMatchText(track.title);
        if (!normTitle || seenIds.has(track.id) || seenTitles.has(normTitle)) continue;
        seenIds.add(track.id);
        seenTitles.add(normTitle);
        filtered.push(track);
      }

      const pool = shuffleArray(filtered);
      if (pool.length > 0) {
        genZPoolCache.at = Date.now();
        genZPoolCache.tracks = pool;
      }
      return pool;
    } catch (err) {
      console.warn('[MusicSearchService] getGenZAutoplayPool warning:', err);
      return genZPoolCache.tracks;
    }
  },

  /**
   * Synced/plain lyrics from LRCLIB, called directly from the device.
   */
  async getLyrics(
    trackName: string,
    artistName: string,
    duration?: number
  ): Promise<{ lyrics: string; isSynced: boolean }> {
    const track = (trackName || '').trim();
    const artist = (artistName || '').trim();
    if (!track) return { lyrics: '', isSynced: false };

    const cleanTrack = track
      .replace(/\(.*?\)/g, '')
      .replace(/\[.*?\]/g, '')
      .replace(/\s+feat\..*/i, '')
      .replace(/\s+ft\..*/i, '')
      .replace(/\s+with\..*/i, '')
      .replace(/\s*official\s*(music)?\s*(video|audio|lyric\s*video|visualizer)?/i, '')
      .trim();
    const cleanArtist = artist.split(',')[0].split('&')[0].trim();

    const dur = duration && duration > 0 ? Math.round(duration) : 0;
    const normWantedTitle = normalizeMatchText(cleanTrack || track);
    const normWantedArtist = normalizeMatchText(cleanArtist || artist);

    const scoreCandidate = (
      data: any
    ): { lyrics: string; isSynced: boolean; score: number } | null => {
      if (!data || typeof data !== 'object') return null;
      const synced = typeof data.syncedLyrics === 'string' ? data.syncedLyrics.trim() : '';
      const plain = typeof data.plainLyrics === 'string' ? data.plainLyrics.trim() : '';
      if (!synced && !plain) return null;

      let score = 0;
      const candTitle = normalizeMatchText(String(data.trackName || data.name || ''));
      const candArtist = normalizeMatchText(String(data.artistName || ''));
      const candDur = typeof data.duration === 'number' && data.duration > 0 ? data.duration : 0;

      if (normWantedTitle && candTitle) {
        if (candTitle === normWantedTitle) score += 35;
        else if (candTitle.includes(normWantedTitle) || normWantedTitle.includes(candTitle)) {
          score += 15;
        }
      }

      if (normWantedArtist && candArtist) {
        if (candArtist.includes(normWantedArtist) || normWantedArtist.includes(candArtist)) {
          score += 25;
        }
      }

      if (dur > 0 && candDur > 0) {
        const diff = Math.abs(candDur - dur);
        if (diff <= 4) score += 45;
        else if (diff <= 10) score += 25;
        else if (diff <= 20) score += 8;
        else if (diff > 25) score -= 80;
      }

      const syncedMatchesDuration =
        !(dur > 0 && candDur > 0 && Math.abs(candDur - dur) > 22);
      const syncedTailOk =
        !(dur > 60 && synced && lastLrcTimestampSec(synced) < dur * 0.42);
      const isSyncedValid = Boolean(synced && syncedMatchesDuration && syncedTailOk);

      if (isSyncedValid) {
        return { lyrics: synced, isSynced: true, score: score + 30 };
      }
      if (plain) {
        return { lyrics: plain, isSynced: false, score };
      }
      return null;
    };

    const baseParams = `track_name=${encodeURIComponent(cleanTrack || track)}&artist_name=${encodeURIComponent(cleanArtist || artist)}`;
    const exactParams = dur > 0 ? `${baseParams}&duration=${dur}` : baseParams;
    const searchParams = cleanArtist
      ? `track_name=${encodeURIComponent(cleanTrack || track)}&artist_name=${encodeURIComponent(cleanArtist)}`
      : `track_name=${encodeURIComponent(cleanTrack || track)}`;

    const candidates: Array<{ lyrics: string; isSynced: boolean; score: number }> = [];
    const headers = { 'Lrclib-Client': 'Vemodra/1.1.0' };

    const exactRes = await fetchJson(
      `https://lrclib.net/api/get?${exactParams}`,
      LYRICS_TIMEOUT_MS,
      headers
    );
    if (exactRes) {
      const scored = scoreCandidate(exactRes);
      if (scored) candidates.push(scored);
    }

    const searchRes = await fetchJson(
      `https://lrclib.net/api/search?${searchParams}`,
      LYRICS_TIMEOUT_MS,
      headers
    );
    if (Array.isArray(searchRes)) {
      for (const item of searchRes) {
        const scored = scoreCandidate(item);
        if (scored) candidates.push(scored);
      }
    }

    if (candidates.length === 0) {
      const fallbackQuery = `${cleanTrack || track} ${cleanArtist || ''}`.trim();
      const qRes = await fetchJson(
        `https://lrclib.net/api/search?q=${encodeURIComponent(fallbackQuery)}`,
        LYRICS_TIMEOUT_MS,
        headers
      );
      if (Array.isArray(qRes)) {
        for (const item of qRes) {
          const scored = scoreCandidate(item);
          if (scored) candidates.push(scored);
        }
      }
    }

    if (candidates.length === 0) {
      return { lyrics: '', isSynced: false };
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    return { lyrics: best.lyrics, isSynced: best.isSynced };
  },

  /**
   * Spotify playlist import, done fully on-device.
   *
   * Reads the public embed page (and paginates Spotify Web API / Pathfinder
   * for playlists with 100+ tracks), then maps each track to a playable
   * YouTube video through the local catalog resolver.
   */
  async importSpotifyPlaylist(
    spotifyUrl: string,
    onProgress?: (info: { stage: string; current: number; total: number }) => void
  ): Promise<{
    name: string;
    description: string;
    coverArt: string;
    totalTracks: number;
    sourceTotal: number;
    tracks: Track[];
  } | null> {
    const input = (spotifyUrl || '').trim();
    if (!input) throw new Error('Tautan playlist Spotify kosong.');

    let playlistId = input;
    const urlMatch = input.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]+)/);
    if (urlMatch) playlistId = urlMatch[1];
    const uriMatch = input.match(/spotify:playlist:([a-zA-Z0-9]+)/);
    if (uriMatch) playlistId = uriMatch[1];
    playlistId = playlistId.replace(/[^a-zA-Z0-9]/g, '');
    if (!playlistId) throw new Error('ID playlist Spotify tidak valid.');

    const html = await fetchText(
      `https://open.spotify.com/embed/playlist/${playlistId}`,
      SPOTIFY_TIMEOUT_MS
    );
    if (!html) throw new Error('Gagal mengakses playlist Spotify. Pastikan playlist publik.');

    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!match) throw new Error('Struktur playlist Spotify tidak dikenali.');

    let entity: any = null;
    let embeddedToken: string | undefined;
    try {
      const json = JSON.parse(match[1]);
      entity = json?.props?.pageProps?.state?.data?.entity;
      const maybeToken = json?.props?.pageProps?.state?.settings?.session?.accessToken;
      if (typeof maybeToken === 'string' && maybeToken.length > 20) {
        embeddedToken = maybeToken;
      }
    } catch {
      throw new Error('Gagal membaca data playlist Spotify.');
    }
    if (!entity) throw new Error('Playlist Spotify tidak ditemukan.');

    const name = String(entity.name || entity.title || 'Playlist Spotify').trim();
    const description = String(entity.subtitle || 'Diimpor dari Spotify').trim();
    const coverArt = String(entity.coverArt?.sources?.[0]?.url || '').trim();

    const rawEmbedList: any[] = Array.isArray(entity.trackList) ? entity.trackList : [];
    const embedTracks = extractSpotifyTrackItems(rawEmbedList);

    const MAX_IMPORT = 500;
    const pending = await fetchAllSpotifyTracks(
      playlistId,
      embedTracks,
      embeddedToken,
      MAX_IMPORT,
      onProgress
    );

    const tracks: Track[] = [];
    const seen = new Set<string>();

    const resolveOne = async (item: { title: string; subtitle: string }): Promise<Track | null> => {
      const title = item.title.trim();
      const artist = item.subtitle.trim();
      if (!title) return null;
      try {
        const songs = await nativeSongs(`${title} ${artist}`.trim(), 3);
        if (songs.length === 0) return null;

        const wanted = normalizeMatchText(title);
        const best =
          songs.find(
            (t) =>
              normalizeMatchText(t.title).includes(wanted) ||
              wanted.includes(normalizeMatchText(t.title))
          ) || songs[0];
        if (!best) return null;
        return {
          ...best,
          title: title || best.title,
          artist: artist || best.artist,
          artwork: best.artwork,
        };
      } catch {
        return null;
      }
    };

    const BATCH = 4;
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      const resolved = await Promise.all(batch.map(resolveOne));
      for (const track of resolved) {
        if (!track || seen.has(track.id)) continue;
        seen.add(track.id);
        tracks.push(track);
      }
      onProgress?.({
        stage: 'mapping',
        current: Math.min(i + BATCH, pending.length),
        total: pending.length,
      });
    }

    if (tracks.length === 0) {
      throw new Error('Tidak ada lagu playlist yang bisa dipetakan ke katalog.');
    }

    return {
      name,
      description,
      coverArt,
      totalTracks: tracks.length,
      sourceTotal: pending.length,
      tracks,
    };
  },

  /**
   * Find artwork + album name for a track. Uses the on-device catalog; no
   * network call to a VPS anymore.
   */
  async resolveArtwork(title: string, artist: string): Promise<{ artwork: string; album?: string } | null> {
    const cleanTitle = (title || '').trim();
    if (!cleanTitle) return null;

    try {
      const songs = await nativeSongs(`${cleanTitle} ${(artist || '').trim()}`.trim(), 5);
      const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
      const wanted = norm(cleanTitle);
      const best =
        songs.find((t) => norm(t.title).includes(wanted) || wanted.includes(norm(t.title))) ||
        songs[0];
      if (!best?.artwork) return null;
      return { artwork: best.artwork, album: best.album };
    } catch {
      return null;
    }
  },
};
