import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  BackHandler,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';
import Image from '../common/ArtworkImage';
import { StatusBar } from 'expo-status-bar';
import {
  ChevronLeft,
  Play,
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
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';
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
  const reduceMotionRef = useRef(false);

  const [selectedMenuTrack, setSelectedMenuTrack] = useState<Track | null>(null);
  const { refreshProfileSongs } = useProfileStore();

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        reduceMotionRef.current = Boolean(enabled);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      if (reduceMotionRef.current) {
        modalTranslateY.setValue(0);
        modalOpacity.setValue(1);
        return;
      }
      modalTranslateY.setValue(48);
      modalOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(modalTranslateY, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(modalOpacity, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (shouldRender) {
      if (reduceMotionRef.current) {
        setShouldRender(false);
        return;
      }
      Animated.parallel([
        Animated.timing(modalTranslateY, {
          toValue: 48,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(modalOpacity, {
          toValue: 0,
          duration: 160,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setShouldRender(false);
      });
    }
  }, [isOpen]);

  useEffect(() => {
    if (reduceMotionRef.current) {
      contentOpacity.setValue(1);
      return;
    }
    contentOpacity.setValue(0.4);
    Animated.timing(contentOpacity, {
      toValue: 1,
      duration: 200,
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

        <View style={styles.topNav}>
          <TouchableOpacity
            activeOpacity={0.76}
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
            style={styles.backBtn}
          >
            <ChevronLeft size={22} color={PALETTE.steelAccent} />
            <Text style={styles.backBtnText}>
              {selectedAlbum ? `Kembali ke ${artistDetails?.name || 'Artis'}` : 'Kembali'}
            </Text>
          </TouchableOpacity>
        </View>

        <Animated.View style={{ flex: 1, opacity: contentOpacity }}>
          {isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={PALETTE.accent} />
              <Text style={styles.loadingText}>Memuat profil {artistName}...</Text>
            </View>
          ) : selectedAlbum ? (
            <FlatList
              data={selectedAlbum.tracks}
              keyExtractor={(item, idx) => `${item.id}_${idx}`}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
              ListHeaderComponent={
                <View style={styles.albumHeroCard}>
                  <Image
                    source={{ uri: selectedAlbum.artwork }}
                    style={styles.albumCoverImage}
                    alt={`Sampul album ${selectedAlbum.title}`}
                  />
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
                      <Play size={17} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
                      <Text style={styles.playAllBtnText}>Putar Semua</Text>
                    </TouchableOpacity>
                  )}
                </View>
              }
              renderItem={({ item, index }) => {
                const isActive = currentTrack?.id === item.id;
                return (
                  <View style={styles.trackRow}>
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
              }}
              ListFooterComponent={<View style={{ height: 110 }} />}
            />
          ) : artistDetails ? (
            <FlatList
              data={artistDetails.tracks}
              keyExtractor={(item, idx) => `${item.id}_${idx}`}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
              ListHeaderComponent={
                <View>
                  <View style={styles.artistHeroBanner}>
                    <Image
                      source={{ uri: artistDetails.artwork }}
                      style={styles.artistHeroBannerImage}
                      alt={`Foto ${artistDetails.name}`}
                    />
                    <LinearGradient
                      colors={['rgba(11, 13, 16, 0.12)', 'rgba(11, 13, 16, 0.72)', PALETTE.base]}
                      locations={[0, 0.56, 1]}
                      style={styles.artistHeroOverlay}
                    >
                      <Text style={styles.artistCategoryText}>Artis</Text>

                      <Text numberOfLines={2} style={styles.artistHeroTitle}>
                        {artistDetails.name}
                      </Text>

                      <Text style={styles.artistHeroSub}>
                        {artistDetails.tracks.length} Lagu Populer
                      </Text>

                      {artistDetails.tracks.length > 0 && (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={handlePlayAll}
                          accessibilityRole="button"
                          style={styles.playAllBtn}
                        >
                          <Play size={17} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
                          <Text style={styles.playAllBtnText}>Putar Semua</Text>
                        </TouchableOpacity>
                      )}
                    </LinearGradient>
                  </View>

                  <View style={styles.sectionHeaderRow}>
                    <Music size={17} color={PALETTE.steelAccent} />
                    <Text style={styles.sectionHeaderTitle}>Lagu Populer</Text>
                  </View>
                </View>
              }
              renderItem={({ item, index }) => {
                const isActive = currentTrack?.id === item.id;
                return (
                  <View style={styles.trackRow}>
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
              }}
              ListFooterComponent={
                <View>
                  {artistDetails.albums.length > 0 && (
                    <View style={styles.albumSectionContainer}>
                      <View style={styles.sectionHeaderRow}>
                        <Disc size={17} color={PALETTE.steelAccent} />
                        <Text style={styles.sectionHeaderTitle}>Album & Diskografi</Text>
                      </View>
                      <FlatList
                        horizontal
                        data={artistDetails.albums}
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
                  )}
                  <View style={{ height: 110 }} />
                </View>
              }
            />
          ) : (
            <View style={styles.loadingContainer}>
              <Text style={styles.loadingText}>Tidak dapat menemukan profil artis</Text>
            </View>
          )}
        </Animated.View>

        {isLoadingAlbum && (
          <View style={styles.albumLoadingOverlay}>
            <ActivityIndicator size="large" color={PALETTE.accent} />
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
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    zIndex: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    gap: 6,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.full,
  },
  backBtnText: {
    color: PALETTE.textPrimary,
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  pressed: {
    opacity: 0.72,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.md,
  },
  loadingText: {
    color: PALETTE.textSecondary,
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.medium,
  },
  albumLoadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(11, 13, 16, 0.84)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.md,
    zIndex: 40,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  artistHeroBanner: {
    width: '100%',
    height: 300,
    position: 'relative',
    marginBottom: SPACING.md,
    backgroundColor: PALETTE.surface,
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
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.lg,
    paddingTop: 52,
  },
  artistCategoryText: {
    color: PALETTE.textSecondary,
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    marginBottom: SPACING.xs,
  },
  artistHeroTitle: {
    color: PALETTE.textPrimary,
    fontSize: 30,
    fontWeight: TYPE_WEIGHT.bold,
    letterSpacing: -0.6,
    marginBottom: SPACING.xs,
  },
  artistHeroSub: {
    color: PALETTE.textSecondary,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.medium,
    marginBottom: SPACING.lg,
    fontVariant: ['tabular-nums'],
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 48,
    gap: SPACING.sm,
    backgroundColor: PALETTE.accent,
    paddingHorizontal: 22,
    borderRadius: RADIUS.full,
  },
  playAllBtnText: {
    color: PALETTE.accentInk,
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.bold,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
    marginTop: SPACING.lg,
    marginBottom: SPACING.md,
  },
  sectionHeaderTitle: {
    color: PALETTE.textPrimary,
    fontSize: 18,
    fontWeight: TYPE_WEIGHT.bold,
    letterSpacing: -0.2,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    marginBottom: 4,
  },
  trackIndex: {
    width: 28,
    textAlign: 'center',
    color: PALETTE.textMuted,
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.semibold,
    marginLeft: 4,
    fontVariant: ['tabular-nums'],
  },
  trackIndexActive: {
    color: PALETTE.steelAccent,
  },
  albumSectionContainer: {
    marginTop: SPACING.lg,
  },
  albumsScroll: {
    paddingHorizontal: SPACING.xl,
    gap: 14,
    paddingBottom: SPACING.sm,
  },
  albumCard: {
    width: 144,
    minHeight: 48,
  },
  albumCardImage: {
    width: 144,
    height: 144,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surfaceElevated,
    marginBottom: SPACING.sm,
  },
  albumCardTitle: {
    color: PALETTE.textPrimary,
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  albumCardSubtitle: {
    color: PALETTE.textMuted,
    fontSize: 12,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  albumHeroCard: {
    alignItems: 'center',
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.lg,
    marginBottom: SPACING.lg,
    paddingVertical: 22,
    paddingHorizontal: SPACING.xl,
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  albumCoverImage: {
    width: 196,
    height: 196,
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.lg,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  albumTitleText: {
    color: PALETTE.textPrimary,
    fontSize: 21,
    fontWeight: TYPE_WEIGHT.bold,
    textAlign: 'center',
    marginBottom: SPACING.xs,
    letterSpacing: -0.3,
  },
  albumMetaText: {
    color: PALETTE.textSecondary,
    fontSize: 14.5,
    fontWeight: TYPE_WEIGHT.semibold,
    marginBottom: SPACING.xs,
  },
  albumTrackCountText: {
    color: PALETTE.textMuted,
    fontSize: 12.5,
    marginBottom: SPACING.lg,
    fontVariant: ['tabular-nums'],
  },
});
