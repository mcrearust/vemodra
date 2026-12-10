import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  Keyboard,
  ScrollView,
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
  Play,
  CheckCircle2,
  Users,
  Layers,
  AlertCircle,
} from 'lucide-react-native';
import { GradientBackground } from '../components/common/GradientBackground';
import { FocusTransitionView } from '../components/common/FocusTransitionView';
import { TrackListItem } from '../components/player/TrackListItem';
import { TrackListSkeleton } from '../components/common/SkeletonLoader';
import { TactileButton } from '../components/common/TactileButton';
import { TrackMenuModal } from '../components/player/TrackMenuModal';
import { PlayerManager } from '../services/audio/playerManager';
import {
  MusicSearchService,
  AlbumItem,
  ArtistItem,
} from '../services/metadata/musicSearchService';
import { usePlayerStore } from '../store/usePlayerStore';
import { useArtistStore } from '../store/useArtistStore';
import { useProfileStore } from '../store/useProfileStore';
import { Track } from '../types/music';
import { PALETTE } from '../theme/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GENRE_CARD_WIDTH = (SCREEN_WIDTH - 36 - 10) / 2;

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
  const [isLoadingArtist, setIsLoadingArtist] = useState(false);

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
  const searchSeqRef = useRef(0);
  const initialScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const resultsListRef = useRef<FlatList<Track>>(null);
  const artistScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const albumListRef = useRef<FlatList<Track>>(null);
  const { currentTrack, isPlaying, playTrack, togglePlayPause } = usePlayerStore();
  const { refreshProfileSongs } = useProfileStore();

  useFocusEffect(
    useCallback(() => {
      return () => {
        Keyboard.dismiss();
        initialScrollRef.current?.scrollTo({ y: 0, animated: false });
        resultsListRef.current?.scrollToOffset({ offset: 0, animated: false });
        artistScrollRef.current?.scrollTo({ y: 0, animated: false });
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
      if (seq !== searchSeqRef.current) return; // a newer search already started
      setResults(searchRes.tracks);
      setAlbums(searchRes.albums);
      setArtists(searchRes.artists);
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
    <GradientBackground preset="solid">
      <FocusTransitionView>
      <View style={[styles.container, { paddingTop: topInset + 10 }]}>
        {selectedArtist ? (
          <View style={{ flex: 1 }}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setSelectedArtist(null)}
              accessibilityRole="button"
              accessibilityLabel="Kembali ke pencarian"
              style={styles.backBtn}
            >
              <ChevronLeft size={22} color={PALETTE.coralAccent} />
              <Text style={styles.backBtnText}>Kembali ke Pencarian</Text>
            </TouchableOpacity>

            <ScrollView ref={artistScrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
              <View style={styles.artistHeroBanner}>
                <Image source={{ uri: selectedArtist.artwork }} style={styles.artistHeroBannerImage} />
                <View style={styles.artistHeroOverlay}>
                  <View style={styles.verifiedRow}>
                    <CheckCircle2 size={15} color={PALETTE.coralAccent} />
                    <Text style={styles.verifiedText}>Profil Artis</Text>
                  </View>

                  <Text style={styles.artistHeroTitle}>{selectedArtist.name}</Text>
                  <Text style={styles.artistHeroSub}>
                    {selectedArtist.tracks.length} Lagu Populer
                  </Text>

                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handlePlayAllArtist}
                    accessibilityRole="button"
                    accessibilityLabel={`Putar semua lagu ${selectedArtist.name}`}
                    style={styles.artistPlayBtn}
                  >
                    <Play size={16} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
                    <Text style={styles.artistPlayBtnText}>Putar Semua</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.sectionHeaderRow}>
                <Music size={17} color={PALETTE.coralAccent} />
                <Text style={styles.sectionHeaderTitle}>Lagu Populer</Text>
              </View>

              {selectedArtist.tracks.map((item, index) => {
                const isActive = currentTrack?.id === item.id;
                return (
                  <View key={item.id} style={styles.artistTrackRow}>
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
              })}

              {selectedArtist.albums.length > 0 && (
                <View style={{ marginTop: 24 }}>
                  <View style={styles.sectionHeaderRow}>
                    <Disc size={17} color={PALETTE.coralAccent} />
                    <Text style={styles.sectionHeaderTitle}>Album & Diskografi</Text>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.albumsScroll}
                  >
                    {selectedArtist.albums.map((album) => (
                      <TouchableOpacity
                        key={album.id}
                        activeOpacity={0.8}
                        onPress={() => handleSelectAlbum(album)}
                        accessibilityRole="button"
                        accessibilityLabel={`Buka album ${album.title}`}
                        style={styles.albumCard}
                      >
                        <Image source={{ uri: album.artwork }} style={styles.albumCardImage} />
                        <Text numberOfLines={1} style={styles.albumCardTitle}>
                          {album.title}
                        </Text>
                        <Text numberOfLines={1} style={styles.albumCardSubtitle}>
                          {album.year}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}
            </ScrollView>
          </View>
        ) : selectedAlbum ? (
          <View style={styles.albumDetailContainer}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleBackFromAlbum}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              style={styles.backBtn}
            >
              <ChevronLeft size={22} color={PALETTE.coralAccent} />
              <Text style={styles.backBtnText}>
                {previousArtist ? `Kembali ke ${previousArtist.name}` : 'Kembali ke Pencarian'}
              </Text>
            </TouchableOpacity>

            <View style={styles.albumDetailHeader}>
              <Image source={{ uri: selectedAlbum.artwork }} style={styles.albumDetailImage} />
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
                    activeOpacity={0.8}
                    onPress={handlePlayAllAlbum}
                    accessibilityRole="button"
                    accessibilityLabel={`Putar album ${selectedAlbum.title}`}
                    style={[styles.artistPlayBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                  >
                    <Play size={15} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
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
            <Text style={styles.screenTitle}>Cari Musik & Artis</Text>
            <Text style={styles.screenSubtitle}>
              Temukan lagu, album, atau profil artis favoritmu.
            </Text>

            <View
              style={[
                styles.searchBarWrapper,
                isSearchFocused && styles.searchBarFocused,
              ]}
            >
              <Search
                size={19}
                color={isSearchFocused || query.length > 0 ? PALETTE.coralAccent : PALETTE.zincMuted}
                style={styles.searchIcon}
              />
              <TextInput
                value={query}
                onChangeText={handleSearchChange}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setIsSearchFocused(false)}
                placeholder="Cari judul lagu, artis, atau album..."
                placeholderTextColor={PALETTE.zincMuted}
                style={styles.searchInput}
                returnKeyType="search"
                onSubmitEditing={() => performSearch(query)}
                autoCorrect={false}
                accessibilityLabel="Kolom pencarian lagu dan artis"
              />
              {query.length > 0 && (
                <TactileButton
                  onPress={clearSearch}
                  style={styles.clearBtn}
                  accessibilityLabel="Hapus teks pencarian"
                >
                  <X size={18} color={PALETTE.zincMuted} />
                </TactileButton>
              )}
            </View>

            {query.length === 0 ? (
              <ScrollView
                ref={initialScrollRef}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.initialScroll}
              >
                <View style={styles.initialTracksSection}>
                  <View style={styles.sectionHeaderRow}>
                    <Music size={17} color={PALETTE.coralAccent} />
                    <Text style={styles.sectionHeaderTitle}>Lagu Pilihan Hari Ini</Text>
                  </View>

                  {isLoadingInitial ? (
                    <View>
                      <Text style={styles.loadingHintText}>Memuat lagu pilihan...</Text>
                      <TrackListSkeleton />
                    </View>
                  ) : initialError ? (
                    <View style={styles.stateCard}>
                      <AlertCircle size={22} color={PALETTE.coralAccent} />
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
                      <Music size={22} color={PALETTE.zincMuted} />
                      <Text style={styles.stateTitle}>Belum Ada Lagu Pilihan</Text>
                      <Text style={styles.stateBody}>
                        Ketik judul lagu atau pilih suasana di bawah untuk mulai mencari.
                      </Text>
                    </View>
                  ) : (
                    initialRandomTracks.map((item) => {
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
                    })
                  )}
                </View>

                <View style={styles.genresSection}>
                  <View style={styles.sectionHeaderRow}>
                    <Layers size={17} color={PALETTE.coralAccent} />
                    <Text style={styles.sectionHeaderTitle}>Jelajahi Genre & Suasana</Text>
                  </View>

                  <View style={styles.genresGrid}>
                    {EXPLORE_GENRES.map((cat, index) => {
                      const numLabel = index + 1 < 10 ? `0${index + 1}` : String(index + 1);
                      return (
                        <TouchableOpacity
                          key={cat.id}
                          activeOpacity={0.8}
                          onPress={() => executeSearch(cat.query)}
                          accessibilityRole="button"
                          accessibilityLabel={`Jelajahi ${cat.title}`}
                          style={styles.genreCard}
                        >
                          <View style={styles.genreTopRow}>
                            <Text style={styles.genreIndexText}>{numLabel}</Text>
                            <View style={styles.genreAccentTick} />
                          </View>
                          <View>
                            <Text style={styles.genreCardTitle} numberOfLines={1}>
                              {cat.title}
                            </Text>
                            <Text style={styles.genreCardSub} numberOfLines={1}>
                              {cat.subtitle}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </ScrollView>
            ) : (
              <>
                {isLoading && (
                  <View>
                    <Text style={styles.loadingHintText}>Mencari "{query}"...</Text>
                    <TrackListSkeleton />
                  </View>
                )}

                {!isLoading && searchError && (
                  <View style={styles.stateCard}>
                    <AlertCircle size={24} color={PALETTE.coralAccent} />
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
                    initialNumToRender={8}
                    maxToRenderPerBatch={8}
                    windowSize={5}
                    removeClippedSubviews={true}
                    ListHeaderComponent={
                      <View>
                        {artists.length > 0 && (
                          <View style={styles.artistsSection}>
                            <View style={styles.sectionHeaderRow}>
                              <Users size={17} color={PALETTE.coralAccent} />
                              <Text style={styles.sectionHeaderTitle}>Profil Artis / Band</Text>
                            </View>
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={styles.artistsScroll}
                            >
                              {artists.map((art) => (
                                <TouchableOpacity
                                  key={art.id}
                                  activeOpacity={0.8}
                                  onPress={() => handleSelectArtist(art)}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Buka profil ${art.name}`}
                                  style={styles.artistCircleCard}
                                >
                                  <View style={styles.artistCircleWrap}>
                                    <Image source={{ uri: art.artwork }} style={styles.artistCircleImage} />
                                  </View>
                                  <Text numberOfLines={1} style={styles.artistCircleName}>
                                    {art.name}
                                  </Text>
                                  <Text style={styles.artistTagText}>Artis</Text>
                                </TouchableOpacity>
                              ))}
                            </ScrollView>
                          </View>
                        )}

                        {albums.length > 0 && (
                          <View style={styles.albumsSection}>
                            <View style={styles.albumsHeaderRow}>
                              <Disc size={17} color={PALETTE.coralAccent} />
                              <Text style={styles.albumsHeaderTitle}>Album & Diskografi</Text>
                            </View>
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={styles.albumsScroll}
                            >
                              {albums.map((album) => (
                                <TouchableOpacity
                                  key={album.id}
                                  activeOpacity={0.8}
                                  onPress={() => handleSelectAlbum(album)}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Buka album ${album.title}`}
                                  style={styles.albumCard}
                                >
                                  <Image source={{ uri: album.artwork }} style={styles.albumCardImage} />
                                  <Text numberOfLines={1} style={styles.albumCardTitle}>
                                    {album.title}
                                  </Text>
                                  <Text numberOfLines={1} style={styles.albumCardSubtitle}>
                                    {album.year} • {album.artist}
                                  </Text>
                                </TouchableOpacity>
                              ))}
                            </ScrollView>
                          </View>
                        )}

                        <View style={styles.songsHeaderRow}>
                          <Music size={16} color={PALETTE.zincMuted} />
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
                          onPress={() => handleTrackPress(item, results, 'catalog')}
                          onMorePress={(t) => setSelectedMenuTrack(t)}
                        />
                      );
                    }}
                  />
                )}

                {!isLoading && !searchError && results.length === 0 && (
                  <View style={styles.emptyContainer}>
                    <Disc3 size={44} color={PALETTE.zincMuted} />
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
            <ActivityIndicator size="large" color={PALETTE.coralAccent} />
            <Text style={styles.loadingAlbumText}>
              {isLoadingArtist ? 'Membuka Profil Artis...' : 'Memuat trek album...'}
            </Text>
          </View>
        )}
      </View>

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
    paddingHorizontal: 18,
  },
  screenTitle: {
    fontSize: 25,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.5,
  },
  screenSubtitle: {
    fontSize: 13.5,
    color: PALETTE.zincMuted,
    marginTop: 4,
    marginBottom: 16,
  },
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 4,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    marginBottom: 18,
  },
  searchBarFocused: {
    borderColor: PALETTE.coralAccent,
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
    paddingBottom: 144,
  },
  loadingHintText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: PALETTE.zincMuted,
    marginBottom: 8,
  },
  stateCard: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  stateTitle: {
    marginTop: 10,
    fontSize: 15,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  stateBody: {
    marginTop: 4,
    fontSize: 13,
    color: PALETTE.zincMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryBtn: {
    marginTop: 14,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: PALETTE.coralInk,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    marginLeft: 8,
    letterSpacing: -0.2,
  },
  initialTracksSection: {
    marginBottom: 26,
  },
  genresSection: {
    marginBottom: 20,
  },
  genresGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  genreCard: {
    width: GENRE_CARD_WIDTH,
    minHeight: 84,
    borderRadius: 12,
    padding: 12,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    justifyContent: 'space-between',
  },
  genreTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  genreIndexText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: PALETTE.coralAccent,
    fontVariant: ['tabular-nums'],
  },
  genreAccentTick: {
    width: 14,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  genreCardTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  genreCardSub: {
    fontSize: 11.5,
    color: PALETTE.zincMuted,
    fontWeight: '500',
    marginTop: 2,
  },
  listContent: {
    paddingBottom: 144,
  },
  artistsSection: {
    marginBottom: 22,
  },
  artistsScroll: {
    paddingRight: 16,
  },
  artistCircleCard: {
    alignItems: 'center',
    width: 96,
    marginRight: 14,
    minHeight: 44,
  },
  artistCircleWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    overflow: 'hidden',
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  artistCircleImage: {
    width: '100%',
    height: '100%',
  },
  artistCircleName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PALETTE.textPrimary,
    textAlign: 'center',
    marginTop: 8,
    width: '100%',
  },
  artistTagText: {
    fontSize: 11,
    color: PALETTE.zincMuted,
    fontWeight: '600',
    marginTop: 2,
  },
  artistHeroBanner: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: PALETTE.editorialSurface,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  artistHeroBannerImage: {
    width: '100%',
    height: 200,
  },
  artistHeroOverlay: {
    padding: 16,
    backgroundColor: PALETTE.editorialSurface,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  verifiedText: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.coralAccent,
    marginLeft: 6,
  },
  artistHeroTitle: {
    fontSize: 25,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.5,
  },
  artistHeroSub: {
    fontSize: 12.5,
    color: PALETTE.zincMuted,
    marginTop: 4,
  },
  artistPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: PALETTE.coralAccent,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    marginTop: 14,
  },
  artistPlayBtnText: {
    color: PALETTE.coralInk,
    fontWeight: '800',
    fontSize: 13.5,
    marginLeft: 8,
  },
  artistTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trackIndexNumber: {
    width: 24,
    fontSize: 13.5,
    fontWeight: '700',
    color: PALETTE.zincMuted,
    textAlign: 'center',
    marginRight: 4,
    fontVariant: ['tabular-nums'],
  },
  albumsSection: {
    marginBottom: 16,
  },
  albumsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  albumsHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PALETTE.textPrimary,
    marginLeft: 8,
  },
  albumsScroll: {
    paddingRight: 16,
  },
  albumCard: {
    width: 120,
    marginRight: 12,
    minHeight: 44,
  },
  albumCardImage: {
    width: 120,
    height: 120,
    borderRadius: 10,
    backgroundColor: PALETTE.editorialSurface,
    marginBottom: 6,
  },
  albumCardTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  albumCardSubtitle: {
    fontSize: 11,
    color: PALETTE.zincMuted,
    marginTop: 2,
  },
  songsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 8,
  },
  songsHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.zincMuted,
    marginLeft: 6,
  },
  albumDetailContainer: {
    flex: 1,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    marginBottom: 10,
  },
  backBtnText: {
    fontSize: 14,
    color: PALETTE.coralAccent,
    fontWeight: '700',
    marginLeft: 4,
  },
  albumDetailHeader: {
    flexDirection: 'row',
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    alignItems: 'center',
  },
  albumDetailImage: {
    width: 90,
    height: 90,
    borderRadius: 10,
  },
  albumDetailInfo: {
    flex: 1,
    marginLeft: 14,
  },
  albumDetailTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  albumDetailArtist: {
    fontSize: 13,
    color: PALETTE.coralAccent,
    marginTop: 4,
    fontWeight: '600',
  },
  albumDetailCount: {
    fontSize: 12,
    color: PALETTE.zincMuted,
    marginTop: 4,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: PALETTE.textPrimary,
    marginTop: 14,
  },
  emptyDesc: {
    fontSize: 13,
    color: PALETTE.zincMuted,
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
    backgroundColor: 'rgba(9, 8, 13, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingAlbumText: {
    fontSize: 14,
    color: PALETTE.textPrimary,
    fontWeight: '600',
    marginTop: 12,
  },
});
