import * as MediaLibrary from 'expo-media-library/legacy';
import { Track } from '../../types/music';

export const LocalAudioService = {
  /**
   * Request read permissions for local media
   */
  async requestPermission(): Promise<boolean> {
    const { status } = await MediaLibrary.requestPermissionsAsync();
    return status === 'granted';
  },

  /**
   * Fetch audio files from device storage (MP3, FLAC, M4A, etc.)
   */
  async getLocalTracks(first = 200): Promise<Track[]> {
    const hasPermission = await this.requestPermission();
    if (!hasPermission) return [];

    const media = await MediaLibrary.getAssetsAsync({
      mediaType: 'audio',
      first,
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
    });

    return media.assets.map((asset) => {
      // Parse file name cleanly if title metadata is missing
      const cleanTitle = asset.filename.replace(/\.[^/.]+$/, '');

      return {
        id: `local_${asset.id}`,
        title: cleanTitle,
        artist: 'Penyimpanan Lokal',
        album: 'Audio HP',
        artwork: undefined,
        url: asset.uri,
        duration: Math.round(asset.duration || 0),
        isLocal: true,
        source: 'local',
        addedAt: asset.creationTime,
      };
    });
  },
};
