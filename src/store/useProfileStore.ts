import { useState, useEffect, useCallback } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { MMKVService, StorageKeys, initStorageAsync } from '../services/storage/mmkvStorage';
import { DatabaseService } from '../services/storage/database';
import { getOrSetSecureInstallDate, normalizeToFullDate } from '../services/security/securityService';
import { ShadowVaultService } from '../services/storage/shadowVaultService';
import { PlayerStats, Track } from '../types/music';

const DEFAULT_NAME = 'Guest';
const DEFAULT_BIO = 'Selamat datang';
const DEFAULT_BANNER = '#3A121E';
const AVATAR_FILE_NAME = 'vemodra_user_avatar.jpg';
const BANNER_FILE_NAME = 'vemodra_user_banner.jpg';

/**
 * Automatically set and freeze the first launch / download date permanently in MMKV & SQLite
 * with Cryptographic SHA-256 HMAC digital signature anti-tamper protection.
 */
const getOrSetInstallDate = (): string => {
  return getOrSetSecureInstallDate();
};

export interface ProfileStoreState {
  displayName: string; // Username
  bio: string;
  bannerColor: string;
  bannerImageUri: string | null;
  memberSince: string;
  photoUri: string | null;
  stats: PlayerStats;
  profileSongs: Track[];
  settings: {
    gaplessPlayback: boolean;
    audioCaching: boolean;
    themeMode: 'dark' | 'light';
    language: 'id' | 'en';
  };
  isLoading: boolean;
  updateProfile: (data: {
    displayName?: string;
    bio?: string;
    bannerColor?: string;
  }) => void;
  updateDisplayName: (name: string) => void;
  pickAndSaveProfilePhoto: () => Promise<boolean>;
  removeProfilePhoto: () => Promise<void>;
  pickAndSaveBannerImage: () => Promise<boolean>;
  removeBannerImage: () => Promise<void>;
  updateSetting: <K extends 'gaplessPlayback' | 'audioCaching' | 'themeMode' | 'language'>(
    key: K,
    value: ProfileStoreState['settings'][K]
  ) => void;
  refreshStats: () => Promise<void>;
  refreshProfileSongs: () => Promise<void>;
}

// Global state holders for synchronized reactivity across screens
let globalDisplayName = MMKVService.getString(StorageKeys.USER_DISPLAY_NAME, DEFAULT_NAME);
if (globalDisplayName === 'Touch') {
  globalDisplayName = 'Guest';
  MMKVService.setString(StorageKeys.USER_DISPLAY_NAME, 'Guest');
}
let globalBio = MMKVService.getString(StorageKeys.USER_BIO, DEFAULT_BIO);
let globalBannerColor = MMKVService.getString(StorageKeys.USER_BANNER_COLOR, DEFAULT_BANNER);
if (globalBannerColor === '#F472B6' || globalBannerColor === '#1D232A') {
  globalBannerColor = DEFAULT_BANNER;
  MMKVService.setString(StorageKeys.USER_BANNER_COLOR, DEFAULT_BANNER);
}
let globalBannerImageUri = MMKVService.getString(StorageKeys.USER_BANNER_IMAGE, '');
let globalMemberSince = MMKVService.getString(StorageKeys.USER_MEMBER_SINCE, '');
let globalPhotoUri = MMKVService.getString(StorageKeys.USER_PHOTO_URI, '');
let globalStats: PlayerStats = { likedCount: 0, playlistCount: 0, playedHistoryCount: 0 };
let globalProfileSongs: Track[] = (MMKVService.getObject<Track[]>('profile_songs_list', []) || []).slice(0, 10);
let globalSettings = {
  gaplessPlayback: MMKVService.getBoolean('setting_gapless', true),
  audioCaching: MMKVService.getBoolean('setting_caching', true),
  themeMode: 'dark' as 'dark' | 'light',
  language: (MMKVService.getString(StorageKeys.LANGUAGE, 'id') as 'id' | 'en') || 'id',
};
// Always enforce pure dark obsidian theme (Mode warna removed per user design)
MMKVService.setString(StorageKeys.THEME_MODE, 'dark');
const listeners = new Set<() => void>();

const notifyListeners = () => {
  listeners.forEach((listener) => listener());
};

/**
 * Multi-tier atomic profile hydration:
 * 1. AsyncStorage -> memoryStore
 * 2. SQLite user_profile table -> global state
 * 3. Shadow Vault file -> recovery if needed
 * 4. FileSystem avatar & banner images
 */
let initProfilePromise: Promise<void> | null = null;

export const initProfileStore = async () => {
  if (initProfilePromise) return initProfilePromise;
  initProfilePromise = (async () => {
  try {
    // 1. Ensure AsyncStorage is read into MMKV memoryStore
    await initStorageAsync();

    // 2. Hydrate from SQLite user_profile table
    const sqlProfile = await DatabaseService.getUserProfile();
    if (sqlProfile && (sqlProfile.displayName !== 'Guest' || sqlProfile.bio || sqlProfile.photoUri || sqlProfile.bannerImageUri)) {
      globalDisplayName = sqlProfile.displayName;
      globalBio = sqlProfile.bio;
      globalBannerColor = sqlProfile.bannerColor;
      globalBannerImageUri = sqlProfile.bannerImageUri || '';
      globalPhotoUri = sqlProfile.photoUri || '';
      if (
        sqlProfile.memberSince &&
        sqlProfile.memberSince !== 'Jan 29, 2025'
      ) {
        globalMemberSince = normalizeToFullDate(sqlProfile.memberSince);
      }
      MMKVService.setString(StorageKeys.USER_DISPLAY_NAME, sqlProfile.displayName);
      MMKVService.setString(StorageKeys.USER_BIO, sqlProfile.bio);
      MMKVService.setString(StorageKeys.USER_BANNER_COLOR, sqlProfile.bannerColor);
      if (sqlProfile.bannerImageUri) MMKVService.setString(StorageKeys.USER_BANNER_IMAGE, sqlProfile.bannerImageUri);
      if (sqlProfile.photoUri) MMKVService.setString(StorageKeys.USER_PHOTO_URI, sqlProfile.photoUri);
    }

    // 3. Fallback to persistent shadow vault file
    await ShadowVaultService.restoreShadowVaultIfEmpty();

    // 4. Recover avatar & banner files if present in FileSystem.documentDirectory
    if (FileSystem.documentDirectory) {
      const avatarPath = `${FileSystem.documentDirectory}${AVATAR_FILE_NAME}`;
      const avatarInfo = await FileSystem.getInfoAsync(avatarPath);
      if (avatarInfo.exists && !globalPhotoUri) {
        globalPhotoUri = `${avatarPath}?t=${Date.now()}`;
        MMKVService.setString(StorageKeys.USER_PHOTO_URI, globalPhotoUri);
      }
      const bannerPath = `${FileSystem.documentDirectory}${BANNER_FILE_NAME}`;
      const bannerInfo = await FileSystem.getInfoAsync(bannerPath);
      if (bannerInfo.exists && !globalBannerImageUri) {
        globalBannerImageUri = `${bannerPath}?t=${Date.now()}`;
        MMKVService.setString(StorageKeys.USER_BANNER_IMAGE, globalBannerImageUri);
      }
    }

    // 5. Final sync of global variables
    globalDisplayName = MMKVService.getString(StorageKeys.USER_DISPLAY_NAME, globalDisplayName || DEFAULT_NAME);
    globalBio = MMKVService.getString(StorageKeys.USER_BIO, globalBio || DEFAULT_BIO);
    globalBannerColor = MMKVService.getString(StorageKeys.USER_BANNER_COLOR, globalBannerColor || DEFAULT_BANNER);
    globalBannerImageUri = MMKVService.getString(StorageKeys.USER_BANNER_IMAGE, globalBannerImageUri || '');
    globalPhotoUri = MMKVService.getString(StorageKeys.USER_PHOTO_URI, globalPhotoUri || '');
    globalMemberSince = MMKVService.getString(StorageKeys.USER_MEMBER_SINCE, globalMemberSince);
    if (!globalMemberSince) {
      globalMemberSince = getOrSetInstallDate();
    }
    globalProfileSongs = (MMKVService.getObject<Track[]>('profile_songs_list', []) || []).slice(0, 10);

    notifyListeners();
  } catch (err) {
    console.warn('[initProfileStore] error:', err);
  }
  })();
  return initProfilePromise;
};

// Auto-run on module load
initProfileStore().catch(() => {});

export const useProfileStore = (): ProfileStoreState => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const rerender = () => setTick((t) => t + 1);
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const stats = await DatabaseService.getStats();
      globalStats = stats;
      notifyListeners();
    } catch (err) {
      console.warn('Failed to refresh stats:', err);
    }
  }, []);

  const refreshProfileSongs = useCallback(async () => {
    try {
      const songs = await DatabaseService.getProfileSongs();
      const nextSongs = (songs || []).slice(0, 10);
      const prevIds = globalProfileSongs.map((s) => s.id).join('|');
      const nextIds = nextSongs.map((s) => s.id).join('|');
      if (prevIds !== nextIds || globalProfileSongs.length !== nextSongs.length) {
        globalProfileSongs = nextSongs;
        notifyListeners();
      }
      ShadowVaultService.saveShadowVaultSnapshot();
    } catch (err) {
      console.warn('Failed to refresh profile songs:', err);
    }
  }, []);

  useEffect(() => {
    initProfileStore();
    refreshStats();
    refreshProfileSongs();
  }, [refreshStats, refreshProfileSongs]);

  const updateProfile = useCallback(
    (data: {
      displayName?: string;
      bio?: string;
      bannerColor?: string;
    }) => {
      if (data.displayName !== undefined) {
        const trimmed = data.displayName.trim() || DEFAULT_NAME;
        globalDisplayName = trimmed;
        MMKVService.setString(StorageKeys.USER_DISPLAY_NAME, trimmed);
      }
      if (data.bio !== undefined) {
        globalBio = data.bio;
        MMKVService.setString(StorageKeys.USER_BIO, data.bio);
      }
      if (data.bannerColor !== undefined) {
        globalBannerColor = data.bannerColor;
        MMKVService.setString(StorageKeys.USER_BANNER_COLOR, data.bannerColor);
      }
      notifyListeners();
      DatabaseService.saveUserProfile({
        displayName: globalDisplayName,
        bio: globalBio,
        bannerColor: globalBannerColor,
        bannerImageUri: globalBannerImageUri,
        photoUri: globalPhotoUri,
        memberSince: globalMemberSince,
      });
      ShadowVaultService.saveShadowVaultSnapshot();
    },
    []
  );

  const updateDisplayName = useCallback((name: string) => {
    const trimmed = name.trim() || DEFAULT_NAME;
    globalDisplayName = trimmed;
    MMKVService.setString(StorageKeys.USER_DISPLAY_NAME, trimmed);
    notifyListeners();
    DatabaseService.saveUserProfile({
      displayName: trimmed,
      bio: globalBio,
      bannerColor: globalBannerColor,
      bannerImageUri: globalBannerImageUri,
      photoUri: globalPhotoUri,
      memberSince: globalMemberSince,
    });
    ShadowVaultService.saveShadowVaultSnapshot();
  }, []);

  /**
   * Pick photo from device gallery with 1:1 square crop
   * and save permanently to FileSystem.documentDirectory
   */
  const pickAndSaveProfilePhoto = useCallback(async (): Promise<boolean> => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        alert('Izin galeri dibutuhkan untuk mengganti foto profil.');
        return false;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1], // Strict 1:1 square ratio for avatar
        quality: 0.85,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return false;
      }

      const sourceUri = result.assets[0].uri;
      const targetPath = `${FileSystem.documentDirectory}${AVATAR_FILE_NAME}`;

      // Permanently copy to documentDirectory to survive Android cache cleaning
      await FileSystem.copyAsync({
        from: sourceUri,
        to: targetPath,
      });

      const permanentUri = `${targetPath}?t=${Date.now()}`;
      globalPhotoUri = permanentUri;
      MMKVService.setString(StorageKeys.USER_PHOTO_URI, permanentUri);
      notifyListeners();
      DatabaseService.saveUserProfile({
        displayName: globalDisplayName,
        bio: globalBio,
        bannerColor: globalBannerColor,
        bannerImageUri: globalBannerImageUri,
        photoUri: permanentUri,
        memberSince: globalMemberSince,
      });
      ShadowVaultService.saveShadowVaultSnapshot();
      return true;
    } catch (error) {
      console.error('Failed to save profile photo:', error);
      return false;
    }
  }, []);

  const removeProfilePhoto = useCallback(async () => {
    try {
      const targetPath = `${FileSystem.documentDirectory}${AVATAR_FILE_NAME}`;
      const fileInfo = await FileSystem.getInfoAsync(targetPath);
      if (fileInfo.exists) {
        await FileSystem.deleteAsync(targetPath, { idempotent: true });
      }
      globalPhotoUri = '';
      MMKVService.delete(StorageKeys.USER_PHOTO_URI);
      notifyListeners();
      DatabaseService.saveUserProfile({
        displayName: globalDisplayName,
        bio: globalBio,
        bannerColor: globalBannerColor,
        bannerImageUri: globalBannerImageUri,
        photoUri: '',
        memberSince: globalMemberSince,
      });
      ShadowVaultService.saveShadowVaultSnapshot();
    } catch (error) {
      console.error('Failed to remove photo:', error);
    }
  }, []);

  /**
   * Pick banner image from device gallery
   * and save permanently to FileSystem.documentDirectory
   */
  const pickAndSaveBannerImage = useCallback(async (): Promise<boolean> => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        alert('Izin galeri dibutuhkan untuk memilih gambar banner.');
        return false;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9], // 16:9 Landscape aspect ratio
        quality: 0.85,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return false;
      }

      const sourceUri = result.assets[0].uri;
      const targetPath = `${FileSystem.documentDirectory}${BANNER_FILE_NAME}`;

      await FileSystem.copyAsync({
        from: sourceUri,
        to: targetPath,
      });

      const permanentUri = `${targetPath}?t=${Date.now()}`;
      globalBannerImageUri = permanentUri;
      MMKVService.setString(StorageKeys.USER_BANNER_IMAGE, permanentUri);
      notifyListeners();
      DatabaseService.saveUserProfile({
        displayName: globalDisplayName,
        bio: globalBio,
        bannerColor: globalBannerColor,
        bannerImageUri: permanentUri,
        photoUri: globalPhotoUri,
        memberSince: globalMemberSince,
      });
      ShadowVaultService.saveShadowVaultSnapshot();
      return true;
    } catch (error) {
      console.error('Failed to save banner image:', error);
      return false;
    }
  }, []);

  const removeBannerImage = useCallback(async () => {
    try {
      const targetPath = `${FileSystem.documentDirectory}${BANNER_FILE_NAME}`;
      const fileInfo = await FileSystem.getInfoAsync(targetPath);
      if (fileInfo.exists) {
        await FileSystem.deleteAsync(targetPath, { idempotent: true });
      }
      globalBannerImageUri = '';
      MMKVService.delete(StorageKeys.USER_BANNER_IMAGE);
      notifyListeners();
      DatabaseService.saveUserProfile({
        displayName: globalDisplayName,
        bio: globalBio,
        bannerColor: globalBannerColor,
        bannerImageUri: '',
        photoUri: globalPhotoUri,
        memberSince: globalMemberSince,
      });
      ShadowVaultService.saveShadowVaultSnapshot();
    } catch (error) {
      console.error('Failed to remove banner image:', error);
    }
  }, []);

  const updateSetting = useCallback(
    <K extends 'gaplessPlayback' | 'audioCaching' | 'themeMode' | 'language'>(
      key: K,
      value: ProfileStoreState['settings'][K]
    ) => {
      globalSettings = { ...globalSettings, [key]: value };
      if (typeof value === 'boolean') {
        MMKVService.setBoolean(`setting_${key}`, value);
      } else if (typeof value === 'string') {
        if (key === 'themeMode') MMKVService.setString(StorageKeys.THEME_MODE, value);
        else if (key === 'language') MMKVService.setString(StorageKeys.LANGUAGE, value);
      }
      notifyListeners();
    },
    []
  );

  return {
    displayName: globalDisplayName,
    bio: globalBio,
    bannerColor: globalBannerColor,
    bannerImageUri: globalBannerImageUri ? globalBannerImageUri : null,
    memberSince: globalMemberSince,
    photoUri: globalPhotoUri ? globalPhotoUri : null,
    stats: globalStats,
    profileSongs: globalProfileSongs,
    settings: globalSettings,
    isLoading: false,
    updateProfile,
    updateDisplayName,
    pickAndSaveProfilePhoto,
    removeProfilePhoto,
    pickAndSaveBannerImage,
    removeBannerImage,
    updateSetting,
    refreshStats,
    refreshProfileSongs,
  };
};
