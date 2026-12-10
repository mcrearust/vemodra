import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  BackHandler,
  Animated,
  Easing,
} from 'react-native';
import Image from '../common/ArtworkImage';
import { StatusBar } from 'expo-status-bar';
import {
  ChevronLeft,
  Play,
  CheckCircle2,
  Music,
  Disc,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useArtistStore } from '../../store/useArtistStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useProfileStore } from '../../store/useProfileStore';
import {
  MusicSearchService,
  AlbumItem,
} from '../../services/metadata/musicSearchService';
import { Track } from '../../types/music';
import { PALETTE } from '../../theme/colors';
import { TrackListItem } from '../player/TrackListItem';
import { TrackMenuModal } from '../player/TrackMenuModal';
import { FloatingMiniPlayer } from '../player/FloatingMiniPlayer';
import { PlayerManager } from '../../services/audio/playerManager';

const isArtistMatchClient = (songArtist: string, targetArtist: string): boolean => {
  if (!songArtist || !targetArtist) return true;
  const s = songArtist.toLowerCase().trim();
  const t = targetArtist.toLowerCase().trim();
  if (s === t) return true;
  if (t === 'cas' || t === 'cigarettes after sex') {
    return s.includes('cigarettes after sex') || s === 'cas' || /\bcas\b/i.test(s);
  }
  if (t === 'the weeknd' || t === 'weeknd') {
    return s.includes('weeknd');
  }
  if (t.length <= 3) {
    try {
      return new RegExp(`\\b${t}\\b`, 'i').test(s);
    } catch {
      return s === t;
    }
  }
  return s.includes(t) || t.includes(s);
};

export const ArtistProfileModal: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { isOpen, artistName, artistId, closeArtist } = useArtistStore();
  const { currentTrack, isPlaying, playTrack } = usePlayerStore();

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [artistDetails, setArtistDetails] = useState<{
    id: string;
    name: string;
    artwork: string;
    tracks: Track[];
    albums: AlbumItem[];
  } | null>(null);

  const [selectedAlbum, setSelectedAlbum] = useState<{
    id: string;
    title: string;
    artist: string;
    artwork: string;
    year: string;
    tracks: Track[];
  } | null>(null);
  const [isLoadingAlbum, setIsLoadingAlbum] = useState<boolean>(false);

  const [shouldRender, setShouldRender] = useState<boolean>(false);
  const modalTranslateY = useRef(new Animated.Value(56)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(1)).current;

  const [selectedMenuTrack, setSelectedMenuTrack] = useState<Track | null>(null);
  const { refreshProfileSongs } = useProfileStore();

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      modalTranslateY.setValue(52);
      modalOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(modalTranslateY, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(modalOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (shouldRender) {
      Animated.parallel([
        Animated.timing(modalTranslateY, {
          toValue: 56,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(modalOpacity, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setShouldRender(false);
      });
    }
  }, [isOpen]);

  useEffect(() => {
    contentOpacity.setValue(0.35);
    Animated.timing(contentOpacity, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [selectedAlbum?.id]);

  useEffect(() => {
    if (isOpen && artistName) {
      loadArtistData(artistName, artistId || undefined);
    } else {
      setArtistDetails(null);
      setSelectedAlbum(null);
    }
  }, [isOpen, artistName, artistId]);

  const loadArtistData = async (name: string, id?: string) => {
    setIsLoading(true);
    setSelectedAlbum(null);
    try {
      const data = await MusicSearchService.getArtistDetails(id, name);
      if (data && data.tracks && data.tracks.length > 0) {
        const canonicalName = data.name || name;
        const matchedTracks = data.tracks.filter((t) => isArtistMatchClient(t.artist, canonicalName));
        setArtistDetails({
          id: data.id,
          name: canonicalName,
          artwork:
            data.artwork ||
            'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=800&q=80',
          tracks: matchedTracks,
          albums: (data.albums || []).filter((a) => isArtistMatchClient(a.artist, canonicalName)),
        });
        if (matchedTracks.length > 0) {
          PlayerManager.prewarmTracks(matchedTracks);
        }
      } else {
        const searchRes = await MusicSearchService.searchWithAlbums(name);
        const matchedTracks = searchRes.tracks.filter((t) => isArtistMatchClient(t.artist, name));
        setArtistDetails({
          id: id || `art_${encodeURIComponent(name)}`,
          name: name,
          artwork:
            (searchRes.artists && searchRes.artists[0]?.artwork) ||
            'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=800&q=80',
          tracks: matchedTracks,
          albums: searchRes.albums.filter((a) => isArtistMatchClient(a.artist, name)),
        });
        if (matchedTracks.length > 0) {
          PlayerManager.prewarmTracks(matchedTracks);
        }
      }
    } catch (e) {
      console.warn('[ArtistProfileModal] Failed to load artist:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectAlbum = async (album: AlbumItem) => {
    setIsLoadingAlbum(true);
    try {
      const albumData = await MusicSearchService.getAlbumTracks(album.id, album.title, album.artist);
      if (albumData && albumData.tracks && albumData.tracks.length > 0) {
        setSelectedAlbum({
          id: album.id,
          title: albumData.title || album.title,
          artist: albumData.artist || album.artist,
          artwork: albumData.artwork || album.artwork,
          year: String(album.year || 'Album'),
          tracks: albumData.tracks,
        });
        PlayerManager.prewarmTracks(albumData.tracks);
      } else {
        const searchRes = await MusicSearchService.searchWithAlbums(`${album.title} ${album.artist}`);
        setSelectedAlbum({
          id: album.id,
          title: album.title,
          artist: album.artist,
          artwork: album.artwork,
          year: String(album.year || 'Album'),
          tracks: searchRes.tracks,
        });
      }
    } catch (e) {
      console.warn('[ArtistProfileModal] Failed to load album:', e);
    } finally {
      setIsLoadingAlbum(false);
    }
  };

  const handlePlayAll = () => {
    if (selectedAlbum && selectedAlbum.tracks.length > 0) {
      playTrack(selectedAlbum.tracks[0], selectedAlbum.tracks, 'album');
    } else if (artistDetails && artistDetails.tracks.length > 0) {
      playTrack(artistDetails.tracks[0], artistDetails.tracks, 'catalog');
    }
  };

  const handleBack = () => {
    if (selectedAlbum) {
      setSelectedAlbum(null);
    } else {
      closeArtist();
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedMenuTrack) {
        setSelectedMenuTrack(null);
        return true;
      }
      if (selectedAlbum) {
        setSelectedAlbum(null);
        return true;
      }
      closeArtist();
      return true;
    });
    return () => sub.remove();
  }, [isOpen, selectedMenuTrack, selectedAlbum, closeArtist]);

  if (!shouldRender) return null;

  return (
    <Animated.View
      style={[
        styles.fullscreenOverlay,
        {
          opacity: modalOpacity,
          transform: [{ translateY: modalTranslateY }],
        },
      ]}
    >
      <View style={[styles.root, { paddingTop: insets.top || (Platform.OS === 'android' ? 36 : 44) }]}>
        <StatusBar style="light" />

        {/* Obsidian Header Navigation */}
        <View style={styles.topNav}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
            style={styles.backBtn}
          >
            <ChevronLeft size={22} color={PALETTE.coralAccent} />
            <Text style={styles.backBtnText}>
              {selectedAlbum ? `Kembali ke ${artistDetails?.name || 'Artis'}` : 'Kembali'}
            </Text>
          </TouchableOpacity>
        </View>

        <Animated.View style={{ flex: 1, opacity: contentOpacity }}>
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={PALETTE.coralAccent} />
            <Text style={styles.loadingText}>Memuat profil {artistName}...</Text>
          </View>
        ) : selectedAlbum ? (
          /* Album Detail View in Obsidian & Coral-Orange */
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.albumHeroCard}>
              <Image source={{ uri: selectedAlbum.artwork }} style={styles.albumCoverImage} />
              <Text numberOfLines={2} style={styles.albumTitleText}>
                {selectedAlbum.title}
              </Text>
              <Text style={styles.albumMetaText}>
                {selectedAlbum.artist} · {selectedAlbum.year}
              </Text>
              <Text style={styles.albumTrackCountText}>
                {selectedAlbum.tracks.length} Trek Lagu
              </Text>

              {selectedAlbum.tracks.length > 0 && (
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={handlePlayAll}
                  accessibilityRole="button"
                  style={styles.playAllBtn}
                >
                  <Play size={17} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
                  <Text style={styles.playAllBtnText}>Putar Semua</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.trackListContainer}>
              {selectedAlbum.tracks.map((item, index) => {
                const isActive = currentTrack?.id === item.id;
                return (
                  <View key={`${item.id}_${index}`} style={styles.trackRow}>
                    <Text style={[styles.trackIndex, isActive && styles.trackIndexActive]}>
                      {index + 1}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <TrackListItem
                        track={item}
                        isActive={isActive}
                        isPlaying={isActive && isPlaying}
                        onPress={() => playTrack(item, selectedAlbum.tracks, 'album')}
                        onMorePress={(t) => setSelectedMenuTrack(t)}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
            <View style={{ height: 110 }} />
          </ScrollView>
        ) : artistDetails ? (
          /* Artist / Band Profile View in Obsidian & Coral-Orange */
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.artistHeroBanner}>
              <Image
                source={{ uri: artistDetails.artwork }}
                style={styles.artistHeroBannerImage}
              />
              <LinearGradient
                colors={['rgba(9, 8, 13, 0.08)', 'rgba(9, 8, 13, 0.72)', PALETTE.base]}
                locations={[0, 0.56, 1]}
                style={styles.artistHeroOverlay}
              >
                <View style={styles.verifiedRow}>
                  <CheckCircle2 size={15} color={PALETTE.coralAccent} fill={PALETTE.coralAccent} />
                  <Text style={styles.verifiedText}>Artis Terverifikasi</Text>
                </View>

                <Text numberOfLines={2} style={styles.artistHeroTitle}>
                  {artistDetails.name}
                </Text>

                <Text style={styles.artistHeroSub}>
                  {artistDetails.tracks.length} Lagu Populer · Katalog Resmi
                </Text>

                {artistDetails.tracks.length > 0 && (
                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={handlePlayAll}
                    accessibilityRole="button"
                    style={styles.playAllBtn}
                  >
                    <Play size={17} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
                    <Text style={styles.playAllBtnText}>Putar Semua</Text>
                  </TouchableOpacity>
                )}
              </LinearGradient>
            </View>

            {/* Section: Lagu Populer */}
            <View style={styles.sectionHeaderRow}>
              <Music size={17} color={PALETTE.coralAccent} />
              <Text style={styles.sectionHeaderTitle}>Lagu Populer</Text>
            </View>

            <View style={styles.trackListContainer}>
              {artistDetails.tracks.map((item, index) => {
                const isActive = currentTrack?.id === item.id;
                return (
                  <View key={`${item.id}_${index}`} style={styles.trackRow}>
                    <Text style={[styles.trackIndex, isActive && styles.trackIndexActive]}>
                      {index + 1}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <TrackListItem
                        track={item}
                        isActive={isActive}
                        isPlaying={isActive && isPlaying}
                        onPress={() => playTrack(item, artistDetails.tracks, 'catalog')}
                        onMorePress={(t) => setSelectedMenuTrack(t)}
                      />
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Section: Album & Diskografi */}
            {artistDetails.albums.length > 0 && (
              <View style={styles.albumSectionContainer}>
                <View style={styles.sectionHeaderRow}>
                  <Disc size={17} color={PALETTE.coralAccent} />
                  <Text style={styles.sectionHeaderTitle}>Album & Diskografi</Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.albumsScroll}
                >
                  {artistDetails.albums.map((album) => (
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

            <View style={{ height: 110 }} />
          </ScrollView>
        ) : (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>Tidak dapat menemukan profil artis</Text>
          </View>
        )}
        </Animated.View>

        {isLoadingAlbum && (
          <View style={styles.albumLoadingOverlay}>
            <ActivityIndicator size="large" color={PALETTE.coralAccent} />
            <Text style={styles.loadingText}>Membuka daftar lagu album...</Text>
          </View>
        )}

        <FloatingMiniPlayer bottomOffset={Math.max(insets.bottom, 16)} />

        <TrackMenuModal
          track={selectedMenuTrack}
          visible={Boolean(selectedMenuTrack)}
          onClose={() => {
            setSelectedMenuTrack(null);
            refreshProfileSongs();
          }}
          asOverlay={true}
        />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  fullscreenOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: PALETTE.base,
    zIndex: 9997,
    elevation: 28,
  },
  root: {
    flex: 1,
    backgroundColor: PALETTE.base,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    zIndex: 10,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  backBtnText: {
    color: PALETTE.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: PALETTE.zincSoft,
    fontSize: 14,
    fontWeight: '600',
  },
  albumLoadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(9, 8, 13, 0.84)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    zIndex: 40,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  artistHeroBanner: {
    width: '100%',
    height: 300,
    position: 'relative',
    marginBottom: 14,
    backgroundColor: PALETTE.editorialSurface,
  },
  artistHeroBannerImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  artistHeroOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingBottom: 18,
    paddingTop: 52,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  verifiedText: {
    color: PALETTE.coralAccent,
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  artistHeroTitle: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -0.6,
    marginBottom: 4,
  },
  artistHeroSub: {
    color: PALETTE.zincSoft,
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 16,
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    gap: 8,
    backgroundColor: PALETTE.coralAccent,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 24,
  },
  playAllBtnText: {
    color: PALETTE.coralInk,
    fontSize: 14,
    fontWeight: '800',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    marginTop: 16,
    marginBottom: 12,
  },
  sectionHeaderTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  trackListContainer: {
    paddingHorizontal: 12,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  trackIndex: {
    width: 28,
    textAlign: 'center',
    color: PALETTE.zincMuted,
    fontSize: 13.5,
    fontWeight: '700',
    marginLeft: 4,
    fontVariant: ['tabular-nums'],
  },
  trackIndexActive: {
    color: PALETTE.coralAccent,
  },
  albumSectionContainer: {
    marginTop: 18,
  },
  albumsScroll: {
    paddingHorizontal: 20,
    gap: 14,
    paddingBottom: 8,
  },
  albumCard: {
    width: 144,
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 14,
    padding: 8,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  albumCardImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    backgroundColor: '#1E1B26',
    marginBottom: 8,
  },
  albumCardTitle: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  albumCardSubtitle: {
    color: PALETTE.zincSoft,
    fontSize: 12,
    marginTop: 2,
  },
  albumHeroCard: {
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 18,
    paddingVertical: 22,
    paddingHorizontal: 20,
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  albumCoverImage: {
    width: 196,
    height: 196,
    borderRadius: 16,
    marginBottom: 16,
    backgroundColor: '#1E1B26',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  albumTitleText: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 4,
    letterSpacing: -0.3,
  },
  albumMetaText: {
    color: PALETTE.coralAccent,
    fontSize: 14.5,
    fontWeight: '700',
    marginBottom: 4,
  },
  albumTrackCountText: {
    color: PALETTE.zincSoft,
    fontSize: 12.5,
    marginBottom: 16,
  },
});
