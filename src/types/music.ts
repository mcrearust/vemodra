export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  url: string; // Direct audio stream URL (.m4a / .mp3 / .webm / file://)
  duration: number; // in seconds
  isLocal?: boolean;
  source?: 'stream' | 'local' | 'offline';
  addedAt?: number;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  coverUri?: string;
  createdAt: number;
  updatedAt: number;
  tracks?: Track[];
  trackCount?: number;
}

export interface UserProfile {
  displayName: string;
  photoUri: string | null;
  createdAt: number;
  settings: {
    gaplessPlayback: boolean;
    audioCaching: boolean;
    highQualityAudio: boolean;
    hapticFeedback: boolean;
  };
}

export type RepeatMode = 'off' | 'track' | 'queue';

export interface PlayerStats {
  likedCount: number;
  playlistCount: number;
  playedHistoryCount: number;
}

export interface SearchResult {
  tracks: Track[];
  source: string;
}
