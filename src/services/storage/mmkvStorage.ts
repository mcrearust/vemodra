// 100% Safe storage adapter for Expo Go and Standalone builds
import AsyncStorage from '@react-native-async-storage/async-storage';

const memoryStore = new Map<string, any>();
let mmkvInstance: any = null;

// Only initialize MMKV if the native C++ JSI module actually exists on the device
if (typeof (global as any)?.mmkvCreateStore === 'function') {
  try {
    const { MMKV } = require('react-native-mmkv');
    mmkvInstance = new MMKV({ id: 'vemodra-storage' });
  } catch {
    mmkvInstance = null;
  }
}

// Auto-hydrate memory store from persistent AsyncStorage on startup
export const initStorageAsync = async () => {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const mmkvKeys = keys.filter((k) => k.startsWith('mmkv_'));
    if (mmkvKeys.length > 0) {
      const pairs = await AsyncStorage.multiGet(mmkvKeys);
      for (const [k, v] of pairs) {
        if (v !== null && v !== undefined) {
          const rawKey = k.replace(/^mmkv_/, '');
          memoryStore.set(rawKey, v);
        }
      }
    }
  } catch (e) {
    console.warn('[MMKVService] initStorageAsync error:', e);
  }
};
initStorageAsync().catch(() => {});

export const StorageKeys = {
  USER_DISPLAY_NAME: 'user_display_name',
  USER_HANDLE: 'user_handle',
  USER_STATUS: 'user_status',
  USER_BIO: 'user_bio',
  USER_BANNER_COLOR: 'user_banner_color',
  USER_BANNER_IMAGE: 'user_banner_image',
  USER_MEMBER_SINCE: 'user_member_since',
  USER_PHOTO_URI: 'user_photo_uri',
  USER_SETTINGS: 'user_settings',
  THEME_MODE: 'theme_mode',
  LANGUAGE: 'app_language',
  LAST_PLAYED_TRACK: 'last_played_track',
  LAST_PLAYED_POSITION: 'last_played_position',
  SEARCH_HISTORY: 'search_history',
  REPEAT_MODE: 'repeat_mode',
  SHUFFLE_MODE: 'shuffle_mode',
  VOLUME: 'player_volume',
};

export const MMKVService = {
  setString: (key: string, value: string) => {
    if (mmkvInstance) {
      try {
        mmkvInstance.set(key, value);
      } catch {}
    }
    memoryStore.set(key, value);
    AsyncStorage.setItem(`mmkv_${key}`, String(value)).catch(() => {});
  },

  getString: (key: string, defaultValue = ''): string => {
    if (mmkvInstance) {
      try {
        const val = mmkvInstance.getString(key);
        if (val !== undefined && val !== null) return val;
      } catch {}
    }
    return memoryStore.has(key) ? String(memoryStore.get(key)) : defaultValue;
  },

  setBoolean: (key: string, value: boolean) => {
    if (mmkvInstance) {
      try {
        mmkvInstance.set(key, value);
      } catch {}
    }
    memoryStore.set(key, value);
    AsyncStorage.setItem(`mmkv_${key}`, value ? 'true' : 'false').catch(() => {});
  },

  getBoolean: (key: string, defaultValue = false): boolean => {
    if (mmkvInstance) {
      try {
        const val = mmkvInstance.getBoolean(key);
        if (val !== undefined && val !== null) return val;
      } catch {}
    }
    if (memoryStore.has(key)) {
      const v = memoryStore.get(key);
      return v === true || v === 'true';
    }
    return defaultValue;
  },

  setNumber: (key: string, value: number) => {
    if (mmkvInstance) {
      try {
        mmkvInstance.set(key, value);
      } catch {}
    }
    memoryStore.set(key, value);
    AsyncStorage.setItem(`mmkv_${key}`, String(value)).catch(() => {});
  },

  getNumber: (key: string, defaultValue = 0): number => {
    if (mmkvInstance) {
      try {
        const val = mmkvInstance.getNumber(key);
        if (val !== undefined && val !== null) return val;
      } catch {}
    }
    return memoryStore.has(key) ? Number(memoryStore.get(key)) : defaultValue;
  },

  setObject: <T>(key: string, value: T) => {
    const json = JSON.stringify(value);
    if (mmkvInstance) {
      try {
        mmkvInstance.set(key, json);
      } catch {}
    }
    memoryStore.set(key, json);
    AsyncStorage.setItem(`mmkv_${key}`, json).catch(() => {});
  },

  getObject: <T>(key: string, defaultValue: T | null = null): T | null => {
    let raw: string | undefined;
    if (mmkvInstance) {
      try {
        raw = mmkvInstance.getString(key);
      } catch {}
    }
    if (!raw && memoryStore.has(key)) {
      raw = memoryStore.get(key);
    }
    if (!raw) return defaultValue;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return defaultValue;
    }
  },

  delete: (key: string) => {
    if (mmkvInstance) {
      try {
        mmkvInstance.delete(key);
      } catch {}
    }
    memoryStore.delete(key);
    AsyncStorage.removeItem(`mmkv_${key}`).catch(() => {});
  },

  clearAll: () => {
    if (mmkvInstance) {
      try {
        mmkvInstance.clearAll();
      } catch {}
    }
    memoryStore.clear();
    AsyncStorage.getAllKeys()
      .then((keys) => {
        const mmkvKeys = keys.filter((k) => k.startsWith('mmkv_'));
        if (mmkvKeys.length > 0) AsyncStorage.multiRemove(mmkvKeys).catch(() => {});
      })
      .catch(() => {});
  },
};
