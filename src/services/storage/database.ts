import * as SQLite from 'expo-sqlite';
import * as FileSystem from 'expo-file-system/legacy';
import { Track, Playlist, PlayerStats } from '../../types/music';
import { MMKVService } from './mmkvStorage';

export const MAX_PROFILE_SONGS = 10;

const DB_NAME = 'vemodra_local.db';

export const normalizeStoredUrl = (url?: string | null): string => {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('file://')) return url;
  // Old versions stored server-side stream URLs. On-device playback resolves
  // from the track id instead, so those legacy URLs are intentionally dropped.
  if (url.includes('/api/stream')) return '';
  return url;
};

let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export const getDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (dbInstance) return dbInstance;
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await initDatabase(db);
      dbInstance = db;
      return db;
    })();
  }
  return dbPromise;
};

const initDatabase = async (db: SQLite.SQLiteDatabase): Promise<void> => {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS liked_songs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      artwork TEXT,
      url TEXT NOT NULL,
      duration INTEGER NOT NULL,
      source TEXT DEFAULT 'stream',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      cover_uri TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS playlist_tracks (
      playlist_id TEXT NOT NULL,
      track_id TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      artwork TEXT,
      url TEXT NOT NULL,
      duration INTEGER NOT NULL,
      source TEXT DEFAULT 'stream',
      position INTEGER NOT NULL,
      added_at INTEGER NOT NULL,
      PRIMARY KEY (playlist_id, track_id),
      FOREIGN KEY (playlist_id) REFERENCES playlists (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS playback_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      track_id TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      artwork TEXT,
      url TEXT NOT NULL,
      duration INTEGER NOT NULL,
      source TEXT DEFAULT 'stream',
      played_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS offline_songs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      artwork TEXT,
      url TEXT NOT NULL,
      local_uri TEXT,
      duration INTEGER NOT NULL,
      source TEXT DEFAULT 'offline',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profile_songs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      artwork TEXT,
      url TEXT NOT NULL,
      duration INTEGER NOT NULL,
      source TEXT DEFAULT 'stream',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_profile (
      id TEXT PRIMARY KEY DEFAULT 'current',
      display_name TEXT,
      bio TEXT,
      banner_color TEXT,
      banner_image_uri TEXT,
      photo_uri TEXT,
      member_since TEXT,
      updated_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_history_played_at ON playback_history (played_at DESC);
    CREATE INDEX IF NOT EXISTS idx_playlist_tracks_pos ON playlist_tracks (playlist_id, position ASC);
  `);

  // Self-healing database migration: drop legacy server-side stream URLs.
  // Playback now resolves audio on-device from the track id, so these old
  // `https://<server>/api/stream?...` values are useless and must not point at
  // a VPS anymore.
  try {
    await db.execAsync(`
      UPDATE playlist_tracks SET url = '' WHERE url LIKE '%/api/stream%';
      UPDATE liked_songs SET url = '' WHERE url LIKE '%/api/stream%';
      UPDATE profile_songs SET url = '' WHERE url LIKE '%/api/stream%';
      UPDATE playback_history SET url = '' WHERE url LIKE '%/api/stream%';
    `);
  } catch (migErr) {
    console.warn('[Database Migration] Legacy URL migration warning:', migErr);
  }
};

export const DatabaseService = {
  // LIKED SONGS
  async getLikedSongs(): Promise<Track[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<any>(
      'SELECT * FROM liked_songs ORDER BY created_at DESC'
    );
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      artist: r.artist,
      album: r.album || undefined,
      artwork: r.artwork || undefined,
      url: normalizeStoredUrl(r.url),
      duration: r.duration,
      source: r.source,
      addedAt: r.created_at,
    }));
  },

  async addLikedSong(track: Track): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT OR REPLACE INTO liked_songs (id, title, artist, album, artwork, url, duration, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        track.id,
        track.title,
        track.artist,
        track.album ?? null,
        track.artwork ?? null,
        track.url,
        track.duration,
        track.source ?? 'stream',
        Date.now(),
      ]
    );
  },

  async removeLikedSong(trackId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM liked_songs WHERE id = ?', [trackId]);
  },

  async clearLikedSongs(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM liked_songs');
  },

  async isSongLiked(trackId: string): Promise<boolean> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM liked_songs WHERE id = ?',
      [trackId]
    );
    return (row?.count ?? 0) > 0;
  },

  // USER PROFILE PERSISTENCE (Survives app restarts & clear cache)
  async getUserProfile(): Promise<{
    displayName: string;
    bio: string;
    bannerColor: string;
    bannerImageUri: string | null;
    photoUri: string | null;
    memberSince: string;
  } | null> {
    try {
      const db = await getDatabase();
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS user_profile (
          id TEXT PRIMARY KEY DEFAULT 'current',
          display_name TEXT,
          bio TEXT,
          banner_color TEXT,
          banner_image_uri TEXT,
          photo_uri TEXT,
          member_since TEXT,
          updated_at INTEGER
        );
      `);
      const row = await db.getFirstAsync<any>('SELECT * FROM user_profile WHERE id = ?', ['current']);
      if (!row) return null;
      return {
        displayName: row.display_name || 'Guest',
        bio: row.bio || '',
        bannerColor: row.banner_color || '#000000',
        bannerImageUri: row.banner_image_uri || null,
        photoUri: row.photo_uri || null,
        memberSince: row.member_since || '',
      };
    } catch (e) {
      console.warn('[DatabaseService] getUserProfile error:', e);
      return null;
    }
  },

  async saveUserProfile(profile: {
    displayName?: string;
    bio?: string;
    bannerColor?: string;
    bannerImageUri?: string | null;
    photoUri?: string | null;
    memberSince?: string;
  }): Promise<void> {
    try {
      const db = await getDatabase();
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS user_profile (
          id TEXT PRIMARY KEY DEFAULT 'current',
          display_name TEXT,
          bio TEXT,
          banner_color TEXT,
          banner_image_uri TEXT,
          photo_uri TEXT,
          member_since TEXT,
          updated_at INTEGER
        );
      `);
      const existing = await this.getUserProfile();
      let finalName = profile.displayName !== undefined ? profile.displayName : (existing?.displayName || 'Guest');
      if (finalName === 'Guest' && existing?.displayName && existing.displayName !== 'Guest') {
        finalName = existing.displayName;
      }
      let finalBio = profile.bio !== undefined ? profile.bio : (existing?.bio || '');
      if (!finalBio && existing?.bio) {
        finalBio = existing.bio;
      }
      let finalPhoto = profile.photoUri !== undefined ? profile.photoUri : (existing?.photoUri || null);
      if (!finalPhoto && existing?.photoUri) {
        finalPhoto = existing.photoUri;
      }
      let finalBannerImg = profile.bannerImageUri !== undefined ? profile.bannerImageUri : (existing?.bannerImageUri || null);
      if (!finalBannerImg && existing?.bannerImageUri) {
        finalBannerImg = existing.bannerImageUri;
      }
      let finalBannerColor = profile.bannerColor !== undefined ? profile.bannerColor : (existing?.bannerColor || '#000000');
      let finalMemberSince = profile.memberSince !== undefined ? profile.memberSince : (existing?.memberSince || '');
      if (!finalMemberSince && existing?.memberSince) {
        finalMemberSince = existing.memberSince;
      }

      await db.runAsync(
        `INSERT OR REPLACE INTO user_profile (id, display_name, bio, banner_color, banner_image_uri, photo_uri, member_since, updated_at)
         VALUES ('current', ?, ?, ?, ?, ?, ?, ?)`,
        [
          finalName,
          finalBio,
          finalBannerColor,
          finalBannerImg,
          finalPhoto,
          finalMemberSince,
          Date.now(),
        ]
      );
    } catch (e) {
      console.warn('[DatabaseService] saveUserProfile error:', e);
    }
  },

  // PROFILE SONGS (Tampilkan di Profil - Maksimal 10 Lagu)
  async getProfileSongs(): Promise<Track[]> {
    // 1. Check synchronous fast MMKV cache first
    const mmkvSongs = MMKVService.getObject<Track[]>('profile_songs_list', []) || [];
    const isInitialized = MMKVService.getBoolean('profile_songs_initialized', false);
    if ((Array.isArray(mmkvSongs) && mmkvSongs.length > 0) || isInitialized) {
      return (Array.isArray(mmkvSongs) ? mmkvSongs : []).slice(0, MAX_PROFILE_SONGS);
    }

    // 2. Fallback to SQLite
    try {
      const db = await getDatabase();
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS profile_songs (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          artist TEXT NOT NULL,
          album TEXT,
          artwork TEXT,
          url TEXT,
          duration INTEGER,
          source TEXT DEFAULT 'stream',
          created_at INTEGER NOT NULL
        );
      `);
      const rows = await db.getAllAsync<any>(
        'SELECT * FROM profile_songs ORDER BY created_at DESC LIMIT 10'
      );
      const mapped = rows.map((r) => ({
        id: r.id,
        title: r.title,
        artist: r.artist,
        album: r.album || undefined,
        artwork: r.artwork || undefined,
        url: normalizeStoredUrl(r.url),
        duration: r.duration || 0,
        source: r.source || 'stream',
        addedAt: r.created_at,
      }));
      if (mapped.length > 0) {
        MMKVService.setObject('profile_songs_list', mapped);
      }
      return mapped;
    } catch (err) {
      console.warn('[DatabaseService] getProfileSongs error:', err);
      return [];
    }
  },

  async getProfileSongsCount(): Promise<number> {
    const mmkvSongs = MMKVService.getObject<Track[]>('profile_songs_list', []) || [];
    if (Array.isArray(mmkvSongs) && mmkvSongs.length > 0) {
      return mmkvSongs.length;
    }
    try {
      const db = await getDatabase();
      const row = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM profile_songs'
      );
      return row?.count ?? 0;
    } catch {
      return 0;
    }
  },

  async addProfileSong(track: Track): Promise<{ success: boolean; message?: string }> {
    if (!track || !track.id) {
      return { success: false, message: 'Lagu tidak valid' };
    }

    const rawId = track.id.replace(/^yt_/, '');
    const altId = track.id.startsWith('yt_') ? rawId : `yt_${track.id}`;
    const cleanTitle = (track.title || '').toLowerCase().trim();
    const cleanArtist = (track.artist || '').toLowerCase().trim();

    // 1. Check MMKV list
    const mmkvSongs = MMKVService.getObject<Track[]>('profile_songs_list', []) || [];
    const alreadyExists = mmkvSongs.some(
      (s) =>
        s.id === track.id ||
        s.id === altId ||
        (cleanTitle &&
          cleanArtist &&
          s.title.toLowerCase().trim() === cleanTitle &&
          s.artist.toLowerCase().trim() === cleanArtist)
    );

    if (alreadyExists) {
      return { success: true };
    }

    // STRICT LIMIT: Maximum 10 songs allowed
    if (mmkvSongs.length >= MAX_PROFILE_SONGS) {
      return {
        success: false,
        message: 'Profil penuh! Maksimal 10 lagu. Hapus lagu lain terlebih dahulu.',
      };
    }

    // Save to MMKV immediately (newest first)
    const updatedMmkv = [track, ...mmkvSongs].slice(0, MAX_PROFILE_SONGS);
    MMKVService.setObject('profile_songs_list', updatedMmkv);
    MMKVService.setBoolean('profile_songs_initialized', true);

    // 2. Persist to SQLite
    try {
      const db = await getDatabase();
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS profile_songs (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          artist TEXT NOT NULL,
          album TEXT,
          artwork TEXT,
          url TEXT,
          duration INTEGER,
          source TEXT DEFAULT 'stream',
          created_at INTEGER NOT NULL
        );
      `);
      await db.runAsync(
        `INSERT OR REPLACE INTO profile_songs (id, title, artist, album, artwork, url, duration, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          track.id,
          track.title || 'Lagu Tanpa Judul',
          track.artist || 'Artis',
          track.album ?? null,
          track.artwork ?? null,
          track.url || '',
          track.duration || 0,
          track.source ?? 'stream',
          Date.now(),
        ]
      );
    } catch (err) {
      console.warn('[DatabaseService] addProfileSong sqlite error:', err);
    }

    return { success: true };
  },

  async removeProfileSong(trackId: string, title?: string, artist?: string): Promise<void> {
    if (!trackId) return;
    const rawId = trackId.replace(/^yt_/, '');
    const altId = trackId.startsWith('yt_') ? rawId : `yt_${trackId}`;
    const cleanTitle = (title || '').toLowerCase().trim();
    const cleanArtist = (artist || '').toLowerCase().trim();

    // 1. Remove from MMKV and mark initialized so empty list never falls back to old rows
    const mmkvSongs = MMKVService.getObject<Track[]>('profile_songs_list', []) || [];
    const filtered = mmkvSongs.filter((s) => {
      const sRawId = (s.id || '').replace(/^yt_/, '');
      if (s.id === trackId || s.id === altId || sRawId === rawId) return false;
      if (
        cleanTitle &&
        cleanArtist &&
        (s.title || '').toLowerCase().trim() === cleanTitle &&
        (s.artist || '').toLowerCase().trim() === cleanArtist
      ) {
        return false;
      }
      return true;
    });
    MMKVService.setObject('profile_songs_list', filtered);
    MMKVService.setBoolean('profile_songs_initialized', true);

    // 2. Remove from SQLite
    try {
      const db = await getDatabase();
      if (cleanTitle && cleanArtist) {
        await db.runAsync(
          `DELETE FROM profile_songs
           WHERE id = ? OR id = ? OR (LOWER(TRIM(title)) = ? AND LOWER(TRIM(artist)) = ?)`,
          [trackId, altId, cleanTitle, cleanArtist]
        );
      } else {
        await db.runAsync('DELETE FROM profile_songs WHERE id = ? OR id = ?', [trackId, altId]);
      }
    } catch (err) {
      console.warn('[DatabaseService] removeProfileSong sqlite error:', err);
    }
  },

  async clearProfileSongs(): Promise<void> {
    MMKVService.setObject('profile_songs_list', []);
    try {
      const db = await getDatabase();
      await db.runAsync('DELETE FROM profile_songs');
    } catch (err) {
      console.warn('[DatabaseService] clearProfileSongs error:', err);
    }
  },

  async isSongInProfile(trackId: string, title?: string, artist?: string): Promise<boolean> {
    if (!trackId) return false;
    const rawId = trackId.replace(/^yt_/, '');
    const altId = trackId.startsWith('yt_') ? rawId : `yt_${trackId}`;
    const cleanTitle = (title || '').toLowerCase().trim();
    const cleanArtist = (artist || '').toLowerCase().trim();

    // 1. Check MMKV first (instant)
    const mmkvSongs = MMKVService.getObject<Track[]>('profile_songs_list', []) || [];
    const foundInMmkv = mmkvSongs.some(
      (s) =>
        s.id === trackId ||
        s.id === altId ||
        (cleanTitle &&
          cleanArtist &&
          s.title.toLowerCase().trim() === cleanTitle &&
          s.artist.toLowerCase().trim() === cleanArtist)
    );
    if (foundInMmkv) return true;

    // 2. Check SQLite fallback
    try {
      const db = await getDatabase();
      if (title && artist) {
        const row = await db.getFirstAsync<{ count: number }>(
          `SELECT COUNT(*) as count FROM profile_songs 
           WHERE id = ? OR id = ? OR (LOWER(title) = LOWER(?) AND LOWER(artist) = LOWER(?))`,
          [trackId, altId, title.trim(), artist.trim()]
        );
        return (row?.count ?? 0) > 0;
      }
      const row = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM profile_songs WHERE id = ? OR id = ?',
        [trackId, altId]
      );
      return (row?.count ?? 0) > 0;
    } catch {
      return false;
    }
  },

  // OFFLINE SONGS
  async getOfflineSongs(): Promise<Track[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<any>(
      'SELECT * FROM offline_songs ORDER BY created_at DESC'
    );
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      artist: r.artist,
      album: r.album || undefined,
      artwork: r.artwork || undefined,
      url: r.local_uri || r.url,
      duration: r.duration,
      source: 'offline',
      addedAt: r.created_at,
    }));
  },

  async getOfflineSong(trackId: string): Promise<Track | null> {
    const db = await getDatabase();
    const r = await db.getFirstAsync<any>(
      'SELECT * FROM offline_songs WHERE id = ?',
      [trackId]
    );
    if (!r) return null;
    return {
      id: r.id,
      title: r.title,
      artist: r.artist,
      album: r.album || undefined,
      artwork: r.artwork || undefined,
      url: r.local_uri || r.url,
      duration: r.duration,
      source: 'offline',
      addedAt: r.created_at,
    };
  },

  async addOfflineSong(track: Track, localUri?: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT OR REPLACE INTO offline_songs (id, title, artist, album, artwork, url, local_uri, duration, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        track.id,
        track.title,
        track.artist,
        track.album ?? null,
        track.artwork ?? null,
        track.url,
        localUri || track.url,
        track.duration,
        'offline',
        Date.now(),
      ]
    );
  },

  async removeOfflineSong(trackId: string): Promise<void> {
    const db = await getDatabase();
    try {
      const row = await db.getFirstAsync<{ local_uri?: string }>(
        'SELECT local_uri FROM offline_songs WHERE id = ?',
        [trackId]
      );
      if (row?.local_uri && row.local_uri.startsWith('file://')) {
        await FileSystem.deleteAsync(row.local_uri, { idempotent: true });
      }
    } catch (e) {
      console.warn('Error deleting offline audio file:', e);
    }
    await db.runAsync('DELETE FROM offline_songs WHERE id = ?', [trackId]);
  },

  async clearOfflineSongs(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM offline_songs');
  },

  async isSongOffline(trackId: string): Promise<boolean> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM offline_songs WHERE id = ?',
      [trackId]
    );
    return (row?.count ?? 0) > 0;
  },

  // PLAYLISTS
  async getPlaylists(): Promise<Playlist[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<any>(`
      SELECT p.*, COUNT(pt.track_id) as trackCount
      FROM playlists p
      LEFT JOIN playlist_tracks pt ON p.id = pt.playlist_id
      GROUP BY p.id
      ORDER BY p.updated_at DESC
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || undefined,
      coverUri: r.cover_uri || undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      trackCount: r.trackCount || 0,
    }));
  },

  async createPlaylist(name: string, description = '', coverUri: string | null = null): Promise<Playlist> {
    const db = await getDatabase();
    const id = `pl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = Date.now();
    await db.runAsync(
      'INSERT INTO playlists (id, name, description, cover_uri, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, name, description, coverUri, now, now]
    );
    return {
      id,
      name,
      description,
      coverUri: coverUri || undefined,
      createdAt: now,
      updatedAt: now,
      trackCount: 0,
    };
  },

  async deletePlaylist(playlistId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM playlist_tracks WHERE playlist_id = ?', [playlistId]);
    await db.runAsync('DELETE FROM playlists WHERE id = ?', [playlistId]);
  },

  async updatePlaylist(playlistId: string, name: string, description = ''): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE playlists SET name = ?, description = ?, updated_at = ? WHERE id = ?',
      [name, description, Date.now(), playlistId]
    );
  },

  async updatePlaylistCover(playlistId: string, coverUri: string | null): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'UPDATE playlists SET cover_uri = ?, updated_at = ? WHERE id = ?',
      [coverUri, Date.now(), playlistId]
    );
  },

  async getPlaylistTracks(playlistId: string): Promise<Track[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<any>(
      'SELECT * FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC, added_at DESC',
      [playlistId]
    );
    return rows.map((r) => ({
      id: r.track_id,
      title: r.title,
      artist: r.artist,
      album: r.album || undefined,
      artwork: r.artwork || undefined,
      url: normalizeStoredUrl(r.url),
      duration: r.duration,
      source: r.source,
      addedAt: r.added_at,
    }));
  },

  async addTrackToPlaylist(playlistId: string, track: Track): Promise<void> {
    const db = await getDatabase();
    const countRow = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM playlist_tracks WHERE playlist_id = ?',
      [playlistId]
    );
    const nextPos = (countRow?.count ?? 0) + 1;
    const now = Date.now();

    await db.runAsync(
      `INSERT OR REPLACE INTO playlist_tracks 
       (playlist_id, track_id, title, artist, album, artwork, url, duration, source, position, added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        playlistId,
        track.id,
        track.title,
        track.artist,
        track.album ?? null,
        track.artwork ?? null,
        track.url,
        track.duration,
        track.source ?? 'stream',
        nextPos,
        now,
      ]
    );

    await db.runAsync('UPDATE playlists SET updated_at = ? WHERE id = ?', [now, playlistId]);
  },

  async removeTrackFromPlaylist(playlistId: string, trackId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      'DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
      [playlistId, trackId]
    );
    await db.runAsync('UPDATE playlists SET updated_at = ? WHERE id = ?', [Date.now(), playlistId]);
  },

  async updatePlaylistTrackArtwork(playlistId: string, trackId: string, artwork: string, album?: string): Promise<void> {
    const db = await getDatabase();
    if (album) {
      await db.runAsync(
        'UPDATE playlist_tracks SET artwork = ?, album = ? WHERE playlist_id = ? AND track_id = ?',
        [artwork, album, playlistId, trackId]
      );
    } else {
      await db.runAsync(
        'UPDATE playlist_tracks SET artwork = ? WHERE playlist_id = ? AND track_id = ?',
        [artwork, playlistId, trackId]
      );
    }
  },

  // PLAYBACK HISTORY
  async recordHistory(track: Track): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO playback_history (track_id, title, artist, album, artwork, url, duration, source, played_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        track.id,
        track.title,
        track.artist,
        track.album ?? null,
        track.artwork ?? null,
        track.url,
        track.duration,
        track.source ?? 'stream',
        Date.now(),
      ]
    );

    // Keep history capped at 150 items to conserve storage
    await db.runAsync(`
      DELETE FROM playback_history 
      WHERE id NOT IN (SELECT id FROM playback_history ORDER BY played_at DESC LIMIT 150)
    `);
  },

  async getPlaybackHistory(limit = 20): Promise<Track[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<any>(
      'SELECT * FROM playback_history ORDER BY played_at DESC LIMIT ?',
      [limit]
    );
    // Deduplicate consecutive tracks if needed
    return rows.map((r) => ({
      id: `${r.track_id}_${r.id}`,
      title: r.title,
      artist: r.artist,
      album: r.album || undefined,
      artwork: r.artwork || undefined,
      url: normalizeStoredUrl(r.url),
      duration: r.duration,
      source: r.source,
      addedAt: r.played_at,
    }));
  },

  async clearHistory(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM playback_history');
  },

  // LOCAL STATS
  async getStats(): Promise<PlayerStats> {
    const db = await getDatabase();
    const liked = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM liked_songs');
    const pl = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM playlists');
    const history = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM playback_history');

    return {
      likedCount: liked?.count ?? 0,
      playlistCount: pl?.count ?? 0,
      playedHistoryCount: history?.count ?? 0,
    };
  },
};
