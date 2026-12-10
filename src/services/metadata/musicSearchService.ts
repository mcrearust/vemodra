import { NativeModules, Platform } from 'react-native';
import { Track } from '../../types/music';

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
  if (!NativeCatalog?.search) return { tracks: [], albums: [], artists: [] };
  const raw = await withTimeout<any>(NativeCatalog.search(query), NATIVE_TIMEOUT_MS, 'catalog-search');
  return {
    tracks: normalizeTracks(raw?.tracks),
    albums: Array.isArray(raw?.albums) ? raw.albums : [],
    artists: Array.isArray(raw?.artists) ? raw.artists : [],
  };
}

/**
 * Lightweight song-only search (one extraction instead of songs + albums).
 * Used for artwork lookup and Spotify track mapping.
 */
async function nativeSongs(query: string, limit: number = 10): Promise<Track[]> {
  if (!NativeCatalog) return [];
  try {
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
  } catch {
    return [];
  }
}

const trendingCache = { at: 0, tracks: [] as Track[] };
const newReleaseCache = { at: 0, tracks: [] as Track[] };

const NEW_RELEASE_QUERIES = [
  'lagu baru 2026',
  'new music 2026',
  'latest hits 2026',
  'fresh releases 2026',
  'lagu populer terbaru',
];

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
    if (!NativeCatalog?.playlist) return null;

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
    if (!NativeCatalog) return null;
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
      }

      // Kiosk can fail regionally; a plain search still works.
      const res = await nativeSearch('trending music hits');
      const unique = uniqueArtistTracks(
        res.tracks.filter((t) => (t.duration || 0) >= 60),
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
      }

      const res = await nativeSearch(pickRandom(NEW_RELEASE_QUERIES));
      const unique = uniqueArtistTracks(
        res.tracks.filter((t) => (t.duration || 0) >= 60),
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

    const pick = (data: any): { lyrics: string; isSynced: boolean } | null => {
      if (!data || typeof data !== 'object') return null;
      const synced = typeof data.syncedLyrics === 'string' ? data.syncedLyrics : '';
      const plain = typeof data.plainLyrics === 'string' ? data.plainLyrics : '';
      if (!synced && !plain) return null;
      return synced
        ? { lyrics: synced, isSynced: true }
        : { lyrics: plain, isSynced: false };
    };

    const attempts: string[] = [];
    const baseParams = `track_name=${encodeURIComponent(cleanTrack || track)}&artist_name=${encodeURIComponent(cleanArtist || artist)}`;
    const exactParams = dur > 0 ? `${baseParams}&duration=${dur}` : baseParams;
    attempts.push(`https://lrclib.net/api/get?${exactParams}`);

    const searchParams = cleanArtist
      ? `track_name=${encodeURIComponent(cleanTrack || track)}&artist_name=${encodeURIComponent(cleanArtist)}`
      : `track_name=${encodeURIComponent(cleanTrack || track)}`;
    attempts.push(`https://lrclib.net/api/search?${searchParams}`);

    for (const url of attempts) {
      const data = await fetchJson(url, LYRICS_TIMEOUT_MS, { 'Lrclib-Client': 'Vemodra/1.1.0' });
      if (Array.isArray(data)) {
        const best = data
          .map(pick)
          .find((item: any) => item && item.lyrics);
        if (best) return best;
      } else {
        const parsed = pick(data);
        if (parsed) return parsed;
      }
    }

    return { lyrics: '', isSynced: false };
  },

  /**
   * Spotify playlist import, done fully on-device.
   *
   * Reads the public embed page, then maps each Spotify track to a playable
   * YouTube video through the local catalog resolver.
   */
  async importSpotifyPlaylist(spotifyUrl: string): Promise<{
    name: string;
    description: string;
    coverArt: string;
    totalTracks: number;
    tracks: Track[];
  } | null> {
    if (!NativeCatalog) {
      throw new Error('Pencarian on-device tidak tersedia di perangkat ini.');
    }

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
    try {
      const json = JSON.parse(match[1]);
      entity = json?.props?.pageProps?.state?.data?.entity;
    } catch {
      throw new Error('Gagal membaca data playlist Spotify.');
    }
    if (!entity) throw new Error('Playlist Spotify tidak ditemukan.');

    const name = String(entity.name || entity.title || 'Playlist Spotify').trim();
    const description = String(entity.subtitle || `Diimpor dari Spotify`).trim();
    const coverArt = String(entity.coverArt?.sources?.[0]?.url || '').trim();

    const rawTracks: any[] = Array.isArray(entity.trackList) ? entity.trackList : [];
    const MAX_IMPORT = 50;
    const pending = rawTracks
      .filter((t) => t && (t.title || t.name))
      .slice(0, MAX_IMPORT);

    const tracks: Track[] = [];
    const seen = new Set<string>();

    const resolveOne = async (item: any): Promise<Track | null> => {
      const title = String(item.title || item.name || '').trim();
      const artist = String(item.subtitle || item.artist || '').trim();
      if (!title) return null;
      try {
        const songs = await nativeSongs(`${title} ${artist}`.trim(), 5);
        if (songs.length === 0) return null;

        const norm = (value: string) =>
          value.toLowerCase().replace(/[^a-z0-9]/g, '');
        const wanted = norm(title);
        const best =
          songs.find((t) => norm(t.title).includes(wanted) || wanted.includes(norm(t.title))) ||
          songs[0];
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

    // Resolve in small parallel batches; NewPipe has a 4-thread pool.
    const BATCH = 3;
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      const resolved = await Promise.all(batch.map(resolveOne));
      for (const track of resolved) {
        if (!track || seen.has(track.id)) continue;
        seen.add(track.id);
        tracks.push(track);
      }
    }

    if (tracks.length === 0) {
      throw new Error('Tidak ada lagu playlist yang bisa dipetakan ke katalog.');
    }

    return {
      name,
      description,
      coverArt,
      totalTracks: tracks.length,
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
