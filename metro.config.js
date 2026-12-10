const { getDefaultConfig } = require('expo/metro-config');
const { Ytdl } = require('@distube/ytdl-core');
const YTMusic = require('ytmusic-api');
const fs = require('fs');
const path = require('path');
const https = require('https');

const config = getDefaultConfig(__dirname);

let ytClient = null;
let ytdlClient = new Ytdl({ timeoutMs: 3500 });
const STREAM_CACHE_FILE = path.join(__dirname, '.metro_stream_cache.json');
const ARTWORK_CACHE_FILE = path.join(__dirname, '.metro_artwork_cache.json');
const streamUrlCache = new Map(); // id -> { url, expire }
const lyricsCache = new Map(); // key -> lyrics
const albumCache = new Map(); // id -> album data
const artworkCache = new Map(); // "title:::artist" -> { artwork, album }
const queryToVideoIdCache = new Map(); // query -> videoId (Ultra-fast song search cache)
const inFlightResolutions = new Map(); // videoId -> Promise<string | null>

// Load persistent disk cache for instant playback on app start / hot reloads
try {
  if (fs.existsSync(STREAM_CACHE_FILE)) {
    const raw = fs.readFileSync(STREAM_CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed)) {
      if (v && v.url && v.expire && v.expire > now) {
        streamUrlCache.set(k, v);
      }
    }
  }
} catch (e) {}

// Load persistent artwork cache for instant album image display (0ms latency)
try {
  if (fs.existsSync(ARTWORK_CACHE_FILE)) {
    const raw = fs.readFileSync(ARTWORK_CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    for (const [k, v] of Object.entries(parsed)) {
      if (v && v.artwork) {
        artworkCache.set(k, v);
      }
    }
  }
} catch (e) {}

let saveCacheTimer = null;
function saveStreamCacheToDisk() {
  if (saveCacheTimer) return;
  saveCacheTimer = setTimeout(() => {
    saveCacheTimer = null;
    try {
      const obj = {};
      const now = Date.now();
      for (const [k, v] of streamUrlCache.entries()) {
        if (v && v.expire && v.expire > now) {
          obj[k] = v;
        }
      }
      fs.writeFileSync(STREAM_CACHE_FILE, JSON.stringify(obj), 'utf8');
    } catch {}
  }, 1200);
}

let saveArtworkTimer = null;
function saveArtworkCacheToDisk() {
  if (saveArtworkTimer) return;
  saveArtworkTimer = setTimeout(() => {
    saveArtworkTimer = null;
    try {
      const obj = {};
      for (const [k, v] of artworkCache.entries()) {
        if (v && v.artwork) {
          obj[k] = v;
        }
      }
      fs.writeFileSync(ARTWORK_CACHE_FILE, JSON.stringify(obj), 'utf8');
    } catch {}
  }, 1500);
}

// Persistent keep-alive agent eliminates TLS handshake overhead on audio streaming
const streamAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 30000,
  maxSockets: 50,
});

/**
 * Robust Google CDN Audio Streamer:
 * Automatically follows HTTP 301/302/303/307 redirects from Google edge nodes
 * and pipes audio chunks directly without stalling.
 */
function streamFromGoogleCdn(targetUrl, clientReq, clientRes, redirectsLeft = 3) {
  if (redirectsLeft <= 0) {
    if (!clientRes.headersSent) {
      clientRes.writeHead(502, { 'Content-Type': 'text/plain' });
      clientRes.end('Too many redirects');
    }
    return;
  }

  const range = clientReq.headers.range || 'bytes=0-';
  const parsedTarget = new URL(targetUrl);
  const proxyReq = https.get(
    {
      hostname: parsedTarget.hostname,
      path: parsedTarget.pathname + parsedTarget.search,
      agent: streamAgent, // Persistent keep-alive socket pool
      headers: {
        Range: range,
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Referer: 'https://www.youtube.com/',
      },
    },
    (gRes) => {
      // Handle Google CDN redirects seamlessly (301, 302, 303, 307)
      if ([301, 302, 303, 307, 308].includes(gRes.statusCode) && gRes.headers.location) {
        return streamFromGoogleCdn(gRes.headers.location, clientReq, clientRes, redirectsLeft - 1);
      }

      const responseHeaders = {
        'Content-Type': gRes.headers['content-type'] || 'audio/mp4',
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
      };
      if (gRes.headers['content-length']) responseHeaders['Content-Length'] = gRes.headers['content-length'];
      if (gRes.headers['content-range']) responseHeaders['Content-Range'] = gRes.headers['content-range'];

      clientRes.writeHead(gRes.statusCode || 206, responseHeaders);
      gRes.pipe(clientRes);
    }
  );

  proxyReq.on('error', (err) => {
    console.error('[Metro Music API] Proxy pipe error:', err.message);
    if (!clientRes.headersSent) {
      clientRes.writeHead(500, { 'Content-Type': 'text/plain' });
      clientRes.end('Proxy streaming error: ' + err.message);
    }
  });

  clientReq.on('close', () => {
    try { proxyReq.destroy(); } catch {}
  });
  clientRes.on('close', () => {
    try { proxyReq.destroy(); } catch {}
  });
}

/**
 * High-Speed Deduplicated Audio Stream Resolver
 */
async function resolveStreamUrl(rawId) {
  if (!rawId) return null;
  const cleanId = String(rawId).replace(/^yt_/, '').trim();
  if (!cleanId) return null;

  // 1. Fast in-memory / persistent cache hit
  const cached = streamUrlCache.get(cleanId);
  if (cached && Date.now() < cached.expire) {
    return cached.url;
  }

  // 2. Coalesce concurrent calls for identical track
  if (inFlightResolutions.has(cleanId)) {
    return inFlightResolutions.get(cleanId);
  }

  const promise = (async () => {
    try {
      const infoPromise = ytdlClient.getInfo(cleanId);
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('YTDL resolution timed out')), 4500)
      );
      const info = await Promise.race([infoPromise, timeoutPromise]);
      let audioFormats = info.formats.filter((f) => f.hasAudio && !f.hasVideo && Boolean(f.url));
      if (audioFormats.length === 0) {
        audioFormats = info.formats.filter((f) => f.hasAudio && Boolean(f.url));
      }
      const mp4Formats = audioFormats.filter((f) => f.container === 'mp4');
      let bestAudio = null;
      if (mp4Formats.length > 0) {
        mp4Formats.sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0));
        bestAudio = mp4Formats[0];
      } else if (audioFormats.length > 0) {
        audioFormats.sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0));
        bestAudio = audioFormats[0];
      }

      if (bestAudio?.url) {
        streamUrlCache.set(cleanId, {
          url: bestAudio.url,
          expire: Date.now() + 6 * 60 * 60 * 1000, // 6 hours
        });
        saveStreamCacheToDisk();
        return bestAudio.url;
      }
    } catch (err) {
      console.warn(`[Metro Music API] Failed to resolve stream for ${cleanId}:`, err.message);
    } finally {
      inFlightResolutions.delete(cleanId);
    }
    return null;
  })();

  inFlightResolutions.set(cleanId, promise);
  return promise;
}

/**
 * Upgrades thumbnail URLs from low-res (e.g. 60x60 or 120x120) to high-res (600x600+)
 */
function upgradeArtwork(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.includes('unsplash.com')) return url;

  // Google / YouTube Music CDN
  if (url.includes('googleusercontent.com') || url.includes('ggpht.com')) {
    let upgraded = url.replace(/=w\d+-h\d+[^?#]*/i, '=w600-h600-l90-rj');
    upgraded = upgraded.replace(/=s\d+[^?#]*/i, '=s600-l90-rj');
    return upgraded;
  }

  // YouTube video stills
  if (url.includes('i.ytimg.com') || url.includes('img.youtube.com')) {
    return url.replace(/(default|mqdefault|sddefault)\.jpg/i, 'hqdefault.jpg');
  }

  // iTunes / Apple Music
  if (url.includes('mzstatic.com')) {
    return url.replace(/\/\d+x\d+bb\./i, '/600x600bb.');
  }

  // Deezer
  if (url.includes('dzcdn.net')) {
    return url.replace(/\/\d+x\d+-[^/]+\.jpg/i, '/500x500-000000-80-0-0.jpg');
  }

  return url;
}

/**
 * Resolves genuine, distinct studio album artwork and album title for any track.
 * Uses:
 * 1. Google CDN upgraded 600x600 thumbnails (if present on track)
 * 2. iTunes Search API (studio quality 600x600 + genuine album name)
 * 3. YouTube video stills (hqdefault.jpg)
 */
async function resolveTrackArtwork(songTitle, artistName, videoId, rawThumbnails) {
  const cleanTitle = (songTitle || '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/official\s*(music)?\s*(video|audio|lyric\s*video|visualizer)?/gi, '')
    .replace(/feat\..*/i, '')
    .replace(/ft\..*/i, '')
    .trim();
  const cleanArtist = (artistName || '')
    .replace(/\s*-\s*Topic/gi, '')
    .split(',')[0]
    .split('&')[0]
    .trim();

  const cacheKey = `${cleanTitle.toLowerCase()}:::${cleanArtist.toLowerCase()}`;
  if (artworkCache.has(cacheKey)) {
    return artworkCache.get(cacheKey);
  }

  // 1. Check rawThumbnails from ytmusic
  let candidate = null;
  if (Array.isArray(rawThumbnails) && rawThumbnails.length > 0) {
    const last = rawThumbnails[rawThumbnails.length - 1];
    if (last && last.url && !last.url.includes('unsplash.com')) {
      candidate = upgradeArtwork(last.url);
    }
  } else if (typeof rawThumbnails === 'string' && rawThumbnails && !rawThumbnails.includes('unsplash.com')) {
    candidate = upgradeArtwork(rawThumbnails);
  }

  // 2. If candidate is already available (Google CDN / YouTube / any valid artwork), return INSTANTLY (0ms)
  if (candidate) {
    const res = { artwork: candidate, album: '' };
    artworkCache.set(cacheKey, res);
    saveArtworkCacheToDisk();
    return res;
  }

  // 3. If videoId is provided, YouTube always has instant HQ thumbnail (0ms)
  if (videoId) {
    const cleanVid = String(videoId).replace(/^yt_/, '').trim();
    if (cleanVid) {
      const ytThumb = `https://i.ytimg.com/vi/${cleanVid}/hqdefault.jpg`;
      const res = { artwork: ytThumb, album: '' };
      artworkCache.set(cacheKey, res);
      saveArtworkCacheToDisk();
      return res;
    }
  }

  // 4. Last-resort fallback to Deezer (tight 600ms timeout)
  if (cleanTitle && cleanArtist) {
    try {
      const dUrl = `https://api.deezer.com/search?limit=1&q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`)}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 600);
      const dRes = await fetch(dUrl, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (dRes.ok) {
        const dJson = await dRes.json();
        const item = dJson?.data?.[0];
        if (item && item.album) {
          const dArt = item.album.cover_xl || item.album.cover_big || item.album.cover_medium;
          if (dArt) {
            const result = {
              artwork: dArt,
              album: item.album.title || '',
            };
            artworkCache.set(cacheKey, result);
            saveArtworkCacheToDisk();
            return result;
          }
        }
      }
    } catch (e) {}
  }

  // 5. Default aesthetic dark vinyl texture
  const defaultArt = 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=600&q=80';
  return { artwork: defaultArt, album: '' };
}

async function getYTMusic() {
  if (!ytClient) {
    ytClient = new YTMusic.default();
    await ytClient.initialize();
  }
  return ytClient;
}

function normalizeArtist(str) {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
}

const KNOWN_ARTIST_ALIASES = {
  'cas': ['cigarettes after sex'],
  'cigarettes after sex': ['cas'],
  'the weeknd': ['weeknd'],
  'weeknd': ['the weeknd'],
  'bts': ['bangtan boys', 'bangtan sonyeondan'],
  'rhcp': ['red hot chili peppers'],
  'red hot chili peppers': ['rhcp'],
  'bmth': ['bring me the horizon'],
  'bring me the horizon': ['bmth'],
  'mcr': ['my chemical romance'],
  'my chemical romance': ['mcr'],
  'lana del rey': ['lana'],
  'twenty one pilots': ['top', 'twenty | one | pilots'],
  '1975': ['the 1975'],
  'the 1975': ['1975'],
};

function isArtistMatch(songArtistRaw, targetArtistRaw) {
  if (!songArtistRaw || !targetArtistRaw) return false;

  const sLower = String(songArtistRaw).toLowerCase().trim();
  const tLower = String(targetArtistRaw).toLowerCase().trim();

  if (sLower === tLower) return true;

  const sNorm = normalizeArtist(sLower);
  const tNorm = normalizeArtist(tLower);
  if (!sNorm || !tNorm) return false;
  if (sNorm === tNorm) return true;

  const targetAliases = KNOWN_ARTIST_ALIASES[tLower] || KNOWN_ARTIST_ALIASES[tNorm] || [];
  for (const alias of targetAliases) {
    const aNorm = normalizeArtist(alias);
    if (sNorm === aNorm || sLower.includes(alias) || alias.includes(sLower)) {
      return true;
    }
  }

  const songAliases = KNOWN_ARTIST_ALIASES[sLower] || KNOWN_ARTIST_ALIASES[sNorm] || [];
  for (const alias of songAliases) {
    const aNorm = normalizeArtist(alias);
    if (tNorm === aNorm || tLower.includes(alias) || alias.includes(tLower)) {
      return true;
    }
  }

  // Short acronyms/names (e.g. CAS, Eve, U2): use exact word boundary regex, NEVER loose substring
  if (tLower.length <= 3 || sLower.length <= 3) {
    try {
      const wordRegex = new RegExp(`\\b${tLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      return wordRegex.test(sLower);
    } catch {
      return sLower === tLower;
    }
  }

  // Longer names: check inclusion
  return sLower.includes(tLower) || tLower.includes(sLower);
}

function getSongArtistNames(s) {
  const names = [];
  if (typeof s.artist === 'string' && s.artist) {
    names.push(s.artist);
  } else if (s.artist && typeof s.artist === 'object' && s.artist.name) {
    names.push(s.artist.name);
  }
  if (Array.isArray(s.artists)) {
    for (const a of s.artists) {
      if (typeof a === 'string') names.push(a);
      else if (a && a.name) names.push(a.name);
    }
  }
  return names;
}

// Gen Z Popular Hits Pool (Indonesian, Global & Galau)
const GEN_Z_QUERIES = [
  'Bernadya Satu Bulan',
  'Bernadya Untungnya Hidup Harus Tetap Berjalan',
  'Cigarettes After Sex Apocalypse',
  'Cigarettes After Sex Cry',
  'The Weeknd One Of The Girls',
  'The Weeknd Starboy',
  'Billie Eilish Birds Of A Feather',
  'Bruno Mars Lady Gaga Die With A Smile',
  'Sabrina Carpenter Espresso',
  'Sabrina Carpenter Taste',
  'Hindia Evaluasi',
  'Hindia Rumah Ke Rumah',
  'NIKI High School in Jakarta',
  'NIKI Backburner',
  'Sal Priadi Gala Bunga Matahari',
  'Juicy Luicy Lantas',
  'Juicy Luicy Tampar',
  'Wave To Earth Seasons',
  'd4vd Romantic Homicide',
  'd4vd Here With Me',
  'Frank Ocean Pink White',
  'Daniel Caesar Best Part',
  'Arctic Monkeys I Wanna Be Yours',
  'Taylor Swift Cruel Summer',
  'Laufey From The Start',
  'Mahalini Sial',
  'For Revenge Serana',
  'Sheila on 7 Dan',
  'Feby Putri Runtuh',
  'Pamungkas To the Bone',
  'Reality Club Anything You Want',
  'Olivia Rodrigo vampire',
  'Conan Gray Heather',
];

// Gen Z Fresh New Releases Pool
const GEN_Z_NEW_RELEASES_QUERIES = [
  'Rose Bruno Mars APT',
  'Lady Gaga Bruno Mars Die With A Smile',
  'Billie Eilish BIRDS OF A FEATHER',
  'Sabrina Carpenter Taste',
  'Bernadya Kata Mereka Ini Berlebihan',
  'Bernadya Kini Mereka Tahu',
  'Sal Priadi Gala Bunga Matahari',
  'Juicy Luicy Malu Malu Mau',
  'NIKI Too Much Of A Good Thing',
  'Chappell Roan Good Luck Babe',
  'Coldplay We Pray',
  'Linkin Park The Emptiness Machine',
  'The Weeknd Dancing In The Flames',
  'Kendrick Lamar Not Like Us',
  'Gracie Abrams I Love You Im Sorry',
  'Benson Boone Beautiful Things',
  'Teddy Swims Lose Control',
  'Mahalini Mati Matian',
  'For Revenge Sadrah',
  'Hindia Cincin',
  'Wave To Earth Annie',
  'Cigarettes After Sex Dark Vacay',
  'Taylor Swift I Can Do It With A Broken Heart',
  'Billie Eilish LUNCH',
];

const originalEnhanceMiddleware = config.server?.enhanceMiddleware;

config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware, metroServer) => {
    const parent = originalEnhanceMiddleware
      ? originalEnhanceMiddleware(metroMiddleware, metroServer)
      : metroMiddleware;

    return async (req, res, next) => {
      const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

      // Allow CORS for mobile app requests
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', '*');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const host = req.headers.host || '192.168.8.115:8081';

      // 1. Search endpoint: /api/search?q=... (returns tracks & albums)
      if (parsedUrl.pathname === '/api/search') {
        const query = parsedUrl.searchParams.get('q');
        if (!query || query.trim().length === 0) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ tracks: [], albums: [], artists: [] }));
          return;
        }

        try {
          const yt = await getYTMusic();
          const trimmed = query.trim();

          const [songs, rawAlbums, rawArtists] = await Promise.all([
            yt.searchSongs(trimmed).catch(() => []),
            yt.searchAlbums(trimmed).catch(() => []),
            yt.searchArtists(trimmed).catch(() => []),
          ]);

          const tracks = await Promise.all(
            songs.map(async (s) => {
              const rawThumb = s.thumbnails?.[s.thumbnails.length - 1]?.url;
              const { artwork, album } = await resolveTrackArtwork(
                s.name,
                s.artist?.name || trimmed,
                s.videoId,
                rawThumb
              );

              return {
                id: `yt_${s.videoId}`,
                title: s.name,
                artist: s.artist?.name || 'Artis Terkenal',
                album: s.album?.name || album || '',
                artwork,
                url: `http://${host}/api/stream?id=${s.videoId}`,
                duration: Math.round(s.duration || 210),
                source: 'stream',
                addedAt: Date.now(),
              };
            })
          );

          const albums = rawAlbums.slice(0, 10).map((a) => {
            const rawUrl = a.thumbnails?.[a.thumbnails.length - 1]?.url;
            return {
              id: a.albumId,
              title: a.name,
              artist: a.artist?.name || trimmed,
              year: a.year || 'Album',
              artwork: upgradeArtwork(rawUrl) || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=600&q=80',
            };
          });

          const artists = rawArtists.slice(0, 5).map((a) => {
            const rawUrl = a.thumbnails?.[a.thumbnails.length - 1]?.url;
            return {
              id: a.artistId,
              name: a.name,
              artwork: upgradeArtwork(rawUrl) || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80',
              type: 'artist',
            };
          });

          // Pre-warm top 10 search results in parallel into streamUrlCache so when clicked, they start instantly
          if (songs && songs.length > 0) {
            setTimeout(() => {
              const topSongs = songs.slice(0, 10);
              for (const topSong of topSongs) {
                if (topSong.videoId && !streamUrlCache.has(topSong.videoId)) {
                  resolveStreamUrl(topSong.videoId).catch(() => {});
                }
              }
            }, 10);
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ tracks, albums, artists }));
          return;
        } catch (err) {
          console.error('[Metro Music API] Search error:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ tracks: [], albums: [], error: err.message }));
          return;
        }
      }

      // 2. Album details endpoint: /api/album?id=...&title=...&artist=...
      if (parsedUrl.pathname === '/api/album') {
        const albumId = parsedUrl.searchParams.get('id');
        const albumTitle = parsedUrl.searchParams.get('title') || '';
        const albumArtist = parsedUrl.searchParams.get('artist') || '';

        if (!albumId && !albumTitle) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Missing album id or title' }));
          return;
        }

        try {
          if (albumId && albumCache.has(albumId)) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(albumCache.get(albumId)));
            return;
          }

          const yt = await getYTMusic();
          let album = null;
          let tracks = [];
          let artwork = 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=600&q=80';
          let title = albumTitle;
          let artist = albumArtist;
          let year = 'Album';

          if (albumId) {
            try {
              album = await yt.getAlbum(albumId);
              if (album) {
                title = album.name || albumTitle;
                artist = album.artist?.name || albumArtist || 'Artis';
                year = album.year || year;
                artwork = upgradeArtwork(album.thumbnails?.[album.thumbnails.length - 1]?.url) || artwork;
                if (Array.isArray(album.songs) && album.songs.length > 0) {
                  tracks = album.songs.map((s) => ({
                    id: `yt_${s.videoId}`,
                    title: s.name,
                    artist: s.artist?.name || artist,
                    album: title,
                    artwork, // All songs inherit album's crisp cover
                    url: `http://${host}/api/stream?id=${s.videoId}`,
                    duration: Math.round(s.duration || 210),
                    source: 'stream',
                    addedAt: Date.now(),
                  }));
                }
              }
            } catch (err) {
              console.warn('[Metro Music API] yt.getAlbum failed for ' + albumId + ', trying fallback:', err.message);
            }
          }

          // Fallback if album.songs is empty or getAlbum threw error
          if (tracks.length === 0 && (title || albumId)) {
            const searchQuery = title ? `${title} ${artist}`.trim() : albumId;
            const searchSongs = await yt.searchSongs(searchQuery).catch(() => []);
            if (searchSongs.length > 0) {
              const rawAlbumArt = searchSongs[0].thumbnails?.[searchSongs[0].thumbnails.length - 1]?.url;
              artwork = upgradeArtwork(rawAlbumArt) || artwork;
              title = title || searchSongs[0].album?.name || searchSongs[0].name;
              artist = artist || searchSongs[0].artist?.name || 'Artis';
              tracks = searchSongs.slice(0, 20).map((s) => ({
                id: `yt_${s.videoId}`,
                title: s.name,
                artist: s.artist?.name || artist,
                album: s.album?.name || title,
                artwork: upgradeArtwork(s.thumbnails?.[s.thumbnails.length - 1]?.url) || artwork,
                url: `http://${host}/api/stream?id=${s.videoId}`,
                duration: Math.round(s.duration || 210),
                source: 'stream',
                addedAt: Date.now(),
              }));
            }
          }

          const result = {
            id: albumId || `alb_${Date.now()}`,
            title: title || 'Album',
            artist: artist || 'Artis',
            year,
            artwork,
            tracks,
          };

          if (albumId) albumCache.set(albumId, result);

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(result));
          return;
        } catch (err) {
          console.error('[Metro Music API] Album error:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message, tracks: [] }));
          return;
        }
      }

      // 2b. Artist details & popular tracks endpoint: /api/artist?id=...&name=...
      if (parsedUrl.pathname === '/api/artist') {
        const artistId = parsedUrl.searchParams.get('id');
        const artistName = parsedUrl.searchParams.get('name') || '';

        try {
          const yt = await getYTMusic();
          let name = artistName;
          let resolvedArtistId = artistId;
          let artistHeroArtwork = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&q=80';

          // If no artistId provided or artistId is generic, search artists by name first
          if ((!resolvedArtistId || !resolvedArtistId.startsWith('UC')) && name) {
            try {
              const searchedArtists = await yt.searchArtists(name).catch(() => []);
              if (searchedArtists && searchedArtists.length > 0) {
                // Prioritize artist matching target or known alias (e.g. CAS -> Cigarettes After Sex)
                const matched = searchedArtists.find((a) => isArtistMatch(a.name, name));
                const best = matched || searchedArtists[0];
                if (best.artistId) resolvedArtistId = best.artistId;
                if (best.name) name = best.name;
                if (best.thumbnails && best.thumbnails.length > 0) {
                  artistHeroArtwork = upgradeArtwork(best.thumbnails[best.thumbnails.length - 1].url);
                }
              }
            } catch (err) {
              console.warn('[Metro Music API] searchArtists error:', err.message);
            }
          }

          // Fetch canonical artist profile, songs search, and albums in parallel
          const [artistData, searchedSongs, searchedAlbums] = await Promise.all([
            resolvedArtistId && (resolvedArtistId.startsWith('UC') || resolvedArtistId.startsWith('FEmusic'))
              ? yt.getArtist(resolvedArtistId).catch(() => null)
              : null,
            name ? yt.searchSongs(name).catch(() => []) : [],
            name ? yt.searchAlbums(name).catch(() => []) : [],
          ]);

          if (artistData) {
            if (artistData.name) name = artistData.name;
            if (artistData.thumbnails && artistData.thumbnails.length > 0) {
              artistHeroArtwork = upgradeArtwork(artistData.thumbnails[artistData.thumbnails.length - 1].url);
            }
          }

          const validArtistTargets = [name, artistName, artistData?.name].filter(Boolean);

          const isSongForThisArtist = (s) => {
            const songArtistNames = getSongArtistNames(s);
            if (songArtistNames.length === 0) return true;
            return songArtistNames.some((sa) =>
              validArtistTargets.some((ta) => isArtistMatch(sa, ta))
            );
          };

          // Fast lookup map for songs by videoId and normalized title
          const searchLookupByVideoId = new Map();
          const searchLookupByTitle = new Map();
          for (const s of searchedSongs) {
            if (s.videoId) searchLookupByVideoId.set(s.videoId, s);
            if (s.name) searchLookupByTitle.set(s.name.toLowerCase().trim(), s);
          }

          let candidateSongs = [];
          if (artistData && Array.isArray(artistData.topSongs) && artistData.topSongs.length > 0) {
            candidateSongs = [...artistData.topSongs];
          }

          // Filter searchedSongs strictly: ONLY include tracks that genuinely belong to the artist!
          const strictlyMatchedSearchedSongs = searchedSongs.filter(isSongForThisArtist);

          if (candidateSongs.length === 0) {
            candidateSongs = strictlyMatchedSearchedSongs;
          } else {
            // Append strictly matching songs from search that aren't already in topSongs
            const existingIds = new Set(candidateSongs.map((c) => c.videoId).filter(Boolean));
            for (const s of strictlyMatchedSearchedSongs) {
              if (s.videoId && !existingIds.has(s.videoId)) {
                candidateSongs.push(s);
                existingIds.add(s.videoId);
              }
            }
          }

          // Resolve INDIVIDUAL album artwork for EACH song (NEVER use artist face)
          const tracks = await Promise.all(
            candidateSongs.slice(0, 30).map(async (s) => {
              const matchedSearch =
                (s.videoId && searchLookupByVideoId.get(s.videoId)) ||
                (s.name && searchLookupByTitle.get(s.name.toLowerCase().trim()));

              const rawThumbnails =
                (s.thumbnails && s.thumbnails.length > 0)
                  ? s.thumbnails
                  : (matchedSearch?.thumbnails || null);

              const albumName = s.album?.name || matchedSearch?.album?.name || '';
              const rawSongArtist = s.artist?.name || (typeof s.artist === 'string' ? s.artist : '') || name;
              const songArtist = validArtistTargets.some((ta) => isArtistMatch(rawSongArtist, ta))
                ? name
                : rawSongArtist;

              const { artwork: resolvedArtwork, album: resolvedAlbum } = await resolveTrackArtwork(
                s.name,
                songArtist,
                s.videoId,
                rawThumbnails
              );

              return {
                id: `yt_${s.videoId}`,
                title: s.name,
                artist: songArtist,
                album: albumName || resolvedAlbum || '',
                artwork: resolvedArtwork, // Authentic album cover, distinct for every track!
                url: `http://${host}/api/stream?id=${s.videoId}`,
                duration: Math.round(s.duration || 210),
                source: 'stream',
                addedAt: Date.now(),
              };
            })
          );

          let rawAlbums =
            (artistData && Array.isArray(artistData.topAlbums) && artistData.topAlbums.length > 0)
              ? artistData.topAlbums
              : searchedAlbums;

          // Strictly filter albums so only albums belonging to this artist are displayed!
          rawAlbums = rawAlbums.filter((a) => {
            const albumArtist = a.artist?.name || (typeof a.artist === 'string' ? a.artist : '');
            if (!albumArtist) return true;
            return validArtistTargets.some((ta) => isArtistMatch(albumArtist, ta));
          });

          const mappedAlbums = rawAlbums.slice(0, 10).map((a) => {
            const rawUrl = a.thumbnails?.[a.thumbnails.length - 1]?.url;
            return {
              id: a.albumId,
              title: a.name,
              artist: a.artist?.name || name,
              year: a.year || 'Album',
              artwork: upgradeArtwork(rawUrl) || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=600&q=80',
            };
          });

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: resolvedArtistId || `art_${encodeURIComponent(name)}`,
              name: name || 'Artis',
              artwork: artistHeroArtwork, // Artist's photo ONLY for the artist profile header
              tracks,
              albums: mappedAlbums,
            })
          );
          return;
        } catch (err) {
          console.error('[Metro Music API] Artist details error:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message, tracks: [] }));
          return;
        }
      }

      // 2c. Dedicated artwork resolution endpoint: /api/artwork?title=...&artist=...&videoId=...
      if (parsedUrl.pathname === '/api/artwork') {
        const title = parsedUrl.searchParams.get('title') || '';
        const artist = parsedUrl.searchParams.get('artist') || '';
        const videoId = parsedUrl.searchParams.get('videoId') || '';
        const result = await resolveTrackArtwork(title, artist, videoId, null);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
        return;
      }

      function isJunkOrCoverSong(title) {
  const low = String(title || '').toLowerCase();
  const junkWords = ['instrumental', 'piano version', 'violin version', 'cover', 'karaoke', 'tribute', 'slowed', 'reverb', '8d audio', 'pitched', 'nightcore'];
  return junkWords.some((w) => low.includes(w));
}

// 3. Gen Z Recommendations endpoint (10 Songs, Unique Artists): /api/recommendations
      if (parsedUrl.pathname === '/api/recommendations' || parsedUrl.pathname === '/api/trending') {
        try {
          const yt = await getYTMusic();

          // Pick 3-5 random queries from Gen Z pool to get fresh variety
          const shuffledQueries = [...GEN_Z_QUERIES].sort(() => 0.5 - Math.random());
          const selectedQueries = shuffledQueries.slice(0, 5);

          const searchPromises = selectedQueries.map((q) => yt.searchSongs(q).catch(() => []));
          const searchResults = await Promise.all(searchPromises);

          const combinedSongs = [];
          for (const list of searchResults) {
            combinedSongs.push(...list.slice(0, 4));
          }

          // Deduplicate by videoId AND ensure each track has a completely unique artist
          const seen = new Set();
          const seenArtists = new Set();
          const uniqueSongs = [];
          for (const s of combinedSongs) {
            if (!s.videoId || seen.has(s.videoId)) continue;
            if (isJunkOrCoverSong(s.name || s.title)) continue;
            const rawArtist = s.artist?.name || (typeof s.artist === 'string' ? s.artist : '') || '';
            const normArtist = rawArtist.split(/[,&/]|feat\.|ft\.|with/i)[0].replace(/[^a-z0-9]/gi, '').toLowerCase().trim();
            if (normArtist && seenArtists.has(normArtist)) continue;

            seen.add(s.videoId);
            if (normArtist) seenArtists.add(normArtist);
            uniqueSongs.push(s);
            if (uniqueSongs.length >= 10) break;
          }

          const tracks = await Promise.all(
            uniqueSongs.map(async (s) => {
              const rawThumb = s.thumbnails?.[s.thumbnails.length - 1]?.url;
              const { artwork, album } = await resolveTrackArtwork(
                s.name,
                s.artist?.name || 'Artis Populer',
                s.videoId,
                rawThumb
              );

              return {
                id: `yt_${s.videoId}`,
                title: s.name,
                artist: s.artist?.name || 'Artis Populer',
                album: s.album?.name || album || '',
                artwork,
                url: `http://${host}/api/stream?id=${s.videoId}`,
                duration: Math.round(s.duration || 210),
                source: 'stream',
                addedAt: Date.now(),
              };
            })
          );

          // Pre-warm top 10 recommended tracks in background for instant playback
          if (uniqueSongs.length > 0) {
            setTimeout(() => {
              for (const s of uniqueSongs) {
                if (s.videoId && !streamUrlCache.has(s.videoId)) {
                  resolveStreamUrl(s.videoId).catch(() => {});
                }
              }
            }, 15);
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(tracks));
          return;
        } catch (err) {
          console.error('[Metro Music API] Recommendations error:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
          return;
        }
      }

      // 3b. Gen Z Fresh New Releases endpoint (10 Songs, Unique Artists): /api/new-releases
      if (parsedUrl.pathname === '/api/new-releases') {
        try {
          const yt = await getYTMusic();

          // Pick 3-5 random queries from Gen Z New Releases pool
          const shuffledQueries = [...GEN_Z_NEW_RELEASES_QUERIES].sort(() => 0.5 - Math.random());
          const selectedQueries = shuffledQueries.slice(0, 5);

          const searchPromises = selectedQueries.map((q) => yt.searchSongs(q).catch(() => []));
          const searchResults = await Promise.all(searchPromises);

          const combinedSongs = [];
          for (const list of searchResults) {
            combinedSongs.push(...list.slice(0, 4));
          }

          // Deduplicate by videoId AND ensure each track has a completely unique artist
          const seen = new Set();
          const seenArtists = new Set();
          const uniqueSongs = [];
          for (const s of combinedSongs) {
            if (!s.videoId || seen.has(s.videoId)) continue;
            if (isJunkOrCoverSong(s.name || s.title)) continue;
            const rawArtist = s.artist?.name || (typeof s.artist === 'string' ? s.artist : '') || '';
            const normArtist = rawArtist.split(/[,&/]|feat\.|ft\.|with/i)[0].replace(/[^a-z0-9]/gi, '').toLowerCase().trim();
            if (normArtist && seenArtists.has(normArtist)) continue;

            seen.add(s.videoId);
            if (normArtist) seenArtists.add(normArtist);
            uniqueSongs.push(s);
            if (uniqueSongs.length >= 10) break;
          }

          const tracks = await Promise.all(
            uniqueSongs.map(async (s) => {
              const rawThumb = s.thumbnails?.[s.thumbnails.length - 1]?.url;
              const { artwork, album } = await resolveTrackArtwork(
                s.name,
                s.artist?.name || 'Artis Populer',
                s.videoId,
                rawThumb
              );

              return {
                id: `yt_${s.videoId}`,
                title: s.name,
                artist: s.artist?.name || 'Artis Populer',
                album: s.album?.name || album || '',
                artwork,
                url: `http://${host}/api/stream?id=${s.videoId}`,
                duration: Math.round(s.duration || 210),
                source: 'stream',
                addedAt: Date.now(),
              };
            })
          );

          // Pre-warm new releases tracks in background for instant playback
          if (uniqueSongs.length > 0) {
            setTimeout(() => {
              for (const s of uniqueSongs) {
                if (s.videoId && !streamUrlCache.has(s.videoId)) {
                  resolveStreamUrl(s.videoId).catch(() => {});
                }
              }
            }, 15);
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(tracks));
          return;
        } catch (err) {
          console.error('[Metro Music API] New releases error:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
          return;
        }
      }





      // 4. Lyrics endpoint: /api/lyrics?track=...&artist=...&duration=... (Smart Alias-Aware & Strict Matching)
      if (parsedUrl.pathname === '/api/lyrics') {
        const trackName = String(
          parsedUrl.searchParams.get('track') ||
          parsedUrl.searchParams.get('title') ||
          parsedUrl.searchParams.get('name') ||
          parsedUrl.searchParams.get('q') ||
          ''
        ).trim();
        const artistName = String(
          parsedUrl.searchParams.get('artist') ||
          parsedUrl.searchParams.get('artistName') ||
          ''
        ).trim();
        const durationParam = parsedUrl.searchParams.get('duration');
        const targetDuration = durationParam ? parseFloat(durationParam) : 0;

        if (!trackName) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ lyrics: '', isSynced: false }));
          return;
        }

        const cacheKey = `${trackName.toLowerCase()}_${artistName.toLowerCase()}_${Math.round(targetDuration)}`;

        if (lyricsCache.has(cacheKey)) {
          const cached = lyricsCache.get(cacheKey);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(typeof cached === 'object' ? cached : { lyrics: cached, isSynced: false }));
          return;
        }

        try {
          // Helper for title similarity
          const normStr = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
          const getSim = (a, b) => {
            const nA = normStr(a);
            const nB = normStr(b);
            if (!nA || !nB) return 0;
            if (nA === nB) return 1.0;
            if (nA.includes(nB) || nB.includes(nA)) return 0.85;
            const wA = new Set(nA.split(' '));
            const wB = new Set(nB.split(' '));
            let inter = 0;
            for (const w of wA) if (wB.has(w)) inter++;
            const un = new Set([...wA, ...wB]).size;
            return un > 0 ? inter / un : 0;
          };

          const LOCAL_ALIASES = {
            'cas': 'Cigarettes After Sex',
            'c.a.s': 'Cigarettes After Sex',
            'c.a.s.': 'Cigarettes After Sex',
            'rhcp': 'Red Hot Chili Peppers',
            'bmth': 'Bring Me The Horizon',
            'soad': 'System of a Down',
            'mcr': 'My Chemical Romance',
            'gnr': "Guns N' Roses",
            'a7x': 'Avenged Sevenfold',
            'lp': 'Linkin Park',
            'top': 'Twenty One Pilots',
            'tøp': 'Twenty One Pilots',
            'ff': 'Foo Fighters',
            'oor': 'ONE OK ROCK',
            'ratm': 'Rage Against the Machine',
            'bvb': 'Black Veil Brides',
            'skz': 'Stray Kids',
            'txt': 'Tomorrow X Together',
            'am': 'Arctic Monkeys',
            'ptx': 'Pentatonix',
            '5sos': '5 Seconds of Summer',
            '1d': 'One Direction',
          };

          // 1. Clean track title
          let cleanTrack = trackName
            .replace(/\(.*?\)/g, '')
            .replace(/\[.*?\]/g, '')
            .replace(/feat\..*/i, '')
            .replace(/ft\..*/i, '')
            .replace(/with\..*/i, '')
            .replace(/official\s*(music)?\s*(video|audio|lyric\s*video|visualizer)?/i, '')
            .trim();

          let cleanArtist = artistName.split(',')[0].split('&')[0].trim();

          // If track contains " - ", check if one side is the artist
          if (cleanTrack.includes(' - ')) {
            const parts = cleanTrack.split(' - ');
            if (
              parts[0].toLowerCase().includes(cleanArtist.toLowerCase()) ||
              cleanArtist.toLowerCase().includes(parts[0].toLowerCase())
            ) {
              cleanTrack = parts.slice(1).join(' - ').trim();
            } else if (
              parts[parts.length - 1].toLowerCase().includes(cleanArtist.toLowerCase()) ||
              cleanArtist.toLowerCase().includes(parts[parts.length - 1].toLowerCase())
            ) {
              cleanTrack = parts.slice(0, -1).join(' - ').trim();
            }
          }

          if (!cleanTrack) cleanTrack = trackName;

          const artistsToTry = [cleanArtist];
          const lowArt = cleanArtist.toLowerCase();
          if (LOCAL_ALIASES[lowArt] && !artistsToTry.includes(LOCAL_ALIASES[lowArt])) {
            artistsToTry.unshift(LOCAL_ALIASES[lowArt]);
          }

          let lyricsText = '';
          let isSynced = false;

          // Attempt A: Exact lookup (with & without duration)
          for (const art of artistsToTry) {
            if (lyricsText) break;
            const getUrls = [];
            if (targetDuration > 0) {
              getUrls.push(`https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTrack)}&artist_name=${encodeURIComponent(art)}&duration=${Math.round(targetDuration)}`);
            }
            getUrls.push(`https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTrack)}&artist_name=${encodeURIComponent(art)}`);

            for (const url of getUrls) {
              try {
                const exactRes = await fetch(url, { headers: { 'User-Agent': 'VemodraApp/1.0' } });
                if (exactRes.ok) {
                  const data = await exactRes.json();
                  const candTitle = data.trackName || data.name || '';
                  const candArtist = data.artistName || '';
                  const tSim = getSim(cleanTrack, candTitle);
                  const aSim = getSim(art, candArtist);
                  if (tSim >= 0.45 || (tSim >= 0.3 && aSim >= 0.5)) {
                    if (data.syncedLyrics) {
                      lyricsText = data.syncedLyrics;
                      isSynced = true;
                      break;
                    } else if (data.plainLyrics && !lyricsText) {
                      lyricsText = data.plainLyrics;
                      break;
                    }
                  }
                }
              } catch {}
            }
          }

          // Attempt B: Search fallback with strict candidate title scoring
          if (!lyricsText) {
            for (const art of artistsToTry) {
              if (lyricsText) break;
              try {
                const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTrack} ${art}`)}`;
                const sRes = await fetch(searchUrl, { headers: { 'User-Agent': 'VemodraApp/1.0' } });
                if (sRes.ok) {
                  const sData = await sRes.json();
                  if (Array.isArray(sData) && sData.length > 0) {
                    const scoredCandidates = [];
                    for (const item of sData) {
                      const candTitle = item.trackName || item.name || '';
                      const candArtist = item.artistName || '';
                      const tSim = getSim(cleanTrack, candTitle);
                      const aSim = getSim(art, candArtist);

                      if (tSim < 0.35) continue;

                      let score = tSim * 2.5 + aSim * 1.5;
                      if (item.syncedLyrics) score += 1.2;
                      if (targetDuration > 0 && item.duration) {
                        const diff = Math.abs(item.duration - targetDuration);
                        score -= Math.min(diff / 60.0, 1.0);
                      }
                      scoredCandidates.push({ score, item });
                    }

                    scoredCandidates.sort((a, b) => b.score - a.score);
                    if (scoredCandidates.length > 0 && scoredCandidates[0].score >= 1.5) {
                      const best = scoredCandidates[0].item;
                      if (best.syncedLyrics) {
                        lyricsText = best.syncedLyrics;
                        isSynced = true;
                      } else {
                        lyricsText = best.plainLyrics || '';
                      }
                    }
                  }
                }
              } catch {}
            }
          }

          // Post-process: Filter out credit / junk lines from the lyrics string
          if (lyricsText) {
            const lines = lyricsText.split('\n');
            const junkRegex = /^(by\s+|lyrics?(\s+by|\s+ke|\s+dari)?[\s:]|synced?(\s+by|\s+ke|\s+dari)?[\s:]|written\s+(by|ke|dari)?[\s:]|composed?(\s+by|\s+ke|\s+dari)?[\s:]|arranger?[\s:]|producer?[\s:]|produced\s+(by)?[\s:]|translated\s+(by)?[\s:]|encoded\s+(by)?[\s:]|created\s+(by)?[\s:]|source[\s:]|author[\s:]|karaoke\s+by|lrc\s+by|edit\s+(by)?[\s:]|uploaded\s+(by)?[\s:]|editor[\s:]|provided\s+by|qq[\s:]|ig[\s:@]|instagram[\s:@]|tiktok[\s:@]|youtube[\s:@]|\[(ar|ti|al|by|au|length|re|ve):)/i;
            const timeTagRegex = /^(\[\d{2}:\d{2}(?:\.\d{2,3})?\])+/;

            const cleanedLines = lines.filter((l) => {
              const trimmed = l.trim();
              if (!trimmed) return true; // keep blank lines for spacing in plain lyrics
              const withoutTime = trimmed.replace(timeTagRegex, '').trim();
              if (!withoutTime && timeTagRegex.test(trimmed)) return false; // empty timestamp line
              if (junkRegex.test(trimmed) || junkRegex.test(withoutTime)) return false;
              if (/^by\b/i.test(withoutTime)) return false;
              return true;
            });
            lyricsText = cleanedLines.join('\n');
          }

          lyricsCache.set(cacheKey, { lyrics: lyricsText, isSynced });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ lyrics: lyricsText, isSynced }));
          return;
        } catch (lrcErr) {
          console.warn('[Metro Music API] Lyrics error:', lrcErr.message);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ lyrics: '', isSynced: false }));
          return;
        }
      }

      // 5. High-Speed Pre-warm endpoint: /api/prewarm?ids=...
      if (parsedUrl.pathname === '/api/prewarm') {
        const idsParam = parsedUrl.searchParams.get('ids') || '';
        const rawIds = idsParam.split(',').map((s) => s.trim().replace(/^yt_/, '')).filter(Boolean);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', prewarming: rawIds.length }));

        // Fire background resolution asynchronously
        setTimeout(() => {
          for (const videoId of rawIds.slice(0, 15)) {
            if (!streamUrlCache.has(videoId)) {
              resolveStreamUrl(videoId).catch(() => {});
            }
          }
        }, 10);
        return;
      }

      // 5b. Resolve direct audio stream URL: /api/resolve?id=... OR /api/resolve?q=...
      if (parsedUrl.pathname === '/api/resolve') {
        let id = parsedUrl.searchParams.get('id');
        const q = parsedUrl.searchParams.get('q');
        if (!id && q) {
          const normQ = q.trim().toLowerCase();
          if (queryToVideoIdCache.has(normQ)) {
            id = queryToVideoIdCache.get(normQ);
          } else {
            try {
              const yt = await getYTMusic();
              const searchRes = await yt.searchSongs(q.trim());
              if (searchRes && searchRes.length > 0 && searchRes[0].videoId) {
                id = searchRes[0].videoId;
                queryToVideoIdCache.set(normQ, id);
              }
            } catch (e) {
              console.warn('[Metro Music API] Query search error in resolve:', e.message);
            }
          }
        }

        if (!id) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Missing video id or query' }));
          return;
        }

        try {
          const streamUrl = await resolveStreamUrl(id);
          if (streamUrl) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ streamUrl }));
          } else {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'No audio format' }));
          }
          return;
        } catch (err) {
          console.error('[Metro Music API] Resolve error for ' + id + ':', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
          return;
        }
      }

      // 6. High-Speed Audio Stream Proxy endpoint: /api/stream?id=... OR /api/stream?q=...
      if (parsedUrl.pathname === '/api/stream') {
        let id = parsedUrl.searchParams.get('id');
        const q = parsedUrl.searchParams.get('q');
        if (!id && q) {
          const normQ = q.trim().toLowerCase();
          if (queryToVideoIdCache.has(normQ)) {
            id = queryToVideoIdCache.get(normQ);
          } else {
            try {
              const yt = await getYTMusic();
              const searchRes = await yt.searchSongs(q.trim());
              if (searchRes && searchRes.length > 0 && searchRes[0].videoId) {
                id = searchRes[0].videoId;
                queryToVideoIdCache.set(normQ, id);
              }
            } catch (e) {
              console.warn('[Metro Music API] Query search error in stream:', e.message);
            }
          }
        }

        if (!id) {
          res.writeHead(400, { 'Content-Type': 'text/plain' });
          res.end('Missing video id or search query');
          return;
        }

        try {
          const targetStreamUrl = await resolveStreamUrl(id);

          if (targetStreamUrl) {
            streamFromGoogleCdn(targetStreamUrl, req, res);
            return;
          } else {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('No playable audio stream format found');
            return;
          }
        } catch (err) {
          console.error('[Metro Music API] Stream extraction error for ' + id + ':', err.message);
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('Failed to extract audio stream: ' + err.message);
          return;
        }
      }

      // 7. Spotify Playlist Importer endpoint: /api/spotify-playlist?url=...
      if (parsedUrl.pathname === '/api/spotify-playlist') {
        const inputUrl = parsedUrl.searchParams.get('url') || parsedUrl.searchParams.get('id');
        if (!inputUrl) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Tautan atau ID playlist Spotify tidak ditemukan.' }));
          return;
        }

        // Extract playlist ID from URL or URI
        let playlistId = inputUrl.trim();
        const urlMatch = playlistId.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]+)/);
        if (urlMatch) playlistId = urlMatch[1];
        const uriMatch = playlistId.match(/spotify:playlist:([a-zA-Z0-9]+)/);
        if (uriMatch) playlistId = uriMatch[1];

        try {
          const https = require('https');
          const spotifyData = await new Promise((resolve, reject) => {
            https.get(`https://open.spotify.com/embed/playlist/${playlistId}`, {
              headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
            }, (sRes) => {
              let html = '';
              sRes.on('data', (chunk) => { html += chunk; });
              sRes.on('end', async () => {
                const idx = html.indexOf('__NEXT_DATA__');
                if (idx !== -1) {
                  try {
                    const start = html.indexOf('>', idx) + 1;
                    const end = html.indexOf('</script>', start);
                    const parsed = JSON.parse(html.substring(start, end));
                    const entity = parsed?.props?.pageProps?.state?.data?.entity;
                    if (entity) {
                      const cover =
                        entity.visualIdentity?.image?.[1]?.url ||
                        entity.visualIdentity?.image?.[0]?.url ||
                        entity.visualIdentity?.image?.[2]?.url ||
                        'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80';

                      const rawTracks = entity.trackList || [];
                      const tracks = [];
                      const batchSize = 6;
                      for (let i = 0; i < rawTracks.length; i += batchSize) {
                        const batch = rawTracks.slice(i, i + batchSize);
                        const resolvedBatch = await Promise.all(
                          batch.map(async (t, bIndex) => {
                            const index = i + bIndex;
                            const cleanTitle = (t.title || 'Lagu Spotify').replace(/\u00a0/g, ' ').trim();
                            const cleanArtist = (t.subtitle || 'Berbagai Artis').replace(/\u00a0/g, ' ').trim();
                            let genuineArtwork = null;
                            let genuineAlbum = '';
                            try {
                              const res = await resolveTrackArtwork(cleanTitle, cleanArtist, null, null);
                              if (res && res.artwork && !res.artwork.includes('unsplash.com')) {
                                genuineArtwork = res.artwork;
                              }
                              if (res && res.album) {
                                genuineAlbum = res.album;
                              }
                            } catch (e) {
                              // fallback
                            }

                            // If Deezer & iTunes didn't catch it, try Spotify oEmbed via track ID
                            if (!genuineArtwork) {
                              const trackUri = t.uri || '';
                              const trackId = trackUri.startsWith('spotify:track:') ? trackUri.split(':')[2] : null;
                              if (trackId) {
                                try {
                                  const spRes = await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/track/${trackId}`);
                                  if (spRes.ok) {
                                    const spJson = await spRes.json();
                                    if (spJson?.thumbnail_url) {
                                      genuineArtwork = spJson.thumbnail_url.replace('ab67616d00001e02', 'ab67616d0000b273');
                                    }
                                  }
                                } catch (e) {}
                              }
                            }

                            // Final artwork: MUST be genuine album artwork or dark vinyl texture. NEVER the playlist's profile picture!
                            const finalArtwork =
                              genuineArtwork ||
                              'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=600&q=80';

                            return {
                              id: `sp_${playlistId}_${index}`,
                              title: cleanTitle,
                              artist: cleanArtist,
                              album: genuineAlbum || cleanTitle,
                              artwork: finalArtwork,
                              duration: t.duration ? Math.round(t.duration / 1000) : 210,
                              url: `http://${host}/api/stream?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`)}`,
                              source: 'spotify_import',
                            };
                          })
                        );
                        tracks.push(...resolvedBatch);
                      }

                      // Pre-warm the first 2 tracks of imported playlist in memory cache
                      if (tracks.length > 0) {
                        setTimeout(async () => {
                          const topTracks = tracks.slice(0, 2);
                          for (const t of topTracks) {
                            const normQ = `${t.title} ${t.artist}`.trim().toLowerCase();
                            let vId = queryToVideoIdCache.get(normQ);
                            if (!vId) {
                              try {
                                const yt = await getYTMusic();
                                const sRes = await yt.searchSongs(`${t.title} ${t.artist}`);
                                if (sRes && sRes.length > 0 && sRes[0].videoId) {
                                  vId = sRes[0].videoId;
                                  queryToVideoIdCache.set(normQ, vId);
                                }
                              } catch {}
                            }
                            if (vId && !streamUrlCache.has(vId)) {
                              try {
                                const info = await ytdlClient.getInfo(vId);
                                const audioFormats = info.formats.filter((f) => f.hasAudio && !f.hasVideo);
                                const mp4Formats = audioFormats.filter((f) => f.container === 'mp4');
                                let bestAudio = mp4Formats.length > 0
                                  ? mp4Formats.sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0))[0]
                                  : audioFormats.sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0))[0];
                                if (bestAudio?.url) {
                                  streamUrlCache.set(vId, {
                                    url: bestAudio.url,
                                    expire: Date.now() + 4 * 60 * 60 * 1000,
                                  });
                                }
                              } catch {}
                            }
                          }
                        }, 100);
                      }

                      resolve({
                        name: entity.name || 'Playlist Spotify',
                        description: entity.subtitle || 'Diimpor dari Spotify',
                        coverArt: cover,
                        totalTracks: tracks.length,
                        tracks,
                      });
                      return;
                    }
                  } catch (e) {
                    console.error('[Metro Spotify API] JSON parse error:', e.message);
                  }
                }
                resolve(null);
              });
            }).on('error', reject);
          });

          if (spotifyData) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(spotifyData));
            return;
          } else {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Playlist Spotify tidak ditemukan atau bersifat privat.' }));
            return;
          }
        } catch (err) {
          console.error('[Metro Spotify API] Error:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Gagal mengimpor playlist Spotify: ' + err.message }));
          return;
        }
      }

      return parent(req, res, next);
    };
  },
};

module.exports = config;
