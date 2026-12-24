import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  ScrollView,
  Keyboard,
  KeyboardAvoidingView,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  Platform,
  StatusBar,
} from 'react-native';
import Image from '../components/common/ArtworkImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  Search,
  X,
  Disc3,
  Disc,
  Music,
  ChevronLeft,
  ChevronRight,
  Play,
  Users,
  Layers,
  AlertCircle,
  Clock,
} from 'lucide-react-native';
import { GradientBackground } from '../components/common/GradientBackground';
import { FocusTransitionView } from '../components/common/FocusTransitionView';
import { TrackListItem } from '../components/player/TrackListItem';
import { TrackListSkeleton } from '../components/common/SkeletonLoader';
import { TactileButton } from '../components/common/TactileButton';
import { TrackMenuModal } from '../components/player/TrackMenuModal';
import { PlayerManager } from '../services/audio/playerManager';
import { MMKVService, StorageKeys } from '../services/storage/mmkvStorage';
import {
  MusicSearchService,
  AlbumItem,
  ArtistItem,
} from '../services/metadata/musicSearchService';
import { usePlayerStore } from '../store/usePlayerStore';
import { useArtistStore } from '../store/useArtistStore';
import { useProfileStore } from '../store/useProfileStore';
import { Track } from '../types/music';
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../theme/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GENRE_CARD_WIDTH = (SCREEN_WIDTH - 32 - 12) / 2;

const MAX_RECENT_SEARCHES = 12;

interface RecentSearchItem {
  key: string;
  type: 'track' | 'query';
  query?: string;
  track?: Track;
  savedAt: number;
}

interface GenreCategory {
  id: string;
  title: string;
  query: string;
  subtitle: string;
}

const EXPLORE_GENRES: GenreCategory[] = [
  { id: 'g_indo', title: 'Musik Indonesia', query: 'lagu indonesia hits pop', subtitle: 'Populer Lokal' },
  { id: 'g_new', title: 'Rilis Baru', query: 'lagu rilis baru trending', subtitle: 'Lagu Terkini' },
  { id: 'g_kpop', title: 'K-Pop', query: 'kpop trending hits', subtitle: 'Top Idols' },
  { id: 'g_galau', title: 'Lagu Galau', query: 'lagu galau sedih indonesia', subtitle: 'Bikin Baper' },
  { id: 'g_mobil', title: 'Untuk di Mobil', query: 'lagu enak buat nyetir di mobil', subtitle: 'Roadtrip Enak' },
  { id: 'g_indie', title: 'Indie', query: 'indie indonesia hits santai', subtitle: 'Alternatif Santai' },
  { id: 'g_mood', title: 'Mood Booster', query: 'mood booster upbeat happy songs', subtitle: 'Penyemangat Hari' },
  { id: 'g_tidur', title: 'Tidur & Santai', query: 'lofi sleep chill acoustic relaxing', subtitle: 'Rehat Tenang' },
  { id: 'g_old', title: 'Lagu Old', query: 'lagu nostalgia 90an 2000an', subtitle: '90s & 2000s Hits' },
  { id: 'g_jazz', title: 'Jazz', query: 'smooth jazz cafe instrumental', subtitle: 'Kopi & Suasana' },
  { id: 'g_cinta', title: 'Lagu Cinta', query: 'lagu romantis cinta baper', subtitle: 'Manis & Romantis' },
  { id: 'g_metal', title: 'Metal & Rock', query: 'metal rock hits metallica', subtitle: 'Distorsi Tinggi' },
  { id: 'g_anime', title: 'Anime & J-Pop', query: 'anime ost j-pop opening', subtitle: 'Soundtrack Jepang' },
  { id: 'g_gaming', title: 'Gaming & EDM', query: 'gaming edm nocopyright electronic', subtitle: 'Elektronik & Beat' },
  { id: 'g_klasik', title: 'Klasik & Akustik', query: 'classical piano acoustic instrumental', subtitle: 'Akustik Lembut' },
  { id: 'g_senja', title: 'Kopi & Senja', query: 'lagu kopi senja sore santai', subtitle: 'Vibes Sore Santai' },
  { id: 'g_hujan', title: 'Hujan & Syahdu', query: 'lagu hujan syahdu akustik', subtitle: 'Teman Rintik Hujan' },
  { id: 'g_workout', title: 'Workout & Olahraga', query: 'workout gym running high energy', subtitle: 'Semangat Bergerak' },
];

export const SearchScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 20
  );

  const { openArtist } = useArtistStore();
  const [query, setQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isFocusBlocked, setIsFocusBlocked] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>(() => {
    const saved = MMKVService.getObject<RecentSearchItem[]>(StorageKeys.SEARCH_HISTORY, []);
    return Array.isArray(saved) ? saved : [];
  });
  const [results, setResults] = useState<Track[]>([]);
  const [albums, setAlbums] = useState<AlbumItem[]>([]);
  const [artists, setArtists] = useState<ArtistItem[]>([]);
  const [initialRandomTracks, setInitialRandomTracks] = useState<Track[]>([]);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedArtist, setSelectedArtist] = useState<{
    id: string;
    name: string;
    artwork: string;
    tracks: Track[];
    albums: AlbumItem[];
  } | null>(null);
  const [isLoadingArtist] = useState(false);

  const [selectedAlbum, setSelectedAlbum] = useState<{
    title: string;
    artist: string;
    artwork: string;
    tracks: Track[];
  } | null>(null);
  const [isLoadingAlbum, setIsLoadingAlbum] = useState(false);
  const [previousArtist, setPreviousArtist] = useState<any>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [selectedMenuTrack, setSelectedMenuTrack] = useState<Track | null>(null);

  const debounceTimerRef = useRef<any>(null);
  const focusUnblockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const searchSeqRef = useRef(0);
  const initialScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const resultsListRef = useRef<FlatList<Track>>(null);
  const artistListRef = useRef<FlatList<Track>>(null);
  const albumListRef = useRef<FlatList<Track>>(null);
  const { currentTrack, isPlaying, playTrack, togglePlayPause } = usePlayerStore();
  const { refreshProfileSongs } = useProfileStore();

  const persistRecentSearches = useCallback((next: RecentSearchItem[]) => {
    const trimmedList = next.slice(0, MAX_RECENT_SEARCHES);
    setRecentSearches(trimmedList);
    MMKVService.setObject(StorageKeys.SEARCH_HISTORY, trimmedList);
  }, []);

  const saveRecentQuery = useCallback((rawQuery: string) => {
    const clean = (rawQuery || '').trim();
    if (clean.length < 2) return;
    const key = `q:${clean.toLowerCase()}`;
    setRecentSearches((prev) => {
      const entry: RecentSearchItem = { key, type: 'query', query: clean, savedAt: Date.now() };
      const next: RecentSearchItem[] = [
        entry,
        ...prev.filter((item) => item.key !== key),
      ].slice(0, MAX_RECENT_SEARCHES);
      MMKVService.setObject(StorageKeys.SEARCH_HISTORY, next);
      return next;
    });
  }, []);

  const saveRecentTrack = useCallback((track: Track) => {
    if (!track?.id) return;
    const key = `t:${track.id}`;
    setRecentSearches((prev) => {
      const entry: RecentSearchItem = { key, type: 'track', track, savedAt: Date.now() };
      const next: RecentSearchItem[] = [
        entry,
        ...prev.filter((item) => item.key !== key),
      ].slice(0, MAX_RECENT_SEARCHES);
      MMKVService.setObject(StorageKeys.SEARCH_HISTORY, next);
      return next;
    });
  }, []);

  const removeRecentSearch = useCallback((key: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item.key !== key);
      MMKVService.setObject(StorageKeys.SEARCH_HISTORY, next);
      return next;
    });
  }, []);

  const clearAllRecentSearches = useCallback(() => {
    persistRecentSearches([]);
  }, [persistRecentSearches]);

  const handleFocusSearchBar = () => {
    if (focusUnblockTimerRef.current) {
      clearTimeout(focusUnblockTimerRef.current);
      focusUnblockTimerRef.current = null;
    }
    if (isFocusBlocked) {
      setIsFocusBlocked(false);
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 24);
    } else {
      searchInputRef.current?.focus();
    }
  };

  useFocusEffect(
    useCallback(() => {
      // Prevent Android from auto-focusing the search input during tab switch
      if (focusUnblockTimerRef.current) {
        clearTimeout(focusUnblockTimerRef.current);
      }
      setIsFocusBlocked(true);
      setIsSearchFocused(false);
      searchInputRef.current?.blur();
      Keyboard.dismiss();

      const saved = MMKVService.getObject<RecentSearchItem[]>(StorageKeys.SEARCH_HISTORY, []);
      if (Array.isArray(saved)) {
        setRecentSearches(saved);
        const recentTracks = saved
          .map((item) => item.track)
          .filter((t): t is Track => Boolean(t?.id));
        if (recentTracks.length > 0) {
          PlayerManager.prewarmTracks(recentTracks);
        }
      }

      focusUnblockTimerRef.current = setTimeout(() => {
        setIsFocusBlocked(false);
        focusUnblockTimerRef.current = null;
      }, 220);

      return () => {
        if (focusUnblockTimerRef.current) {
          clearTimeout(focusUnblockTimerRef.current);
          focusUnblockTimerRef.current = null;
        }
        searchInputRef.current?.blur();
        Keyboard.dismiss();
        initialScrollRef.current?.scrollTo({ y: 0, animated: false });
        resultsListRef.current?.scrollToOffset({ offset: 0, animated: false });
        artistListRef.current?.scrollToOffset({ offset: 0, animated: false });
        albumListRef.current?.scrollToOffset({ offset: 0, animated: false });
        setSelectedArtist(null);
        setSelectedAlbum(null);
        setPreviousArtist(null);
        setIsSearchFocused(false);
        setQuery('');
        setResults([]);
        setAlbums([]);
        setArtists([]);
        setSearchError(null);
      };
    }, [])
  );

  useEffect(() => {
    loadInitialDiscover();
  }, []);

  const loadInitialDiscover = async () => {
    try {
      setIsLoadingInitial(true);
      setInitialError(null);
      const tracks = await MusicSearchService.getTrendingTracks({ throwOnError: true });
      if (Array.isArray(tracks) && tracks.length > 0) {
        const shuffled = [...tracks].sort(() => 0.5 - Math.random());
        const initial = shuffled.slice(0, 5);
        setInitialRandomTracks(initial);
        PlayerManager.prewarmTracks(initial);
      } else {
        setInitialRandomTracks([]);
      }
    } catch {
      setInitialError('Gagal memuat lagu pilihan. Periksa koneksi internet Anda.');
    } finally {
      setIsLoadingInitial(false);
    }
  };

  const performSearch = async (searchText: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    const trimmed = searchText.trim();
    if (trimmed.length === 0) {
      setResults([]);
      setAlbums([]);
      setArtists([]);
      setSearchError(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setSearchError(null);
    const seq = ++searchSeqRef.current;
    try {
      const searchRes = await MusicSearchService.searchWithAlbums(trimmed);
      if (seq !== searchSeqRef.current) return;
      setResults(searchRes.tracks);
      setAlbums(searchRes.albums);
      setArtists(searchRes.artists);
      if (searchRes.tracks.length > 0) {
        PlayerManager.prewarmTracks(searchRes.tracks);
        saveRecentQuery(trimmed);
      }
    } catch {
      if (seq !== searchSeqRef.current) return;
      setSearchError('Pencarian gagal. Periksa koneksi internet Anda dan coba lagi.');
    } finally {
      if (seq === searchSeqRef.current) setIsLoading(false);
    }
  };

  const executeSearch = (searchText: string) => {
    setQuery(searchText);
    setSelectedAlbum(null);
    setSelectedArtist(null);
    setPreviousArtist(null);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (searchText.trim().length === 0) {
      setResults([]);
      setAlbums([]);
      setArtists([]);
      setSearchError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    debounceTimerRef.current = setTimeout(() => {
      performSearch(searchText);
    }, 550);
  };

  const handleSearchChange = (text: string) => {
    executeSearch(text);
  };

  const handleSelectArtist = (artist: { id?: string; name: string; artwork?: string }) => {
    openArtist(artist.name, artist.id);
  };

  const handleSelectAlbum = async (album: AlbumItem) => {
    setIsLoadingAlbum(true);
    if (selectedArtist) {
      setPreviousArtist(selectedArtist);
      setSelectedArtist(null);
    }

    try {
      const albumData = await MusicSearchService.getAlbumTracks(album.id, album.title, album.artist);
      if (albumData && albumData.tracks && albumData.tracks.length > 0) {
        setSelectedAlbum(albumData);
        PlayerManager.prewarmTracks(albumData.tracks);
      } else {
        const searchRes = await MusicSearchService.searchWithAlbums(`${album.title} ${album.artist}`);
        setSelectedAlbum({
          title: album.title,
          artist: album.artist,
          artwork: album.artwork,
          tracks: searchRes.tracks,
        });
        if (searchRes.tracks && searchRes.tracks.length > 0) {
          PlayerManager.prewarmTracks(searchRes.tracks);
        }
      }
    } catch {
      setSelectedAlbum({
        title: album.title,
        artist: album.artist,
        artwork: album.artwork,
        tracks: [],
      });
    } finally {
      setIsLoadingAlbum(false);
    }
  };

  const handleBackFromAlbum = () => {
    setSelectedAlbum(null);
    if (previousArtist) {
      setSelectedArtist(previousArtist);
      setPreviousArtist(null);
    }
  };

  const handlePlayAllArtist = () => {
    if (selectedArtist && selectedArtist.tracks.length > 0) {
      playTrack(selectedArtist.tracks[0], selectedArtist.tracks, 'catalog');
    }
  };

  const handlePlayAllAlbum = () => {
    if (selectedAlbum && selectedAlbum.tracks.length > 0) {
      playTrack(selectedAlbum.tracks[0], selectedAlbum.tracks, 'album');
    }
  };

  const clearSearch = () => {
    setQuery('');
    setResults([]);
    setAlbums([]);
    setArtists([]);
    setSearchError(null);
    setSelectedAlbum(null);
    setSelectedArtist(null);
    setPreviousArtist(null);
    setIsLoading(false);
    Keyboard.dismiss();
  };

  const handleTrackPress = (track: Track, list: Track[], sourceType: 'catalog' | 'album') => {
    if (currentTrack?.id === track.id) {
      togglePlayPause();
      return;
    }
    playTrack(track, list, sourceType);
  };

  return (
    <GradientBackground preset="midnightFade">
      <FocusTransitionView>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <View style={[styles.container, { paddingTop: topInset + 12 }]}>
            {selectedArtist ? (
              <View style={{ flex: 1 }}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => setSelectedArtist(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Kembali ke pencarian"
                  style={styles.backBtn}
                >
                  <ChevronLeft size={22} color={PALETTE.steelAccent} />
                  <Text style={styles.backBtnText}>Kembali ke Pencarian</Text>
                </TouchableOpacity>

                <FlatList
                  ref={artistListRef}
                  data={selectedArtist.tracks}
                  keyExtractor={(item) => item.id}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.listContent}
                  ListHeaderComponent={
                    <View>
                      <View style={styles.artistHeroBanner}>
                        <Image
                          source={{ uri: selectedArtist.artwork }}
                          style={styles.artistHeroBannerImage}
                          alt={`Foto ${selectedArtist.name}`}
                        />
                        <View style={styles.artistHeroOverlay}>
                          <Text style={styles.verifiedText}>Artis</Text>
                          <Text style={styles.artistHeroTitle}>{selectedArtist.name}</Text>
                          <Text style={styles.artistHeroSub}>
                            {selectedArtist.tracks.length} Lagu Populer
                          </Text>

                          <TouchableOpacity
                            activeOpacity={0.82}
                            onPress={handlePlayAllArtist}
                            accessibilityRole="button"
                            accessibilityLabel={`Putar semua lagu ${selectedArtist.name}`}
                            style={styles.artistPlayBtn}
                          >
                            <Play size={16} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
                            <Text style={styles.artistPlayBtnText}>Putar Semua</Text>
                          </TouchableOpacity>
                        </View>
                      </View>

                      <View style={styles.sectionHeaderRow}>
                        <Music size={16} color={PALETTE.steelAccent} />
                        <Text style={styles.sectionHeaderTitle}>Lagu Populer</Text>
                      </View>
                    </View>
                  }
                  renderItem={({ item, index }) => {
                    const isActive = currentTrack?.id === item.id;
                    return (
                      <View style={styles.artistTrackRow}>
                        <Text style={styles.trackIndexNumber}>{index + 1}</Text>
                        <View style={{ flex: 1 }}>
                          <TrackListItem
                            track={item}
                            isActive={isActive}
                            isPlaying={isActive && isPlaying}
                            onPress={() => handleTrackPress(item, selectedArtist.tracks, 'catalog')}
                            onMorePress={(t) => setSelectedMenuTrack(t)}
                          />
                        </View>
                      </View>
                    );
                  }}
                  ListFooterComponent={
                    selectedArtist.albums.length > 0 ? (
                      <View style={{ marginTop: SPACING.xxl }}>
                        <View style={styles.sectionHeaderRow}>
                          <Disc size={16} color={PALETTE.steelAccent} />
                          <Text style={styles.sectionHeaderTitle}>Album & Diskografi</Text>
                        </View>
                        <FlatList
                          horizontal
                          data={selectedArtist.albums}
                          keyExtractor={(album) => album.id}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.albumsScroll}
                          renderItem={({ item: album }) => (
                            <TouchableOpacity
                              activeOpacity={0.78}
                              onPress={() => handleSelectAlbum(album)}
                              accessibilityRole="button"
                              accessibilityLabel={`Buka album ${album.title}`}
                              style={styles.albumCard}
                            >
                              <Image
                                source={{ uri: album.artwork }}
                                style={styles.albumCardImage}
                                alt={`Sampul album ${album.title}`}
                              />
                              <Text numberOfLines={1} style={styles.albumCardTitle}>
                                {album.title}
                              </Text>
                              <Text numberOfLines={1} style={styles.albumCardSubtitle}>
                                {album.year}
                              </Text>
                            </TouchableOpacity>
                          )}
                        />
                      </View>
                    ) : undefined
                  }
                />
              </View>
            ) : selectedAlbum ? (
              <View style={styles.albumDetailContainer}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={handleBackFromAlbum}
                  accessibilityRole="button"
                  accessibilityLabel="Kembali"
                  style={styles.backBtn}
                >
                  <ChevronLeft size={22} color={PALETTE.steelAccent} />
                  <Text style={styles.backBtnText}>
                    {previousArtist ? `Kembali ke ${previousArtist.name}` : 'Kembali ke Pencarian'}
                  </Text>
                </TouchableOpacity>

                <View style={styles.albumDetailHeader}>
                  <Image
                    source={{ uri: selectedAlbum.artwork }}
                    style={styles.albumDetailImage}
                    alt={`Sampul album ${selectedAlbum.title}`}
                  />
                  <View style={styles.albumDetailInfo}>
                    <Text numberOfLines={2} style={styles.albumDetailTitle}>
                      {selectedAlbum.title}
                    </Text>
                    <Text style={styles.albumDetailArtist}>{selectedAlbum.artist}</Text>
                    <Text style={styles.albumDetailCount}>
                      {selectedAlbum.tracks.length} Lagu dalam album
                    </Text>

                    {selectedAlbum.tracks.length > 0 && (
                      <TouchableOpacity
                        activeOpacity={0.82}
                        onPress={handlePlayAllAlbum}
                        accessibilityRole="button"
                        accessibilityLabel={`Putar album ${selectedAlbum.title}`}
                        style={[styles.artistPlayBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                      >
                        <Play size={15} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
                        <Text style={styles.artistPlayBtnText}>Putar Semua</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <FlatList
                  ref={albumListRef}
                  data={selectedAlbum.tracks}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={styles.listContent}
                  renderItem={({ item }) => {
                    const isActive = currentTrack?.id === item.id;
                    return (
                      <TrackListItem
                        track={item}
                        isActive={isActive}
                        isPlaying={isActive && isPlaying}
                        onPress={() => handleTrackPress(item, selectedAlbum.tracks, 'album')}
                        onMorePress={(t) => setSelectedMenuTrack(t)}
                      />
                    );
                  }}
                />
              </View>
            ) : (
              <>
                <Text style={styles.screenTitle}>Cari</Text>

                <TouchableOpacity
                  activeOpacity={1}
                  onPress={handleFocusSearchBar}
                  style={[
                    styles.searchBarWrapper,
                    isSearchFocused && styles.searchBarFocused,
                  ]}
                >
                  <Search
                    size={18}
                    color={isSearchFocused || query.length > 0 ? PALETTE.steelAccent : PALETTE.textMuted}
                    style={styles.searchIcon}
                  />
                  <TextInput
                    ref={searchInputRef}
                    value={query}
                    onChangeText={handleSearchChange}
                    onFocus={() => setIsSearchFocused(true)}
                    onBlur={() => setIsSearchFocused(false)}
                    placeholder="Cari lagu, artis, atau album..."
                    placeholderTextColor={PALETTE.textMuted}
                    style={styles.searchInput}
                    returnKeyType="search"
                    onSubmitEditing={() => {
                      saveRecentQuery(query);
                      performSearch(query);
                    }}
                    autoFocus={false}
                    editable={!isFocusBlocked}
                    autoCorrect={false}
                    accessibilityLabel="Kolom pencarian lagu dan artis"
                  />
                  {query.length > 0 && (
                    <TactileButton
                      onPress={clearSearch}
                      style={styles.clearBtn}
                      accessibilityLabel="Hapus teks pencarian"
                    >
                      <X size={18} color={PALETTE.textMuted} />
                    </TactileButton>
                  )}
                </TouchableOpacity>

                {query.length === 0 ? (
                  <ScrollView
                    ref={initialScrollRef}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                    contentContainerStyle={styles.initialScroll}
                  >
                    {recentSearches.length > 0 && (
                      <View style={styles.recentSection}>
                        <View style={styles.recentHeaderRow}>
                          <View style={styles.recentHeaderLeft}>
                            <Clock size={16} color={PALETTE.steelAccent} />
                            <Text style={styles.sectionHeaderTitle}>Terakhir Dicari</Text>
                          </View>
                          <TouchableOpacity
                            activeOpacity={0.75}
                            onPress={clearAllRecentSearches}
                            hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
                            accessibilityRole="button"
                            accessibilityLabel="Hapus semua riwayat pencarian"
                            style={styles.clearHistoryBtn}
                          >
                            <Text style={styles.clearHistoryText}>Hapus Semua</Text>
                          </TouchableOpacity>
                        </View>

                        <View style={styles.tracksDeck}>
                          {recentSearches.map((item, idx) => {
                            const isLast = idx === recentSearches.length - 1;
                            if (item.type === 'track' && item.track) {
                              const track = item.track;
                              const isActive = currentTrack?.id === track.id;
                              const artUri =
                                track.artwork &&
                                !track.artwork.includes('photo-1511671782779-c97d3d27a1d4')
                                  ? track.artwork
                                  : track.id?.startsWith('yt_')
                                    ? `https://i.ytimg.com/vi/${track.id.replace('yt_', '')}/hqdefault.jpg`
                                    : undefined;
                              return (
                                <View
                                  key={item.key}
                                  style={[styles.recentRow, !isLast && styles.recentRowDivider]}
                                >
                                  <TouchableOpacity
                                    activeOpacity={0.75}
                                    onPressIn={() => PlayerManager.prewarmTrack(track)}
                                    onPress={() => {
                                      saveRecentTrack(track);
                                      handleTrackPress(track, [track], 'catalog');
                                    }}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Putar ${track.title} oleh ${track.artist}`}
                                    style={styles.recentMainTouch}
                                  >
                                    <View style={styles.recentArtBox}>
                                      {artUri ? (
                                        <Image
                                          source={{ uri: artUri, cache: 'force-cache' }}
                                          style={styles.recentArtImage}
                                          alt={`Sampul ${track.title}`}
                                        />
                                      ) : (
                                        <Music size={17} color={PALETTE.textMuted} />
                                      )}
                                    </View>
                                    <View style={styles.recentMeta}>
                                      <Text
                                        numberOfLines={1}
                                        style={[
                                          styles.recentTitle,
                                          isActive && styles.recentTitleActive,
                                        ]}
                                      >
                                        {track.title}
                                      </Text>
                                      <Text numberOfLines={1} style={styles.recentSubtitle}>
                                        {isActive ? (isPlaying ? 'Diputar · ' : 'Dijeda · ') : ''}
                                        {track.artist}
                                      </Text>
                                    </View>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    activeOpacity={0.7}
                                    onPress={() => removeRecentSearch(item.key)}
                                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Hapus ${track.title} dari riwayat`}
                                    style={styles.recentRemoveBtn}
                                  >
                                    <X size={16} color={PALETTE.textMuted} />
                                  </TouchableOpacity>
                                </View>
                              );
                            }

                            const qText = item.query || '';
                            if (!qText) return null;
                            return (
                              <View
                                key={item.key}
                                style={[styles.recentRow, !isLast && styles.recentRowDivider]}
                              >
                                <TouchableOpacity
                                  activeOpacity={0.75}
                                  onPress={() => executeSearch(qText)}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Cari ulang ${qText}`}
                                  style={styles.recentMainTouch}
                                >
                                  <View style={styles.recentQueryIconBox}>
                                    <Search size={17} color={PALETTE.steelAccent} />
                                  </View>
                                  <View style={styles.recentMeta}>
                                    <Text numberOfLines={1} style={styles.recentTitle}>
                                      {qText}
                                    </Text>
                                    <Text numberOfLines={1} style={styles.recentSubtitle}>
                                      Pencarian
                                    </Text>
                                  </View>
                                </TouchableOpacity>

                                <TouchableOpacity
                                  activeOpacity={0.7}
                                  onPress={() => removeRecentSearch(item.key)}
                                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Hapus pencarian ${qText}`}
                                  style={styles.recentRemoveBtn}
                                >
                                  <X size={16} color={PALETTE.textMuted} />
                                </TouchableOpacity>
                              </View>
                            );
                          })}
                        </View>
                      </View>
                    )}

                    <View style={styles.initialTracksSection}>
                      <View style={styles.sectionHeaderRow}>
                        <Music size={16} color={PALETTE.steelAccent} />
                        <Text style={styles.sectionHeaderTitle}>Pilihan Hari Ini</Text>
                      </View>

                      {isLoadingInitial ? (
                        <View>
                          <Text style={styles.loadingHintText}>Memuat lagu pilihan...</Text>
                          <TrackListSkeleton />
                        </View>
                      ) : initialError ? (
                        <View style={styles.stateCard}>
                          <AlertCircle size={22} color={PALETTE.steelAccent} />
                          <Text style={styles.stateTitle}>Koneksi Terganggu</Text>
                          <Text style={styles.stateBody}>{initialError}</Text>
                          <TouchableOpacity
                            activeOpacity={0.82}
                            onPress={loadInitialDiscover}
                            accessibilityRole="button"
                            style={styles.retryBtn}
                          >
                            <Text style={styles.retryBtnText}>Coba Lagi</Text>
                          </TouchableOpacity>
                        </View>
                      ) : initialRandomTracks.length === 0 ? (
                        <View style={styles.stateCard}>
                          <Music size={22} color={PALETTE.textMuted} />
                          <Text style={styles.stateTitle}>Belum Ada Lagu Pilihan</Text>
                          <Text style={styles.stateBody}>
                            Ketik judul lagu atau pilih suasana di bawah untuk mulai mencari.
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.tracksDeck}>
                          {initialRandomTracks.map((item) => {
                            const isActive = currentTrack?.id === item.id;
                            return (
                              <TrackListItem
                                key={item.id}
                                track={item}
                                isActive={isActive}
                                isPlaying={isActive && isPlaying}
                                onPress={() => handleTrackPress(item, initialRandomTracks, 'catalog')}
                                onMorePress={(t) => setSelectedMenuTrack(t)}
                              />
                            );
                          })}
                        </View>
                      )}
                    </View>

                    <View style={styles.sectionHeaderRow}>
                      <Layers size={16} color={PALETTE.steelAccent} />
                      <Text style={styles.sectionHeaderTitle}>Suasana & Genre</Text>
                    </View>

                    <View style={styles.genresGrid}>
                      {EXPLORE_GENRES.map((cat) => (
                        <TouchableOpacity
                          key={cat.id}
                          activeOpacity={0.78}
                          onPress={() => executeSearch(cat.query)}
                          accessibilityRole="button"
                          accessibilityLabel={`Jelajahi ${cat.title}`}
                          style={styles.genreCard}
                        >
                          <View style={styles.genreTextCol}>
                            <Text style={styles.genreCardTitle} numberOfLines={1}>
                              {cat.title}
                            </Text>
                            <Text style={styles.genreCardSub} numberOfLines={1}>
                              {cat.subtitle}
                            </Text>
                          </View>
                          <ChevronRight size={15} color={PALETTE.textMuted} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                ) : (
                  <>
                    {isLoading && (
                      <View>
                        <Text style={styles.loadingHintText}>Mencari &quot;{query}&quot;...</Text>
                        <TrackListSkeleton />
                      </View>
                    )}

                    {!isLoading && searchError && (
                      <View style={styles.stateCard}>
                        <AlertCircle size={24} color={PALETTE.steelAccent} />
                        <Text style={styles.stateTitle}>Pencarian Gagal</Text>
                        <Text style={styles.stateBody}>{searchError}</Text>
                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={() => performSearch(query)}
                          accessibilityRole="button"
                          style={styles.retryBtn}
                        >
                          <Text style={styles.retryBtnText}>Coba Lagi</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {!isLoading && !searchError && results.length > 0 && (
                      <FlatList
                        ref={resultsListRef}
                        data={results}
                        keyExtractor={(item) => item.id}
                        contentContainerStyle={styles.listContent}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        keyboardDismissMode="on-drag"
                        initialNumToRender={8}
                        maxToRenderPerBatch={8}
                        windowSize={5}
                        removeClippedSubviews={true}
                        ListHeaderComponent={
                          <View>
                            {artists.length > 0 && (
                              <View style={styles.artistsSection}>
                                <View style={styles.sectionHeaderRow}>
                                  <Users size={16} color={PALETTE.steelAccent} />
                                  <Text style={styles.sectionHeaderTitle}>Profil Artis / Band</Text>
                                </View>
                                <FlatList
                                  horizontal
                                  data={artists}
                                  keyExtractor={(art) => art.id}
                                  showsHorizontalScrollIndicator={false}
                                  contentContainerStyle={styles.artistsScroll}
                                  renderItem={({ item: art }) => (
                                    <TouchableOpacity
                                      activeOpacity={0.78}
                                      onPress={() => handleSelectArtist(art)}
                                      accessibilityRole="button"
                                      accessibilityLabel={`Buka profil ${art.name}`}
                                      style={styles.artistCircleCard}
                                    >
                                      <View style={styles.artistCircleWrap}>
                                        <Image
                                          source={{ uri: art.artwork }}
                                          style={styles.artistCircleImage}
                                          alt={`Foto ${art.name}`}
                                        />
                                      </View>
                                      <Text numberOfLines={1} style={styles.artistCircleName}>
                                        {art.name}
                                      </Text>
                                      <Text style={styles.artistTagText}>Artis</Text>
                                    </TouchableOpacity>
                                  )}
                                />
                              </View>
                            )}

                            {albums.length > 0 && (
                              <View style={styles.albumsSection}>
                                <View style={styles.albumsHeaderRow}>
                                  <Disc size={16} color={PALETTE.steelAccent} />
                                  <Text style={styles.albumsHeaderTitle}>Album & Diskografi</Text>
                                </View>
                                <FlatList
                                  horizontal
                                  data={albums}
                                  keyExtractor={(album) => album.id}
                                  showsHorizontalScrollIndicator={false}
                                  contentContainerStyle={styles.albumsScroll}
                                  renderItem={({ item: album }) => (
                                    <TouchableOpacity
                                      activeOpacity={0.78}
                                      onPress={() => handleSelectAlbum(album)}
                                      accessibilityRole="button"
                                      accessibilityLabel={`Buka album ${album.title}`}
                                      style={styles.albumCard}
                                    >
                                      <Image
                                        source={{ uri: album.artwork }}
                                        style={styles.albumCardImage}
                                        alt={`Sampul album ${album.title}`}
                                      />
                                      <Text numberOfLines={1} style={styles.albumCardTitle}>
                                        {album.title}
                                      </Text>
                                      <Text numberOfLines={1} style={styles.albumCardSubtitle}>
                                        {album.year} · {album.artist}
                                      </Text>
                                    </TouchableOpacity>
                                  )}
                                />
                              </View>
                            )}

                            <View style={styles.songsHeaderRow}>
                              <Music size={15} color={PALETTE.textMuted} />
                              <Text style={styles.songsHeaderTitle}>Semua Lagu</Text>
                            </View>
                          </View>
                        }
                        renderItem={({ item }) => {
                          const isActive = currentTrack?.id === item.id;
                          return (
                            <TrackListItem
                              track={item}
                              isActive={isActive}
                              isPlaying={isActive && isPlaying}
                              onPress={() => {
                                saveRecentTrack(item);
                                handleTrackPress(item, results, 'catalog');
                              }}
                              onMorePress={(t) => setSelectedMenuTrack(t)}
                            />
                          );
                        }}
                      />
                    )}

                    {!isLoading && !searchError && results.length === 0 && (
                      <View style={styles.emptyContainer}>
                        <Disc3 size={40} color={PALETTE.textMuted} />
                        <Text style={styles.emptyTitle}>Tidak ada hasil ditemukan</Text>
                        <Text style={styles.emptyDesc}>
                          Coba kata kunci judul lagu, nama band, atau artis lainnya.
                        </Text>
                      </View>
                    )}
                  </>
                )}
              </>
            )}

            {(isLoadingAlbum || isLoadingArtist) && (
              <View style={styles.loadingAlbumOverlay}>
                <ActivityIndicator size="large" color={PALETTE.steelAccent} />
                <Text style={styles.loadingAlbumText}>
                  {isLoadingArtist ? 'Membuka Profil Artis...' : 'Memuat trek album...'}
                </Text>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>

        <TrackMenuModal
          track={selectedMenuTrack}
          visible={Boolean(selectedMenuTrack)}
          onClose={() => {
            setSelectedMenuTrack(null);
            refreshProfileSongs();
          }}
        />
      </FocusTransitionView>
    </GradientBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  screenTitle: {
    fontSize: 26,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.5,
    marginBottom: 14,
  },
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.surfaceRecessed,
    borderRadius: 14,
    paddingLeft: 14,
    paddingRight: SPACING.xs,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    marginBottom: SPACING.lg,
  },
  searchBarFocused: {
    borderColor: PALETTE.steelAccent,
    backgroundColor: PALETTE.surface,
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    height: 48,
    color: PALETTE.textPrimary,
    fontSize: 14.5,
  },
  clearBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialScroll: {
    paddingBottom: 162,
  },
  loadingHintText: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textMuted,
    marginBottom: SPACING.sm,
  },
  stateCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  stateTitle: {
    marginTop: 10,
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  stateBody: {
    marginTop: SPACING.xs,
    fontSize: 13,
    color: PALETTE.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryBtn: {
    marginTop: 14,
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  sectionHeaderTitle: {
    fontSize: 15.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    marginLeft: SPACING.sm,
    letterSpacing: -0.2,
  },
  recentSection: {
    marginBottom: SPACING.xxl,
  },
  recentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  recentHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clearHistoryBtn: {
    minHeight: 36,
    paddingHorizontal: SPACING.sm,
    justifyContent: 'center',
  },
  clearHistoryText: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.steelAccent,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs,
    minHeight: 58,
  },
  recentRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  recentMainTouch: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  recentArtBox: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.sm,
    backgroundColor: PALETTE.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  recentArtImage: {
    width: '100%',
    height: '100%',
  },
  recentQueryIconBox: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.sm,
    backgroundColor: PALETTE.surfaceRecessed,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentMeta: {
    flex: 1,
    minWidth: 0,
    marginLeft: SPACING.md,
    marginRight: SPACING.sm,
  },
  recentTitle: {
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  recentTitleActive: {
    color: PALETTE.steelAccent,
  },
  recentSubtitle: {
    fontSize: 12,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  recentRemoveBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialTracksSection: {
    marginBottom: SPACING.xxl,
  },
  tracksDeck: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: PALETTE.border,
    paddingVertical: SPACING.xs,
    overflow: 'hidden',
  },
  genresGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  genreCard: {
    width: GENRE_CARD_WIDTH,
    height: 70,
    borderRadius: RADIUS.md,
    paddingHorizontal: 13,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderTopColor: PALETTE.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  genreTextCol: {
    flex: 1,
    minWidth: 0,
    marginRight: 6,
  },
  genreCardTitle: {
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  genreCardSub: {
    fontSize: 11.5,
    color: PALETTE.textMuted,
    fontWeight: TYPE_WEIGHT.medium,
    marginTop: 2,
  },
  listContent: {
    paddingBottom: 162,
  },
  artistsSection: {
    marginBottom: 22,
  },
  artistsScroll: {
    paddingRight: SPACING.lg,
  },
  artistCircleCard: {
    alignItems: 'center',
    width: 96,
    marginRight: 14,
    minHeight: 48,
  },
  artistCircleWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    overflow: 'hidden',
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  artistCircleImage: {
    width: '100%',
    height: '100%',
  },
  artistCircleName: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
    textAlign: 'center',
    marginTop: SPACING.sm,
    width: '100%',
  },
  artistTagText: {
    fontSize: 11,
    color: PALETTE.textMuted,
    fontWeight: TYPE_WEIGHT.medium,
    marginTop: 2,
  },
  artistHeroBanner: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    backgroundColor: PALETTE.surface,
    marginBottom: SPACING.xl,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  artistHeroBannerImage: {
    width: '100%',
    height: 200,
  },
  artistHeroOverlay: {
    padding: SPACING.lg,
    backgroundColor: PALETTE.surface,
  },
  verifiedText: {
    fontSize: 12,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textSecondary,
    marginBottom: SPACING.xs,
  },
  artistHeroTitle: {
    fontSize: 25,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.5,
  },
  artistHeroSub: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    marginTop: SPACING.xs,
    fontVariant: ['tabular-nums'],
  },
  artistPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: PALETTE.accent,
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    marginTop: 14,
  },
  artistPlayBtnText: {
    color: PALETTE.accentInk,
    fontWeight: TYPE_WEIGHT.bold,
    fontSize: 13.5,
    marginLeft: SPACING.sm,
  },
  artistTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trackIndexNumber: {
    width: 24,
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textMuted,
    textAlign: 'center',
    marginRight: SPACING.xs,
    fontVariant: ['tabular-nums'],
  },
  albumsSection: {
    marginBottom: SPACING.lg,
  },
  albumsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  albumsHeaderTitle: {
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    marginLeft: SPACING.sm,
  },
  albumsScroll: {
    paddingRight: SPACING.lg,
  },
  albumCard: {
    width: 120,
    marginRight: SPACING.md,
    minHeight: 48,
  },
  albumCardImage: {
    width: 120,
    height: 120,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surfaceElevated,
    marginBottom: 6,
  },
  albumCardTitle: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  albumCardSubtitle: {
    fontSize: 11,
    color: PALETTE.textMuted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  songsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: SPACING.sm,
  },
  songsHeaderTitle: {
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textMuted,
    marginLeft: 6,
  },
  albumDetailContainer: {
    flex: 1,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    marginBottom: SPACING.sm,
  },
  backBtnText: {
    fontSize: 14,
    color: PALETTE.steelAccent,
    fontWeight: TYPE_WEIGHT.semibold,
    marginLeft: SPACING.xs,
  },
  albumDetailHeader: {
    flexDirection: 'row',
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
  },
  albumDetailImage: {
    width: 90,
    height: 90,
    borderRadius: RADIUS.md,
  },
  albumDetailInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 14,
  },
  albumDetailTitle: {
    fontSize: 17,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  albumDetailArtist: {
    fontSize: 13,
    color: PALETTE.steelAccent,
    marginTop: SPACING.xs,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  albumDetailCount: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: SPACING.xs,
    fontVariant: ['tabular-nums'],
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: SPACING.xxl,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    marginTop: 14,
  },
  emptyDesc: {
    fontSize: 13,
    color: PALETTE.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  loadingAlbumOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(9, 12, 16, 0.86)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingAlbumText: {
    fontSize: 14,
    color: PALETTE.textPrimary,
    fontWeight: TYPE_WEIGHT.semibold,
    marginTop: SPACING.md,
  },
});
