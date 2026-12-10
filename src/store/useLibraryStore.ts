import { useState, useEffect, useCallback } from 'react';
import { Playlist, Track } from '../types/music';
import { DatabaseService } from '../services/storage/database';
import { LocalAudioService } from '../services/media/localAudioService';

export interface LibraryStoreState {
  playlists: Playlist[];
  likedSongs: Track[];
  offlineSongs: Track[];
  historyTracks: Track[];
  localTracks: Track[];
  isLoading: boolean;
  refreshLibrary: () => Promise<void>;
  createPlaylist: (name: string, description?: string, coverUri?: string) => Promise<Playlist>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  updatePlaylist: (playlistId: string, name: string, description?: string) => Promise<void>;
  updatePlaylistCover: (playlistId: string, coverUri: string | null) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  loadLocalAudio: () => Promise<void>;
}

let globalPlaylists: Playlist[] = [];
let globalLikedSongs: Track[] = [];
let globalOfflineSongs: Track[] = [];
let globalHistoryTracks: Track[] = [];
let globalLocalTracks: Track[] = [];
let globalIsLoading = false;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export const useLibraryStore = (): LibraryStoreState => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const rerender = () => setTick((t) => t + 1);
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  const refreshLibrary = useCallback(async () => {
    globalIsLoading = true;
    notify();
    try {
      const [pls, liked, history] = await Promise.all([
        DatabaseService.getPlaylists(),
        DatabaseService.getLikedSongs(),
        DatabaseService.getPlaybackHistory(20),
      ]);
      globalPlaylists = pls;
      globalLikedSongs = liked;
      globalHistoryTracks = history;
      globalOfflineSongs = [];
    } catch (err) {
      console.warn('Error refreshing library:', err);
    } finally {
      globalIsLoading = false;
      notify();
    }
  }, []);

  const loadLocalAudio = useCallback(async () => {
    try {
      const audio = await LocalAudioService.getLocalTracks();
      globalLocalTracks = audio;
      notify();
    } catch (err) {
      console.warn('Error loading local audio:', err);
    }
  }, []);

  useEffect(() => {
    refreshLibrary();
  }, [refreshLibrary]);

  const createPlaylist = useCallback(async (name: string, description = '', coverUri?: string) => {
    const newPl = await DatabaseService.createPlaylist(name, description, coverUri || null);
    await refreshLibrary();
    return newPl;
  }, [refreshLibrary]);

  const deletePlaylist = useCallback(async (playlistId: string) => {
    await DatabaseService.deletePlaylist(playlistId);
    await refreshLibrary();
  }, [refreshLibrary]);

  const updatePlaylist = useCallback(async (playlistId: string, name: string, description = '') => {
    await DatabaseService.updatePlaylist(playlistId, name, description);
    await refreshLibrary();
  }, [refreshLibrary]);

  const updatePlaylistCover = useCallback(async (playlistId: string, coverUri: string | null) => {
    await DatabaseService.updatePlaylistCover(playlistId, coverUri);
    await refreshLibrary();
  }, [refreshLibrary]);

  const addTrackToPlaylist = useCallback(async (playlistId: string, track: Track) => {
    await DatabaseService.addTrackToPlaylist(playlistId, track);
    await refreshLibrary();
  }, [refreshLibrary]);

  return {
    playlists: globalPlaylists,
    likedSongs: globalLikedSongs,
    offlineSongs: globalOfflineSongs,
    historyTracks: globalHistoryTracks,
    localTracks: globalLocalTracks,
    isLoading: globalIsLoading,
    refreshLibrary,
    createPlaylist,
    deletePlaylist,
    updatePlaylist,
    updatePlaylistCover,
    addTrackToPlaylist,
    loadLocalAudio,
  };
};
