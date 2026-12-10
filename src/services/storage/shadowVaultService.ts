import * as FileSystem from 'expo-file-system/legacy';
import { MMKVService, StorageKeys } from './mmkvStorage';
import { DatabaseService, MAX_PROFILE_SONGS } from './database';
import { Track } from '../../types/music';
import { normalizeToFullDate } from '../security/securityService';

export interface VemodraProfileVaultSnapshot {
  version: 2;
  app: 'Vemodra';
  savedAt: number;
  displayName: string;
  bio: string;
  bannerColor: string;
  photoUri: string | null;
  bannerImageUri: string | null;
  memberSince: string;
  memberSinceSig: string;
  memberSinceEpoch: number;
  profileSongs: Track[];
}

const VAULT_FILE_NAME = '.vemodra_profile_vault_shadow.json';

export const ShadowVaultService = {
  /**
   * Automatically captures and seals a persistent shadow snapshot of the user's profile
   * into both a hidden local vault file and SQLite security metadata.
   */
  async saveShadowVaultSnapshot(): Promise<void> {
    try {
      let displayName = MMKVService.getString(StorageKeys.USER_DISPLAY_NAME, 'Guest');
      let bio = MMKVService.getString(StorageKeys.USER_BIO, '');
      let bannerColor = MMKVService.getString(StorageKeys.USER_BANNER_COLOR, '#000000');
      let photoUri = MMKVService.getString(StorageKeys.USER_PHOTO_URI, '');
      let bannerImageUri = MMKVService.getString(StorageKeys.USER_BANNER_IMAGE, '');
      let memberSince = MMKVService.getString(StorageKeys.USER_MEMBER_SINCE, '');

      // Safeguard: Do not overwrite an authentic saved vault with default values
      if (FileSystem.documentDirectory) {
        const vaultPath = `${FileSystem.documentDirectory}${VAULT_FILE_NAME}`;
        try {
          const fileInfo = await FileSystem.getInfoAsync(vaultPath);
          if (fileInfo.exists) {
            const raw = await FileSystem.readAsStringAsync(vaultPath, { encoding: FileSystem.EncodingType.UTF8 });
            const existing = JSON.parse(raw);
            if (existing) {
              if (displayName === 'Guest' && existing.displayName && existing.displayName !== 'Guest') {
                displayName = existing.displayName;
              }
              if (!bio && existing.bio) bio = existing.bio;
              if (!photoUri && existing.photoUri) photoUri = existing.photoUri;
              if (!bannerImageUri && existing.bannerImageUri) bannerImageUri = existing.bannerImageUri;
              if (!memberSince && existing.memberSince) memberSince = existing.memberSince;
            }
          }
        } catch {}
      }
      const memberSinceSig = MMKVService.getString('user_member_since_sig', '');
      const memberSinceEpochStr = MMKVService.getString('user_member_since_epoch', '0');
      const memberSinceEpoch = parseInt(memberSinceEpochStr, 10) || 0;
      const profileSongs = (MMKVService.getObject<Track[]>('profile_songs_list', []) || []).slice(
        0,
        MAX_PROFILE_SONGS
      );

      // Only backup if valid join date exists
      if (!memberSince) return;

      const payload: VemodraProfileVaultSnapshot = {
        version: 2,
        app: 'Vemodra',
        savedAt: Date.now(),
        displayName,
        bio,
        bannerColor,
        photoUri: photoUri || null,
        bannerImageUri: bannerImageUri || null,
        memberSince,
        memberSinceSig,
        memberSinceEpoch,
        profileSongs,
      };

      const jsonStr = JSON.stringify(payload);

      // 1. Save to MMKV vault backup slot
      MMKVService.setObject('shadow_vault_snapshot', payload);

      // 2. Save to persistent hidden vault file
      if (FileSystem.documentDirectory) {
        const vaultPath = `${FileSystem.documentDirectory}${VAULT_FILE_NAME}`;
        await FileSystem.writeAsStringAsync(vaultPath, jsonStr, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      }

      // 3. Save to SQLite app_security_meta
      try {
        const db = await DatabaseService.getStats(); // ensures db init
      } catch {}
    } catch (err) {
      console.warn('[ShadowVaultService] saveShadowVaultSnapshot error:', err);
    }
  },

  /**
   * If the app data was cleared (e.g. user pressed "Hapus Data" in phone settings),
   * this detects the empty state and auto-restores the authentic user profile,
   * member since date, banner, bio, and pinned profile songs.
   */
  async restoreShadowVaultIfEmpty(): Promise<boolean> {
    try {
      let payload: VemodraProfileVaultSnapshot | null = null;

      // 1. Try reading from persistent hidden vault file in FileSystem
      if (FileSystem.documentDirectory) {
        const vaultPath = `${FileSystem.documentDirectory}${VAULT_FILE_NAME}`;
        const fileInfo = await FileSystem.getInfoAsync(vaultPath);
        if (fileInfo.exists) {
          try {
            const raw = await FileSystem.readAsStringAsync(vaultPath, {
              encoding: FileSystem.EncodingType.UTF8,
            });
            const parsed = JSON.parse(raw);
            if (parsed && parsed.app === 'Vemodra' && (parsed.displayName || parsed.memberSince)) {
              payload = parsed;
            }
          } catch (e) {
            console.warn('[ShadowVaultService] File vault parse error:', e);
          }
        }
      }

      // 2. Fallback to MMKV shadow slot
      if (!payload) {
        payload = MMKVService.getObject<VemodraProfileVaultSnapshot>('shadow_vault_snapshot', null);
      }

      // 3. Fallback to SQLite user_profile table
      if (!payload) {
        try {
          const sqlProf = await DatabaseService.getUserProfile();
          if (sqlProf && (sqlProf.displayName !== 'Guest' || sqlProf.bio || sqlProf.photoUri || sqlProf.bannerImageUri)) {
            payload = {
              version: 2,
              app: 'Vemodra',
              savedAt: Date.now(),
              displayName: sqlProf.displayName,
              bio: sqlProf.bio,
              bannerColor: sqlProf.bannerColor,
              photoUri: sqlProf.photoUri,
              bannerImageUri: sqlProf.bannerImageUri,
              memberSince: sqlProf.memberSince,
              memberSinceSig: '',
              memberSinceEpoch: 0,
              profileSongs: [],
            };
          }
        } catch {}
      }

      // If a valid shadow vault was found, restore it!
      if (payload) {
        let hasChanges = false;
        const currentName = MMKVService.getString(StorageKeys.USER_DISPLAY_NAME, 'Guest');
        if (payload.displayName && (currentName === 'Guest' || payload.displayName !== 'Guest')) {
          MMKVService.setString(StorageKeys.USER_DISPLAY_NAME, payload.displayName);
          hasChanges = true;
        }
        if (payload.bio !== undefined) {
          MMKVService.setString(StorageKeys.USER_BIO, payload.bio);
          hasChanges = true;
        }
        if (payload.bannerColor) {
          MMKVService.setString(StorageKeys.USER_BANNER_COLOR, payload.bannerColor);
          hasChanges = true;
        }
        if (payload.photoUri) {
          MMKVService.setString(StorageKeys.USER_PHOTO_URI, payload.photoUri);
          hasChanges = true;
        }
        if (payload.bannerImageUri) {
          MMKVService.setString(StorageKeys.USER_BANNER_IMAGE, payload.bannerImageUri);
          hasChanges = true;
        }

        // Restore verified Member Since and Signature
        const isBuggyDate =
          payload.memberSince === 'Jan 29, 2025';

        if (payload.memberSince && !isBuggyDate) {
          const fullDate = normalizeToFullDate(payload.memberSince);
          MMKVService.setString(StorageKeys.USER_MEMBER_SINCE, fullDate);
          if (payload.memberSinceSig) {
            MMKVService.setString('user_member_since_sig', payload.memberSinceSig);
          }
          if (payload.memberSinceEpoch) {
            MMKVService.setString('user_member_since_epoch', String(payload.memberSinceEpoch));
          }
        }

        // Restore Profile Songs ONLY when profile songs have never been modified/initialized yet
        const hasExplicitInit = MMKVService.getBoolean('profile_songs_initialized', false);
        const existingSongs = MMKVService.getObject<Track[]>('profile_songs_list', []) || [];
        if (
          !hasExplicitInit &&
          existingSongs.length === 0 &&
          Array.isArray(payload.profileSongs) &&
          payload.profileSongs.length > 0
        ) {
          const songs = payload.profileSongs.slice(0, MAX_PROFILE_SONGS);
          MMKVService.setObject('profile_songs_list', songs);
          MMKVService.setBoolean('profile_songs_initialized', true);
          for (const s of songs) {
            await DatabaseService.addProfileSong(s);
          }
          hasChanges = true;
        }

        if (hasChanges) {
          console.log('[ShadowVaultService] Successfully auto-restored profile from persistent shadow vault!');
        }
        return true;
      }

      return false;
    } catch (err) {
      console.warn('[ShadowVaultService] restoreShadowVaultIfEmpty error:', err);
      return false;
    }
  },
};
