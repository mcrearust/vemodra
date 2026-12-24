import { Platform } from 'react-native';
import { Track } from '../../types/music';

/**
 * Pure TypeScript YouTube InnerTube fallback client.
 *
 * Used automatically when Android's native Kotlin modules (`VemodraCatalog` /
 * `VemodraStreamResolver`) are unavailable, such as on iPhone (iOS) builds and
 * inside Expo Go. Android standalone APKs always keep using the native Kotlin
 * NewPipeExtractor path first.
 */

export interface InnerTubeAlbumItem {
  id: string;
  title: string;
  artist: string;
  year: number | string;
  artwork: string;
}

export interface InnerTubeArtistItem {
  id: string;
  name: string;
  artwork: string;
  type?: string;
}

export interface InnerTubeSearchResult {
  tracks: Track[];
  albums: InnerTubeAlbumItem[];
  artists: InnerTubeArtistItem[];
}

export interface InnerTubeResolvedAudio {
  url: string;
  mimeType: string;
  bitrate: number;
  videoId: string;
  title: string;
  duration: number;
  expiresAt: number;
  itag?: number;
}

const REQUEST_TIMEOUT_MS = 12_000;
const PLAYER_TIMEOUT_MS = 10_000;
const DEFAULT_STREAM_TTL_MS = 2 * 60 * 60 * 1000;

const WEB_REMIX_VERSION = '1.20250401.01.00';
const WEB_VERSION = '2.20250401.00.00';

const SONGS_SEARCH_PARAMS = 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV';

const WEB_REMIX_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  Origin: 'https://music.youtube.com',
  Referer: 'https://music.youtube.com/',
  'X-YouTube-Client-Name': '67',
  'X-YouTube-Client-Version': WEB_REMIX_VERSION,
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const WEB_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  Origin: 'https://www.youtube.com',
  Referer: 'https://www.youtube.com/',
  'X-YouTube-Client-Name': '1',
  'X-YouTube-Client-Version': WEB_VERSION,
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

function webRemixContext() {
  return {
    client: {
      clientName: 'WEB_REMIX',
      clientVersion: WEB_REMIX_VERSION,
      hl: 'id',
      gl: 'ID',
    },
  };
}

function webContext() {
  return {
    client: {
      clientName: 'WEB',
      clientVersion: WEB_VERSION,
      hl: 'id',
      gl: 'ID',
    },
  };
}

async function fetchInnerTubeJson(
  url: string,
  body: any,
  headers: Record<string, string>,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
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

function extractRunsText(node: any): string {
  if (!node) return '';
  if (typeof node === 'string') return node.trim();
  if (typeof node.simpleText === 'string') return node.simpleText.trim();
  if (Array.isArray(node.runs)) {
    return node.runs
      .map((r: any) => (typeof r?.text === 'string' ? r.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function parseDurationText(text: string): number {
  const cleaned = (text || '').trim();
  if (!/^\d{1,2}(:\d{2}){1,2}$/.test(cleaned)) return 0;
  const parts = cleaned.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function parseDurationFromLabel(label: string): number {
  const raw = (label || '').trim();
  if (!raw) return 0;

  const colonMatch = raw.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
  if (colonMatch) {
    const parsed = parseDurationText(colonMatch[1]);
    if (parsed > 0) return parsed;
  }

  let total = 0;
  const hourMatch = raw.match(/(\d+)\s*(?:jam|hours?|hrs?)/i);
  const minMatch = raw.match(/(\d+)\s*(?:menit|minutes?|mins?)/i);
  const secMatch = raw.match(/(\d+)\s*(?:detik|seconds?|secs?)/i);
  if (hourMatch) total += parseInt(hourMatch[1], 10) * 3600;
  if (minMatch) total += parseInt(minMatch[1], 10) * 60;
  if (secMatch) total += parseInt(secMatch[1], 10);
  return total;
}

function normalizeThumbUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

function bestThumbnail(thumbnails: any, videoId?: string): string {
  const list: any[] = Array.isArray(thumbnails)
    ? thumbnails
    : Array.isArray(thumbnails?.thumbnails)
      ? thumbnails.thumbnails
      : Array.isArray(thumbnails?.musicThumbnailRenderer?.thumbnail?.thumbnails)
        ? thumbnails.musicThumbnailRenderer.thumbnail.thumbnails
        : [];

  if (list.length > 0) {
    const sorted = [...list].sort(
      (a, b) => (Number(b?.width) || 0) - (Number(a?.width) || 0)
    );
    const url = normalizeThumbUrl(String(sorted[0]?.url || ''));
    if (url) return url;
  }

  if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }
  return '';
}

function collectNodesByKey(
  root: any,
  targetKey: string,
  out: any[] = [],
  maxDepth: number = 16,
  depth: number = 0
): any[] {
  if (!root || typeof root !== 'object' || depth > maxDepth) return out;
  if (Array.isArray(root)) {
    for (const item of root) {
      collectNodesByKey(item, targetKey, out, maxDepth, depth + 1);
    }
    return out;
  }
  if (Object.prototype.hasOwnProperty.call(root, targetKey) && root[targetKey]) {
    out.push(root[targetKey]);
  }
  for (const key of Object.keys(root)) {
    if (key === targetKey) continue;
    collectNodesByKey(root[key], targetKey, out, maxDepth, depth + 1);
  }
  return out;
}

function isAlbumBrowseId(id: string): boolean {
  return id.startsWith('MPREb_') || id.startsWith('OLAK5uy_') || id.startsWith('VL');
}

function isArtistBrowseId(id: string): boolean {
  return id.startsWith('UC');
}

function cleanArtistLabel(raw: string): string {
  return (raw || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*•.*$/, '')
    .trim();
}

function parseFlexMeta(flexColumns: any[], videoId?: string): {
  title: string;
  artist: string;
  album: string;
  duration: number;
  year: string;
} {
  const title = extractRunsText(
    flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text
  );

  const metaRuns: any[] =
    flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const metaText = extractRunsText(
    flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text
  );

  let artist = '';
  let album = '';
  let duration = 0;
  let year = '';

  const segments = metaText
    .split(/[•·|]/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    const parsedDur = parseDurationText(seg);
    if (parsedDur > 0 && duration === 0) {
      duration = parsedDur;
      continue;
    }
    if (/^(19|20)\d{2}$/.test(seg) && !year) {
      year = seg;
      continue;
    }
    if (
      /^(lagu|song|video|album|ep|single|artis|artist|playlist|tayangan|views|diputar|plays)/i.test(
        seg
      )
    ) {
      continue;
    }
    if (!artist) {
      artist = cleanArtistLabel(seg);
    } else if (!album) {
      album = seg;
    }
  }

  // Fallback for artist links in runs when metadata uses non-bullet separators
  if (!artist && Array.isArray(metaRuns)) {
    const artistRun = metaRuns.find((r) => {
      const bid = String(r?.navigationEndpoint?.browseEndpoint?.browseId || '');
      return bid.startsWith('UC');
    });
    if (artistRun?.text) {
      artist = cleanArtistLabel(String(artistRun.text));
    }
  }

  // Scan ALL flexColumns and ALL individual runs for MM:SS / HH:MM:SS duration
  if (!duration && Array.isArray(flexColumns)) {
    for (const col of flexColumns) {
      const textNode = col?.musicResponsiveListItemFlexColumnRenderer?.text;
      const runs: any[] = Array.isArray(textNode?.runs) ? textNode.runs : [];
      for (const r of runs) {
        const d = parseDurationText(String(r?.text || ''));
        if (d > 0) {
          duration = d;
          break;
        }
      }
      if (duration > 0) break;

      const combined = extractRunsText(textNode);
      const parts = combined
        .split(/[•·|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const part of parts) {
        const d = parseDurationText(part);
        if (d > 0) {
          duration = d;
          break;
        }
      }
      if (duration > 0) break;
    }
  }

  if (flexColumns?.length > 2 && !album && !videoId) {
    const col3 = extractRunsText(
      flexColumns[2]?.musicResponsiveListItemFlexColumnRenderer?.text
    );
    if (col3 && !parseDurationText(col3)) album = col3;
  }

  return {
    title,
    artist: artist || 'Artis',
    album,
    duration,
    year,
  };
}

function parseResponsiveItem(
  renderer: any,
  fallback?: { artist?: string; album?: string; artwork?: string }
): {
  track?: Track;
  album?: InnerTubeAlbumItem;
  artist?: InnerTubeArtistItem;
} {
  if (!renderer || typeof renderer !== 'object') return {};

  const flexColumns: any[] = Array.isArray(renderer.flexColumns)
    ? renderer.flexColumns
    : [];
  const fixedColumns: any[] = Array.isArray(renderer.fixedColumns)
    ? renderer.fixedColumns
    : [];

  const videoId = String(
    renderer.playlistItemData?.videoId ||
      renderer.overlay?.musicItemThumbnailOverlayRenderer?.content
        ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
      flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]
        ?.navigationEndpoint?.watchEndpoint?.videoId ||
      renderer.navigationEndpoint?.watchEndpoint?.videoId ||
      ''
  ).trim();

  const browseId = String(
    renderer.navigationEndpoint?.browseEndpoint?.browseId ||
      flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]
        ?.navigationEndpoint?.browseEndpoint?.browseId ||
      ''
  ).trim();

  const meta = parseFlexMeta(flexColumns, videoId);
  let duration = meta.duration;
  if (!duration && fixedColumns.length > 0) {
    for (const fixedCol of fixedColumns) {
      const textNode = fixedCol?.musicResponsiveListItemFixedColumnRenderer?.text;
      const fixedText = extractRunsText(textNode);
      duration =
        parseDurationText(fixedText) ||
        parseDurationFromLabel(String(textNode?.accessibility?.accessibilityData?.label || ''));
      if (duration > 0) break;
    }
  }
  if (!duration) {
    duration = parseDurationFromLabel(
      String(renderer.accessibility?.accessibilityData?.label || '')
    );
  }

  const title = meta.title;
  if (!title) return {};

  if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    const artwork = bestThumbnail(renderer.thumbnail, videoId) || fallback?.artwork || '';
    return {
      track: {
        id: `yt_${videoId}`,
        title,
        artist: meta.artist !== 'Artis' ? meta.artist : fallback?.artist || 'Artis',
        album: meta.album || fallback?.album || undefined,
        artwork,
        url: '',
        duration,
        source: 'stream',
      },
    };
  }

  if (browseId && isAlbumBrowseId(browseId)) {
    return {
      album: {
        id: browseId,
        title,
        artist: meta.artist !== 'Artis' ? meta.artist : fallback?.artist || '',
        year: meta.year || 'Album',
        artwork: bestThumbnail(renderer.thumbnail) || fallback?.artwork || '',
      },
    };
  }

  if (browseId && isArtistBrowseId(browseId)) {
    return {
      artist: {
        id: browseId,
        name: cleanArtistLabel(title),
        artwork: bestThumbnail(renderer.thumbnail),
        type: 'Artis',
      },
    };
  }

  return {};
}

function parseTwoRowItem(
  renderer: any,
  fallback?: { artist?: string; album?: string; artwork?: string }
): {
  track?: Track;
  album?: InnerTubeAlbumItem;
  artist?: InnerTubeArtistItem;
} {
  if (!renderer || typeof renderer !== 'object') return {};

  const title = extractRunsText(renderer.title);
  if (!title) return {};
  const subtitle = extractRunsText(renderer.subtitle);
  const artwork = bestThumbnail(renderer.thumbnailRenderer || renderer.thumbnail);

  const videoId = String(
    renderer.navigationEndpoint?.watchEndpoint?.videoId ||
      renderer.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content
        ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
      ''
  ).trim();

  if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    const subParts = subtitle
      .split(/[•·|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    let duration = 0;
    let artist = '';
    for (const part of subParts) {
      const d = parseDurationText(part);
      if (d > 0 && duration === 0) {
        duration = d;
        continue;
      }
      if (/^(lagu|song|video|views|tayangan|diputar|plays)/i.test(part)) continue;
      if (!artist) artist = cleanArtistLabel(part);
    }
    if (!duration) {
      duration = parseDurationFromLabel(
        String(renderer.accessibility?.accessibilityData?.label || '')
      );
    }
    return {
      track: {
        id: `yt_${videoId}`,
        title,
        artist: artist || fallback?.artist || 'Artis',
        album: fallback?.album || undefined,
        artwork: artwork || bestThumbnail(null, videoId),
        url: '',
        duration,
        source: 'stream',
      },
    };
  }

  const browseId = String(
    renderer.navigationEndpoint?.browseEndpoint?.browseId || ''
  ).trim();

  if (browseId && isAlbumBrowseId(browseId)) {
    const yearMatch = subtitle.match(/(19|20)\d{2}/);
    const subParts = subtitle
      .split('•')
      .map((s) => s.trim())
      .filter((s) => s && !/^(album|ep|single|playlist)$/i.test(s) && !/^(19|20)\d{2}$/.test(s));
    return {
      album: {
        id: browseId,
        title,
        artist: cleanArtistLabel(subParts[0] || fallback?.artist || ''),
        year: yearMatch ? yearMatch[0] : 'Album',
        artwork,
      },
    };
  }

  if (browseId && isArtistBrowseId(browseId)) {
    return {
      artist: {
        id: browseId,
        name: cleanArtistLabel(title),
        artwork,
        type: 'Artis',
      },
    };
  }

  return {};
}

function parseCardShelfRenderer(renderer: any): {
  track?: Track;
  album?: InnerTubeAlbumItem;
  artist?: InnerTubeArtistItem;
} {
  if (!renderer || typeof renderer !== 'object') return {};
  const title = extractRunsText(renderer.title);
  if (!title) return {};
  const subtitle = extractRunsText(renderer.subtitle);
  const artwork = bestThumbnail(renderer.thumbnail);

  const videoId = String(
    renderer.title?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId ||
      renderer.onTap?.watchEndpoint?.videoId ||
      ''
  ).trim();
  if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    const parts = subtitle
      .split('•')
      .map((s) => s.trim())
      .filter(Boolean);
    let duration = 0;
    let artist = '';
    for (const part of parts) {
      const d = parseDurationText(part);
      if (d > 0) {
        duration = d;
        continue;
      }
      if (/^(lagu|song|video|views|tayangan)/i.test(part)) continue;
      if (!artist) artist = cleanArtistLabel(part);
    }
    return {
      track: {
        id: `yt_${videoId}`,
        title,
        artist: artist || 'Artis',
        artwork: artwork || bestThumbnail(null, videoId),
        url: '',
        duration,
        source: 'stream',
      },
    };
  }

  const browseId = String(
    renderer.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
      renderer.onTap?.browseEndpoint?.browseId ||
      ''
  ).trim();
  if (browseId && isArtistBrowseId(browseId)) {
    return {
      artist: {
        id: browseId,
        name: cleanArtistLabel(title),
        artwork,
        type: 'Artis',
      },
    };
  }
  if (browseId && isAlbumBrowseId(browseId)) {
    return {
      album: {
        id: browseId,
        title,
        artist: cleanArtistLabel(subtitle.split('•')[1] || subtitle),
        year: 'Album',
        artwork,
      },
    };
  }
  return {};
}

function parseVideoRenderer(renderer: any): Track | null {
  if (!renderer || typeof renderer !== 'object') return null;
  const videoId = String(renderer.videoId || '').trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
  const title = extractRunsText(renderer.title);
  if (!title) return null;
  const artist = cleanArtistLabel(
    extractRunsText(renderer.ownerText || renderer.longBylineText || renderer.shortBylineText)
  );
  const duration = parseDurationText(extractRunsText(renderer.lengthText));
  if (duration > 1800) return null;
  return {
    id: `yt_${videoId}`,
    title,
    artist: artist || 'Artis',
    artwork: bestThumbnail(renderer.thumbnail, videoId),
    url: '',
    duration,
    source: 'stream',
  };
}

function parseMusicCatalogPayload(
  payload: any,
  fallback?: { artist?: string; album?: string; artwork?: string }
): InnerTubeSearchResult {
  const tracks: Track[] = [];
  const albums: InnerTubeAlbumItem[] = [];
  const artists: InnerTubeArtistItem[] = [];
  const seenTracks = new Set<string>();
  const seenAlbums = new Set<string>();
  const seenArtists = new Set<string>();

  const cardShelves = collectNodesByKey(payload, 'musicCardShelfRenderer');
  for (const card of cardShelves) {
    const parsed = parseCardShelfRenderer(card);
    if (parsed.track && !seenTracks.has(parsed.track.id)) {
      seenTracks.add(parsed.track.id);
      tracks.push(parsed.track);
    }
    if (parsed.album && !seenAlbums.has(parsed.album.id)) {
      seenAlbums.add(parsed.album.id);
      albums.push(parsed.album);
    }
    if (parsed.artist && !seenArtists.has(parsed.artist.id)) {
      seenArtists.add(parsed.artist.id);
      artists.push(parsed.artist);
    }
  }

  const listItems = collectNodesByKey(payload, 'musicResponsiveListItemRenderer');
  for (const item of listItems) {
    const parsed = parseResponsiveItem(item, fallback);
    if (parsed.track && !seenTracks.has(parsed.track.id)) {
      seenTracks.add(parsed.track.id);
      tracks.push(parsed.track);
    }
    if (parsed.album && !seenAlbums.has(parsed.album.id)) {
      seenAlbums.add(parsed.album.id);
      albums.push(parsed.album);
    }
    if (parsed.artist && !seenArtists.has(parsed.artist.id)) {
      seenArtists.add(parsed.artist.id);
      artists.push(parsed.artist);
    }
  }

  const twoRowItems = collectNodesByKey(payload, 'musicTwoRowItemRenderer');
  for (const item of twoRowItems) {
    const parsed = parseTwoRowItem(item, fallback);
    if (parsed.track && !seenTracks.has(parsed.track.id)) {
      seenTracks.add(parsed.track.id);
      tracks.push(parsed.track);
    }
    if (parsed.album && !seenAlbums.has(parsed.album.id)) {
      seenAlbums.add(parsed.album.id);
      albums.push(parsed.album);
    }
    if (parsed.artist && !seenArtists.has(parsed.artist.id)) {
      seenArtists.add(parsed.artist.id);
      artists.push(parsed.artist);
    }
  }

  return {
    tracks: tracks.slice(0, 30),
    albums: albums.slice(0, 12),
    artists: artists.slice(0, 6),
  };
}

/**
 * Search songs, albums, and artists via YouTube Music InnerTube (WEB_REMIX),
 * falling back to standard YouTube WEB search if empty.
 */
export async function innerTubeSearch(query: string): Promise<InnerTubeSearchResult> {
  const trimmed = (query || '').trim();
  if (!trimmed) return { tracks: [], albums: [], artists: [] };

  const musicData = await fetchInnerTubeJson(
    'https://music.youtube.com/youtubei/v1/search?prettyPrint=false',
    { context: webRemixContext(), query: trimmed },
    WEB_REMIX_HEADERS
  );

  if (musicData) {
    const parsed = parseMusicCatalogPayload(musicData);
    if (parsed.tracks.length > 0 || parsed.albums.length > 0 || parsed.artists.length > 0) {
      return parsed;
    }
  }

  const webData = await fetchInnerTubeJson(
    'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
    { context: webContext(), query: trimmed },
    WEB_HEADERS
  );
  if (!webData) return { tracks: [], albums: [], artists: [] };

  const videos = collectNodesByKey(webData, 'videoRenderer');
  const tracks: Track[] = [];
  const seen = new Set<string>();
  for (const v of videos) {
    const t = parseVideoRenderer(v);
    if (!t || seen.has(t.id)) continue;
    seen.add(t.id);
    tracks.push(t);
    if (tracks.length >= 20) break;
  }
  return { tracks, albums: [], artists: [] };
}

/**
 * Lightweight song-only search using YouTube Music's Songs filter.
 */
export async function innerTubeSongs(query: string, limit: number = 15): Promise<Track[]> {
  const trimmed = (query || '').trim();
  if (!trimmed) return [];

  const data = await fetchInnerTubeJson(
    'https://music.youtube.com/youtubei/v1/search?prettyPrint=false',
    {
      context: webRemixContext(),
      query: trimmed,
      params: SONGS_SEARCH_PARAMS,
    },
    WEB_REMIX_HEADERS
  );

  if (data) {
    const parsed = parseMusicCatalogPayload(data);
    if (parsed.tracks.length > 0) {
      return parsed.tracks.slice(0, limit);
    }
  }

  const fallback = await innerTubeSearch(trimmed);
  return fallback.tracks.slice(0, limit);
}

/**
 * Trending songs preferring YouTube Music's Songs search (which includes exact
 * MM:SS durations on every track), falling back to `FEmusic_charts`.
 */
export async function innerTubeTrending(limit: number = 40): Promise<Track[]> {
  const songs = await innerTubeSongs('lagu populer trending indonesia hits 2026', limit);
  if (songs.length >= 5) {
    return songs.slice(0, limit);
  }

  const data = await fetchInnerTubeJson(
    'https://music.youtube.com/youtubei/v1/browse?prettyPrint=false',
    {
      context: webRemixContext(),
      browseId: 'FEmusic_charts',
    },
    WEB_REMIX_HEADERS
  );

  if (data) {
    const parsed = parseMusicCatalogPayload(data);
    if (parsed.tracks.length > 0) {
      return parsed.tracks.slice(0, limit);
    }
  }

  return songs;
}

function normalizePlaylistBrowseId(rawTarget: string): string {
  const trimmed = (rawTarget || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('MPREb_') || trimmed.startsWith('VL')) return trimmed;

  const listMatch = trimmed.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (listMatch) {
    const id = listMatch[1];
    return id.startsWith('VL') ? id : `VL${id}`;
  }

  if (trimmed.startsWith('OLAK5uy_') || trimmed.startsWith('PL') || trimmed.startsWith('RD')) {
    return `VL${trimmed}`;
  }
  return trimmed;
}

/**
 * Album / playlist details via YouTube Music browse endpoint.
 */
export async function innerTubePlaylist(
  albumOrPlaylistId: string,
  fallbackTitle?: string,
  fallbackArtist?: string
): Promise<{ title: string; artist: string; artwork: string; tracks: Track[] } | null> {
  const browseId = normalizePlaylistBrowseId(albumOrPlaylistId);
  if (!browseId) return null;

  const data = await fetchInnerTubeJson(
    'https://music.youtube.com/youtubei/v1/browse?prettyPrint=false',
    { context: webRemixContext(), browseId },
    WEB_REMIX_HEADERS
  );
  if (!data) return null;

  const headerNode =
    data?.header?.musicDetailHeaderRenderer ||
    data?.header?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicDetailHeaderRenderer ||
    collectNodesByKey(data?.contents || data, 'musicResponsiveHeaderRenderer')[0] ||
    null;

  const title =
    extractRunsText(headerNode?.title) || fallbackTitle || 'Album';
  const artistRaw = extractRunsText(headerNode?.subtitle || headerNode?.straplineTextOne);
  const artist = cleanArtistLabel(artistRaw.split('•')[1] || artistRaw) || fallbackArtist || 'Artis';
  const artwork = bestThumbnail(headerNode?.thumbnail);

  const parsed = parseMusicCatalogPayload(data, { artist, album: title, artwork });
  if (parsed.tracks.length === 0) return null;

  return {
    title,
    artist,
    artwork: artwork || parsed.tracks[0]?.artwork || '',
    tracks: parsed.tracks,
  };
}

/**
 * Artist profile via YouTube Music browse endpoint.
 */
export async function innerTubeArtist(
  artistId?: string,
  artistName?: string
): Promise<{
  id: string;
  name: string;
  artwork: string;
  tracks: Track[];
  albums: InnerTubeAlbumItem[];
} | null> {
  const name = (artistName || '').trim();
  let channelId = (artistId || '').trim();

  if (channelId.includes('/channel/')) {
    const match = channelId.match(/\/channel\/(UC[A-Za-z0-9_-]+)/);
    if (match) channelId = match[1];
  }

  if (!isArtistBrowseId(channelId) && name) {
    const probe = await innerTubeSearch(name);
    const matched =
      probe.artists.find((a) => a.name.toLowerCase().includes(name.toLowerCase())) ||
      probe.artists[0];
    if (matched?.id && isArtistBrowseId(matched.id)) {
      channelId = matched.id;
    }
  }

  if (!isArtistBrowseId(channelId)) return null;

  const data = await fetchInnerTubeJson(
    'https://music.youtube.com/youtubei/v1/browse?prettyPrint=false',
    { context: webRemixContext(), browseId: channelId },
    WEB_REMIX_HEADERS
  );
  if (!data) return null;

  const headerNode =
    data?.header?.musicImmersiveHeaderRenderer ||
    data?.header?.musicVisualHeaderRenderer ||
    data?.header?.musicDetailHeaderRenderer ||
    null;

  const resolvedName = cleanArtistLabel(extractRunsText(headerNode?.title)) || name || 'Artis';
  const artwork = bestThumbnail(headerNode?.thumbnail || headerNode?.foregroundThumbnail);
  const parsed = parseMusicCatalogPayload(data, { artist: resolvedName, artwork });

  if (parsed.tracks.length === 0 && parsed.albums.length === 0) return null;

  return {
    id: channelId,
    name: resolvedName,
    artwork,
    tracks: parsed.tracks,
    albums: parsed.albums,
  };
}

interface PlayerClientProfile {
  label: string;
  headers: Record<string, string>;
  client: Record<string, any>;
}

const PLAYER_CLIENT_PROFILES: PlayerClientProfile[] = [
  {
    label: 'ANDROID_VR',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-YouTube-Client-Name': '28',
      'X-YouTube-Client-Version': '1.60.19',
      'User-Agent':
        'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1) gzip',
    },
    client: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.60.19',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      hl: 'id',
      gl: 'ID',
    },
  },
  {
    label: 'IOS',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-YouTube-Client-Name': '5',
      'X-YouTube-Client-Version': '20.10.4',
      'User-Agent':
        'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    },
    client: {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl: 'id',
      gl: 'ID',
    },
  },
  {
    label: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-YouTube-Client-Name': '85',
      'X-YouTube-Client-Version': '2.0',
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    client: {
      clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
      clientVersion: '2.0',
      hl: 'id',
      gl: 'ID',
    },
  },
];

function selectPlayableAudioFormat(
  streamingData: any
): { url: string; mimeType: string; bitrate: number; itag?: number } | null {
  if (!streamingData || typeof streamingData !== 'object') return null;

  const adaptive: any[] = Array.isArray(streamingData.adaptiveFormats)
    ? streamingData.adaptiveFormats
    : [];
  const muxed: any[] = Array.isArray(streamingData.formats)
    ? streamingData.formats
    : [];

  const withDirectUrl = (items: any[]) =>
    items.filter((f) => typeof f?.url === 'string' && f.url.startsWith('http'));

  const pickHighestBitrate = (items: any[]) =>
    items.sort(
      (a, b) =>
        (Number(b?.averageBitrate) || Number(b?.bitrate) || 0) -
        (Number(a?.averageBitrate) || Number(a?.bitrate) || 0)
    )[0] || null;

  const directAdaptive = withDirectUrl(adaptive);

  // 1. Prefer audio/mp4 (M4A/AAC) — plays natively on both iOS AVPlayer and Android
  const mp4Audio = pickHighestBitrate(
    directAdaptive.filter((f) =>
      String(f?.mimeType || '').toLowerCase().startsWith('audio/mp4')
    )
  );
  if (mp4Audio) {
    return {
      url: String(mp4Audio.url),
      mimeType: String(mp4Audio.mimeType || 'audio/mp4'),
      bitrate: Number(mp4Audio.averageBitrate || mp4Audio.bitrate || 0),
      itag: typeof mp4Audio.itag === 'number' ? mp4Audio.itag : undefined,
    };
  }

  // 2. Android fallback: audio/webm (Opus)
  if (Platform.OS !== 'ios') {
    const webmAudio = pickHighestBitrate(
      directAdaptive.filter((f) =>
        String(f?.mimeType || '').toLowerCase().startsWith('audio/webm')
      )
    );
    if (webmAudio) {
      return {
        url: String(webmAudio.url),
        mimeType: String(webmAudio.mimeType || 'audio/webm'),
        bitrate: Number(webmAudio.averageBitrate || webmAudio.bitrate || 0),
        itag: typeof webmAudio.itag === 'number' ? webmAudio.itag : undefined,
      };
    }
  }

  // 3. iOS fallback: HLS manifest (natively supported by AVPlayer)
  if (
    Platform.OS === 'ios' &&
    typeof streamingData.hlsManifestUrl === 'string' &&
    streamingData.hlsManifestUrl.startsWith('http')
  ) {
    return {
      url: streamingData.hlsManifestUrl,
      mimeType: 'application/x-mpegURL',
      bitrate: 128_000,
    };
  }

  // 4. Universal fallback: muxed mp4 (e.g. itag 18)
  const mp4Muxed = pickHighestBitrate(
    withDirectUrl(muxed).filter((f) =>
      String(f?.mimeType || '').toLowerCase().includes('mp4')
    )
  );
  if (mp4Muxed) {
    return {
      url: String(mp4Muxed.url),
      mimeType: String(mp4Muxed.mimeType || 'video/mp4'),
      bitrate: Number(mp4Muxed.averageBitrate || mp4Muxed.bitrate || 0),
      itag: typeof mp4Muxed.itag === 'number' ? mp4Muxed.itag : undefined,
    };
  }

  return null;
}

async function resolveSingleProfile(
  profile: PlayerClientProfile,
  cleanId: string
): Promise<InnerTubeResolvedAudio | null> {
  const body = {
    context: { client: profile.client },
    videoId: cleanId,
    contentCheckOk: true,
    racyCheckOk: true,
  };

  const data = await fetchInnerTubeJson(
    'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    body,
    profile.headers,
    PLAYER_TIMEOUT_MS
  );
  if (!data) return null;

  const status = String(data?.playabilityStatus?.status || '');
  if (status && status !== 'OK') return null;

  const picked = selectPlayableAudioFormat(data?.streamingData);
  if (!picked) return null;

  const details = data?.videoDetails || {};
  const expiresInSec = Number(data?.streamingData?.expiresInSeconds) || 0;
  const expiresAt =
    expiresInSec > 120
      ? Date.now() + expiresInSec * 1000
      : Date.now() + DEFAULT_STREAM_TTL_MS;

  return {
    url: picked.url,
    mimeType: picked.mimeType,
    bitrate: picked.bitrate,
    videoId: cleanId,
    title: String(details.title || ''),
    duration: Number(details.lengthSeconds) || 0,
    expiresAt,
    itag: picked.itag,
  };
}

function firstNonNull<T>(promises: Array<Promise<T | null>>): Promise<T | null> {
  return new Promise((resolve) => {
    let remaining = promises.length;
    if (remaining === 0) {
      resolve(null);
      return;
    }
    let settled = false;
    for (const p of promises) {
      p.then(
        (val) => {
          if (settled) return;
          if (val !== null) {
            settled = true;
            resolve(val);
            return;
          }
          remaining -= 1;
          if (remaining === 0) resolve(null);
        },
        () => {
          if (settled) return;
          remaining -= 1;
          if (remaining === 0) resolve(null);
        }
      );
    }
  });
}

/**
 * Resolve a direct playable audio stream URL on-device without NewPipeExtractor.
 * Races ANDROID_VR and IOS in parallel for fast start, then falls back to
 * TVHTML5_SIMPLY_EMBEDDED_PLAYER.
 */
export async function resolveInnerTubeAudioStream(
  videoId: string
): Promise<InnerTubeResolvedAudio | null> {
  const cleanId = (videoId || '').replace(/^yt_/, '').trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(cleanId)) return null;

  const primaryProfiles = PLAYER_CLIENT_PROFILES.slice(0, 2);
  const fastResult = await firstNonNull(
    primaryProfiles.map((profile) => resolveSingleProfile(profile, cleanId))
  );
  if (fastResult) return fastResult;

  for (const profile of PLAYER_CLIENT_PROFILES.slice(2)) {
    const result = await resolveSingleProfile(profile, cleanId);
    if (result) return result;
  }

  return null;
}
