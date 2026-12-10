import { useState, useEffect } from 'react';

export interface ArtistStoreState {
  isOpen: boolean;
  artistName: string | null;
  artistId: string | null;
  openArtist: (name: string, id?: string) => void;
  closeArtist: () => void;
}

let globalIsOpen = false;
let globalArtistName: string | null = null;
let globalArtistId: string | null = null;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export const useArtistStore = (): ArtistStoreState => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const rerender = () => setTick((t) => t + 1);
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  const openArtist = (name: string, id?: string) => {
    if (!name) return;
    globalArtistName = name;
    globalArtistId = id || null;
    globalIsOpen = true;
    notify();
  };

  const closeArtist = () => {
    globalIsOpen = false;
    globalArtistName = null;
    globalArtistId = null;
    notify();
  };

  return {
    isOpen: globalIsOpen,
    artistName: globalArtistName,
    artistId: globalArtistId,
    openArtist,
    closeArtist,
  };
};
