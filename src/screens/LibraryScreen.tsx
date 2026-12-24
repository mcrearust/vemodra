import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Modal,
  TextInput,
  Alert,
  Pressable,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  Platform,
  StatusBar,
  KeyboardAvoidingView,
} from 'react-native';
import Image from '../components/common/ArtworkImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Plus,
  ListMusic,
  Heart,
  ListPlus,
  Play,
  Trash2,
  Check,
  X,
  ChevronLeft,
  ExternalLink,
  Camera,
  ImagePlus,
  Pencil,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { SpotifyLogo } from '../components/common/SpotifyLogo';
import { GradientBackground } from '../components/common/GradientBackground';
import { FocusTransitionView } from '../components/common/FocusTransitionView';
import { TrackListItem } from '../components/player/TrackListItem';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { PlayerManager } from '../services/audio/playerManager';
import { DatabaseService } from '../services/storage/database';
import { MusicSearchService } from '../services/metadata/musicSearchService';
import { Playlist, Track } from '../types/music';
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../theme/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_ITEM_SIZE = (SCREEN_WIDTH - 32 - 12) / 2;

interface LibraryScreenProps {
  route?: {
    params?: {
      initialTab?: 'playlists' | 'liked' | 'local';
    };
  };
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({ route }) => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const playlistsListRef = useRef<FlatList<Playlist>>(null);
  const playlistTracksListRef = useRef<FlatList<Track>>(null);
  const likedTracksListRef = useRef<FlatList<Track>>(null);
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 20
  );

  const [isActionSheetOpen, setIsActionSheetOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSpotifyModalOpen, setIsSpotifyModalOpen] = useState(false);

  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [newPlaylistCoverUri, setNewPlaylistCoverUri] = useState<string | null>(null);
  const [spotifyUrl, setSpotifyUrl] = useState('');
  const [isImportingSpotify, setIsImportingSpotify] = useState(false);
  const [importStatusText, setImportStatusText] = useState('');

  const [viewingLiked, setViewingLiked] = useState(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<Track[]>([]);
  const [isLoadingPlaylistTracks, setIsLoadingPlaylistTracks] = useState(false);
  const [isEditingPlaylistTitle, setIsEditingPlaylistTitle] = useState(false);
  const [editingPlaylistTitleValue, setEditingPlaylistTitleValue] = useState('');

  const {
    playlists,
    likedSongs,
    createPlaylist,
    deletePlaylist,
    updatePlaylist,
    updatePlaylistCover,
    refreshLibrary,
  } = useLibraryStore();

  const { currentTrack, isPlaying, playTrack, togglePlayPause, toggleLikeCurrentTrack } = usePlayerStore();

  useEffect(() => {
    if (route?.params?.initialTab === 'liked') {
      setViewingLiked(true);
      setSelectedPlaylist(null);
      navigation.setParams({ initialTab: undefined });
    }
  }, [route?.params?.initialTab, navigation]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        playlistsListRef.current?.scrollToOffset({ offset: 0, animated: false });
        playlistTracksListRef.current?.scrollToOffset({ offset: 0, animated: false });
        likedTracksListRef.current?.scrollToOffset({ offset: 0, animated: false });
        setSelectedPlaylist(null);
        setViewingLiked(false);
        setIsActionSheetOpen(false);
      };
    }, [])
  );

  useEffect(() => {
    if (viewingLiked && likedSongs.length > 0) {
      PlayerManager.prewarmTracks(likedSongs);
    }
  }, [viewingLiked, likedSongs.length]);

  useEffect(() => {
    if (selectedPlaylist?.id && playlistTracks.length > 0) {
      PlayerManager.prewarmTracks(playlistTracks);
    }
  }, [selectedPlaylist?.id, playlistTracks.length]);

  const pickImageFromDevice = async (): Promise<string | null> => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Izin Galeri', 'Aplikasi membutuhkan izin akses galeri untuk memilih foto sampul playlist.');
        return null;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        return res.assets[0].uri;
      }
      return null;
    } catch {
      Alert.alert('Gagal', 'Tidak dapat mengambil foto dari galeri perangkat.');
      return null;
    }
  };

  const handlePickCoverForNewPlaylist = async () => {
    const uri = await pickImageFromDevice();
    if (uri) {
      setNewPlaylistCoverUri(uri);
    }
  };

  const handleChangePlaylistCover = async () => {
    if (!selectedPlaylist) return;
    const uri = await pickImageFromDevice();
    if (uri) {
      await updatePlaylistCover(selectedPlaylist.id, uri);
      setSelectedPlaylist((prev) => (prev ? { ...prev, coverUri: uri } : null));
    }
  };

  const handleOpenPlaylist = async (pl: Playlist) => {
    setIsEditingPlaylistTitle(false);
    setSelectedPlaylist(pl);
    setViewingLiked(false);
    setIsLoadingPlaylistTracks(true);
    try {
      const tracks = await DatabaseService.getPlaylistTracks(pl.id);
      setPlaylistTracks(tracks);

      if (pl.coverUri && tracks.some((t) => t.artwork === pl.coverUri)) {
        setTimeout(async () => {
          let hasUpdates = false;
          const updatedTracks = [...tracks];
          let resolveBudget = 8;
          for (let i = 0; i < updatedTracks.length; i++) {
            if (resolveBudget <= 0) break;
            const t = updatedTracks[i];
            if (t.artwork === pl.coverUri) {
              resolveBudget -= 1;
              try {
                const res = await MusicSearchService.resolveArtwork(t.title, t.artist);
                if (res?.artwork && !res.artwork.includes('unsplash.com')) {
                  t.artwork = res.artwork;
                  if (res.album) t.album = res.album;
                  await DatabaseService.updatePlaylistTrackArtwork(pl.id, t.id, res.artwork, res.album);
                  hasUpdates = true;
                }
              } catch {}
            }
          }
          if (hasUpdates) {
            setPlaylistTracks([...updatedTracks]);
          }
        }, 150);
      }
    } catch {
      setPlaylistTracks([]);
    } finally {
      setIsLoadingPlaylistTracks(false);
    }
  };

  const handleStartEditPlaylistTitle = () => {
    if (!selectedPlaylist) return;
    setEditingPlaylistTitleValue(selectedPlaylist.name);
    setIsEditingPlaylistTitle(true);
  };

  const handleSavePlaylistTitle = async () => {
    if (!selectedPlaylist) return;
    const trimmed = editingPlaylistTitleValue.trim();
    if (!trimmed) {
      Alert.alert('Perhatian', 'Nama playlist tidak boleh kosong.');
      return;
    }
    try {
      await updatePlaylist(selectedPlaylist.id, trimmed, selectedPlaylist.description || '');
      setSelectedPlaylist((prev) => (prev ? { ...prev, name: trimmed } : null));
      setIsEditingPlaylistTitle(false);
    } catch {
      Alert.alert('Gagal', 'Gagal memperbarui nama playlist.');
    }
  };

  const handleCancelEditPlaylistTitle = () => {
    setIsEditingPlaylistTitle(false);
    setEditingPlaylistTitleValue('');
  };

  const handlePlayAllPlaylist = () => {
    if (playlistTracks.length > 0) {
      playTrack(playlistTracks[0], playlistTracks, 'playlist');
    }
  };

  const handlePlayAllLiked = () => {
    if (likedSongs.length > 0) {
      playTrack(likedSongs[0], likedSongs, 'liked');
    }
  };

  const handleTrackPress = (track: Track, list: Track[], sourceType: 'playlist' | 'liked') => {
    if (currentTrack?.id === track.id) {
      togglePlayPause();
      return;
    }
    playTrack(track, list, sourceType);
  };

  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) {
      Alert.alert('Perhatian', 'Nama playlist tidak boleh kosong.');
      return;
    }
    await createPlaylist(newPlaylistName.trim(), newPlaylistDesc.trim(), newPlaylistCoverUri || undefined);
    setNewPlaylistName('');
    setNewPlaylistDesc('');
    setNewPlaylistCoverUri(null);
    setIsCreateModalOpen(false);
  };

  const handleImportSpotify = async () => {
    const rawUrl = spotifyUrl.trim();
    if (!rawUrl) {
      Alert.alert('Perhatian', 'Silakan tempel tautan playlist Spotify terlebih dahulu.');
      return;
    }

    setIsImportingSpotify(true);
    setImportStatusText('Menghubungi Spotify...');

    try {
      const result = await MusicSearchService.importSpotifyPlaylist(rawUrl, (progress) => {
        if (progress.stage === 'fetching') {
          const totalLabel = progress.total > 0 ? ` / ${progress.total}` : '';
          setImportStatusText(`Mengambil daftar lagu Spotify (${progress.current}${totalLabel})...`);
        } else if (progress.stage === 'mapping') {
          setImportStatusText(`Memetakan lagu ${progress.current} / ${progress.total}...`);
        }
      });

      if (!result || !result.tracks || result.tracks.length === 0) {
        Alert.alert(
          'Gagal Mengimpor',
          'Playlist Spotify tidak ditemukan atau tidak memiliki lagu publik. Pastikan playlist berstatus Publik di Spotify.'
        );
        setIsImportingSpotify(false);
        setImportStatusText('');
        return;
      }

      setImportStatusText(`Menyimpan "${result.name}" (${result.tracks.length} lagu)...`);

      const created = await DatabaseService.createPlaylist(
        result.name,
        result.description || `Diimpor dari Spotify (${result.tracks.length} lagu)`,
        result.coverArt || null
      );

      for (const track of result.tracks) {
        await DatabaseService.addTrackToPlaylist(created.id, track);
      }

      await refreshLibrary();

      setIsSpotifyModalOpen(false);
      setSpotifyUrl('');
      setIsImportingSpotify(false);
      setImportStatusText('');

      Alert.alert(
        'Impor Berhasil',
        `Playlist "${result.name}" berisi ${result.tracks.length} lagu berhasil disimpan ke koleksi Anda.`
      );
    } catch (err: any) {
      setIsImportingSpotify(false);
      setImportStatusText('');
      Alert.alert('Terjadi Kesalahan', err?.message || 'Gagal mengimpor playlist Spotify.');
    }
  };

  const handleDeletePlaylist = (id: string, name: string) => {
    Alert.alert(
      'Hapus Playlist',
      `Apakah Anda yakin ingin menghapus playlist "${name}"?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            if (selectedPlaylist?.id === id) {
              setSelectedPlaylist(null);
            }
            await deletePlaylist(id);
          },
        },
      ]
    );
  };

  const handleClearAllLiked = () => {
    Alert.alert(
      'Kosongkan Favorit',
      'Apakah Anda yakin ingin menghapus semua lagu dari daftar favorit?',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus Semua',
          style: 'destructive',
          onPress: async () => {
            await DatabaseService.clearLikedSongs();
            await refreshLibrary();
            setViewingLiked(false);
          },
        },
      ]
    );
  };

  const handleRemoveLikedSong = async (trackId: string) => {
    await DatabaseService.removeLikedSong(trackId);
    await refreshLibrary();
  };

  const handleRemoveTrackFromPlaylist = async (trackId: string) => {
    if (!selectedPlaylist) return;
    try {
      await DatabaseService.removeTrackFromPlaylist(selectedPlaylist.id, trackId);
      const updated = await DatabaseService.getPlaylistTracks(selectedPlaylist.id);
      setPlaylistTracks(updated);
      await refreshLibrary();
    } catch (err) {
      console.warn('Error removing track from playlist:', err);
    }
  };

  const isLibraryEmpty = playlists.length === 0 && likedSongs.length === 0;
  const isInsideDetail = Boolean(selectedPlaylist || viewingLiked);

  return (
    <GradientBackground preset="midnightFade">
      <FocusTransitionView>
        <View style={[styles.container, { paddingTop: topInset + 12 }]}>
          {!isInsideDetail && (
            <View style={styles.headerRow}>
              <Text style={styles.screenTitle}>Koleksi</Text>

              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => setIsActionSheetOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Tambah playlist atau impor Spotify"
                style={styles.headerAddBtn}
              >
                <Plus size={16} color={PALETTE.accentInk} strokeWidth={2.6} />
                <Text style={styles.headerAddText}>Baru</Text>
              </TouchableOpacity>
            </View>
          )}

          {selectedPlaylist ? (
            <View style={{ flex: 1 }}>
              <View style={styles.playlistDetailHeader}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    setSelectedPlaylist(null);
                    setIsEditingPlaylistTitle(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Kembali ke koleksi"
                  style={styles.backBtn}
                >
                  <ChevronLeft size={22} color={PALETTE.steelAccent} />
                  <Text style={styles.backBtnText}>Kembali ke Koleksi</Text>
                </TouchableOpacity>

                <View style={styles.playlistHeroCard}>
                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={handleChangePlaylistCover}
                    accessibilityRole="button"
                    accessibilityLabel="Ganti foto sampul playlist"
                    style={styles.playlistHeroImageTouch}
                  >
                    {selectedPlaylist.coverUri ? (
                      <Image
                        source={{ uri: selectedPlaylist.coverUri }}
                        style={styles.playlistHeroImage}
                        alt={`Sampul playlist ${selectedPlaylist.name}`}
                      />
                    ) : (
                      <View style={styles.playlistHeroFallback}>
                        <ListMusic size={34} color={PALETTE.textSecondary} />
                      </View>
                    )}
                    <View style={styles.changeCoverBadge}>
                      <Camera size={12} color={PALETTE.textPrimary} />
                      <Text style={styles.changeCoverText}>Ganti</Text>
                    </View>
                  </TouchableOpacity>

                  <View style={styles.playlistHeroInfo}>
                    {isEditingPlaylistTitle ? (
                      <View style={styles.editTitleRow}>
                        <TextInput
                          style={styles.editTitleInput}
                          value={editingPlaylistTitleValue}
                          onChangeText={setEditingPlaylistTitleValue}
                          autoFocus={true}
                          selectTextOnFocus={true}
                          placeholder="Nama playlist..."
                          placeholderTextColor={PALETTE.textMuted}
                          returnKeyType="done"
                          onSubmitEditing={handleSavePlaylistTitle}
                        />
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={handleSavePlaylistTitle}
                          accessibilityRole="button"
                          accessibilityLabel="Simpan nama playlist"
                          style={styles.confirmTitleBtn}
                        >
                          <Check size={16} color={PALETTE.accentInk} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          activeOpacity={0.75}
                          onPress={handleCancelEditPlaylistTitle}
                          accessibilityRole="button"
                          accessibilityLabel="Batal ubah nama"
                          style={styles.cancelTitleBtn}
                        >
                          <X size={16} color={PALETTE.textSecondary} />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={styles.playlistTitleContainer}>
                        <Text style={styles.playlistHeroTitle} numberOfLines={2}>
                          {selectedPlaylist.name}
                        </Text>
                        <TouchableOpacity
                          activeOpacity={0.74}
                          onPress={handleStartEditPlaylistTitle}
                          accessibilityRole="button"
                          accessibilityLabel="Ubah nama playlist"
                          style={styles.editTitleBtn}
                        >
                          <Pencil size={15} color={PALETTE.textSecondary} />
                        </TouchableOpacity>
                      </View>
                    )}
                    <Text style={styles.playlistHeroDesc} numberOfLines={2}>
                      {selectedPlaylist.description || 'Playlist Lokal Vemodra'}
                    </Text>
                    <Text style={styles.playlistHeroCount}>
                      {playlistTracks.length} lagu tersimpan
                    </Text>

                    <View style={styles.heroActionRow}>
                      {playlistTracks.length > 0 && (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={handlePlayAllPlaylist}
                          accessibilityRole="button"
                          accessibilityLabel={`Putar semua lagu di ${selectedPlaylist.name}`}
                          style={styles.playAllBtn}
                        >
                          <Play size={14} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
                          <Text style={styles.playAllBtnText}>Putar Semua</Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => handleDeletePlaylist(selectedPlaylist.id, selectedPlaylist.name)}
                        accessibilityRole="button"
                        accessibilityLabel={`Hapus playlist ${selectedPlaylist.name}`}
                        style={styles.heroDeleteBtn}
                      >
                        <Trash2 size={14} color={PALETTE.destructive} />
                        <Text style={styles.heroDeleteBtnText}>Hapus</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>

              {isLoadingPlaylistTracks ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="large" color={PALETTE.steelAccent} />
                  <Text style={styles.loadingStateText}>Memuat lagu dalam playlist...</Text>
                </View>
              ) : playlistTracks.length === 0 ? (
                <View style={styles.detailEmptyCard}>
                  <ListMusic size={28} color={PALETTE.textMuted} />
                  <Text style={styles.detailEmptyTitle}>Playlist Masih Kosong</Text>
                  <Text style={styles.detailEmptyDesc}>
                    Tambahkan lagu melalui menu 3 titik pada lagu di Beranda atau Cari.
                  </Text>
                </View>
              ) : (
                <FlatList
                  ref={playlistTracksListRef}
                  data={playlistTracks}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={styles.listContent}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  renderItem={({ item }) => {
                    const isActive = currentTrack?.id === item.id;
                    return (
                      <View style={styles.trackItemWithDelete}>
                        <View style={{ flex: 1 }}>
                          <TrackListItem
                            track={item}
                            isActive={isActive}
                            isPlaying={isActive && isPlaying}
                            onPress={() => handleTrackPress(item, playlistTracks, 'playlist')}
                          />
                        </View>
                        <TouchableOpacity
                          activeOpacity={0.72}
                          onPress={() => handleRemoveTrackFromPlaylist(item.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Hapus ${item.title} dari playlist`}
                          style={styles.removeTrackBtn}
                        >
                          <Trash2 size={16} color={PALETTE.destructive} />
                        </TouchableOpacity>
                      </View>
                    );
                  }}
                />
              )}
            </View>
          ) : viewingLiked ? (
            <View style={{ flex: 1 }}>
              <View style={styles.playlistDetailHeader}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => setViewingLiked(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Kembali ke koleksi"
                  style={styles.backBtn}
                >
                  <ChevronLeft size={22} color={PALETTE.steelAccent} />
                  <Text style={styles.backBtnText}>Kembali ke Koleksi</Text>
                </TouchableOpacity>

                <View style={styles.playlistHeroCard}>
                  <View style={styles.playlistHeroFallback}>
                    <Heart size={30} color={PALETTE.accent} fill={PALETTE.accent} />
                  </View>
                  <View style={styles.playlistHeroInfo}>
                    <Text style={styles.playlistHeroTitle}>Lagu Favorit</Text>
                    <Text style={styles.playlistHeroDesc}>
                      Semua lagu yang Anda sukai
                    </Text>
                    <Text style={styles.playlistHeroCount}>
                      {likedSongs.length} lagu tersimpan
                    </Text>

                    <View style={styles.heroActionRow}>
                      {likedSongs.length > 0 && (
                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={handlePlayAllLiked}
                          accessibilityRole="button"
                          accessibilityLabel="Putar semua lagu favorit"
                          style={styles.playAllBtn}
                        >
                          <Play size={14} color={PALETTE.accentInk} fill={PALETTE.accentInk} />
                          <Text style={styles.playAllBtnText}>Putar Semua</Text>
                        </TouchableOpacity>
                      )}
                      {likedSongs.length > 0 && (
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={handleClearAllLiked}
                          accessibilityRole="button"
                          accessibilityLabel="Kosongkan lagu favorit"
                          style={styles.heroDeleteBtn}
                        >
                          <Trash2 size={14} color={PALETTE.destructive} />
                          <Text style={styles.heroDeleteBtnText}>Kosongkan</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                </View>
              </View>

              {likedSongs.length === 0 ? (
                <View style={styles.detailEmptyCard}>
                  <Heart size={28} color={PALETTE.textMuted} />
                  <Text style={styles.detailEmptyTitle}>Belum Ada Lagu Favorit</Text>
                  <Text style={styles.detailEmptyDesc}>
                    Ketuk ikon hati saat memutar lagu untuk menyimpannya di sini.
                  </Text>
                </View>
              ) : (
                <FlatList
                  ref={likedTracksListRef}
                  data={likedSongs}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={styles.listContent}
                  showsVerticalScrollIndicator={false}
                  renderItem={({ item }) => {
                    const isActive = currentTrack?.id === item.id;
                    return (
                      <View style={styles.trackItemWithDelete}>
                        <View style={{ flex: 1 }}>
                          <TrackListItem
                            track={item}
                            isActive={isActive}
                            isPlaying={isActive && isPlaying}
                            isLiked={true}
                            onPress={() => handleTrackPress(item, likedSongs, 'liked')}
                            onLikePress={() => toggleLikeCurrentTrack()}
                          />
                        </View>
                        <TouchableOpacity
                          activeOpacity={0.72}
                          onPress={() => handleRemoveLikedSong(item.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Hapus ${item.title} dari favorit`}
                          style={styles.removeTrackBtn}
                        >
                          <Trash2 size={16} color={PALETTE.destructive} />
                        </TouchableOpacity>
                      </View>
                    );
                  }}
                />
              )}
            </View>
          ) : isLibraryEmpty ? (
            <View style={styles.emptyCenterWrap}>
              <View style={styles.emptyCard}>
                <ListMusic size={34} color={PALETTE.steelAccent} />
                <Text style={styles.emptyTitle}>Koleksi Anda Masih Kosong</Text>
                <Text style={styles.emptyDesc}>
                  Buat daftar putar sendiri atau impor playlist Spotify agar siap diputar kapan saja.
                </Text>
                <View style={styles.emptyActionsRow}>
                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={() => setIsCreateModalOpen(true)}
                    accessibilityRole="button"
                    style={styles.emptyPrimaryBtn}
                  >
                    <Plus size={16} color={PALETTE.accentInk} />
                    <Text style={styles.emptyPrimaryBtnText}>Buat Playlist</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={() => setIsSpotifyModalOpen(true)}
                    accessibilityRole="button"
                    style={styles.emptySpotifyBtn}
                  >
                    <SpotifyLogo size={16} color={PALETTE.accent} />
                    <Text style={styles.emptySpotifyBtnText}>Impor Spotify</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ) : (
            <FlatList
              ref={playlistsListRef}
              data={playlists}
              keyExtractor={(item) => item.id}
              numColumns={2}
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              ListHeaderComponent={
                <View>
                  {likedSongs.length > 0 && (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => {
                        setViewingLiked(true);
                        setSelectedPlaylist(null);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Buka Lagu Favorit, ${likedSongs.length} lagu`}
                      style={styles.likedBannerCard}
                    >
                      <View style={styles.likedBannerLeft}>
                        <View style={styles.likedBannerIconBox}>
                          <Heart size={20} color={PALETTE.accent} fill={PALETTE.accent} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.likedBannerTitle}>Lagu Favorit</Text>
                          <Text style={styles.likedBannerSub}>
                            {likedSongs.length} lagu tersimpan
                          </Text>
                        </View>
                      </View>

                      <TouchableOpacity
                        activeOpacity={0.82}
                        onPress={handlePlayAllLiked}
                        accessibilityRole="button"
                        accessibilityLabel="Putar semua lagu favorit"
                        style={styles.likedBannerPlayBtn}
                      >
                        <Play size={16} color={PALETTE.accentInk} fill={PALETTE.accentInk} style={{ marginLeft: 1 }} />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  )}

                  <Text style={styles.sectionHeading}>
                    Daftar Putar ({playlists.length})
                  </Text>

                  {playlists.length === 0 && (
                    <View style={styles.inlinePromptCard}>
                      <Text style={styles.inlinePromptText}>
                        Belum ada playlist. Ketuk tombol Baru di kanan atas untuk membuat atau mengimpor playlist.
                      </Text>
                    </View>
                  )}
                </View>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => handleOpenPlaylist(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Buka playlist ${item.name}`}
                  style={styles.squareCardWrap}
                >
                  <View style={styles.squareCardInner}>
                    {item.coverUri ? (
                      <Image
                        source={{ uri: item.coverUri }}
                        style={styles.squareCoverImage}
                        alt={`Sampul playlist ${item.name}`}
                      />
                    ) : (
                      <View style={styles.squareCoverFallback}>
                        <ListMusic size={34} color={PALETTE.textMuted} />
                      </View>
                    )}
                    <LinearGradient
                      colors={['rgba(9, 12, 16, 0.12)', 'rgba(9, 12, 16, 0.88)', 'rgba(9, 12, 16, 0.96)']}
                      locations={[0, 0.55, 1]}
                      style={styles.squareScrim}
                    >
                      <Text style={styles.squareTitle} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.squareSub} numberOfLines={1}>
                        {item.trackCount || 0} lagu
                      </Text>
                    </LinearGradient>
                  </View>
                </TouchableOpacity>
              )}
            />
          )}

          {/* Bottom Sheet: Tambah ke Koleksi */}
          <Modal
            visible={isActionSheetOpen}
            transparent
            animationType="fade"
            statusBarTranslucent={true}
            onRequestClose={() => setIsActionSheetOpen(false)}
          >
            <View style={styles.sheetBackdrop}>
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setIsActionSheetOpen(false)} />
              <View style={[styles.actionSheetContent, { paddingBottom: Math.max(insets.bottom, 20) }]}>
                <View style={styles.actionSheetHandle} />
                <Text style={styles.actionSheetHeaderTitle}>Tambah ke Koleksi</Text>

                <TouchableOpacity
                  activeOpacity={0.76}
                  onPress={() => {
                    setIsActionSheetOpen(false);
                    setTimeout(() => setIsCreateModalOpen(true), 180);
                  }}
                  accessibilityRole="button"
                  style={styles.actionOptionItem}
                >
                  <ListPlus size={22} color={PALETTE.textPrimary} />
                  <View style={styles.actionOptionTextGroup}>
                    <Text style={styles.actionOptionTitle}>Buat Playlist Baru</Text>
                    <Text style={styles.actionOptionDesc}>
                      Daftar putar lokal baru di perangkat
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.76}
                  onPress={() => {
                    setIsActionSheetOpen(false);
                    setTimeout(() => setIsSpotifyModalOpen(true), 180);
                  }}
                  accessibilityRole="button"
                  style={[styles.actionOptionItem, styles.actionOptionLast]}
                >
                  <SpotifyLogo size={22} color={PALETTE.textPrimary} />
                  <View style={styles.actionOptionTextGroup}>
                    <Text style={styles.actionOptionTitle}>Impor dari Spotify</Text>
                    <Text style={styles.actionOptionDesc}>
                      Tempel tautan playlist Spotify publik
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.72}
                  onPress={() => setIsActionSheetOpen(false)}
                  accessibilityRole="button"
                  style={styles.actionSheetCancelBtn}
                >
                  <Text style={styles.actionSheetCancelText}>Tutup</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          {/* Modal: Buat Playlist Baru */}
          <Modal
            visible={isCreateModalOpen}
            transparent
            animationType="fade"
            statusBarTranslucent={true}
            onRequestClose={() => setIsCreateModalOpen(false)}
          >
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={styles.modalBackdrop}
            >
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Buat Playlist Baru</Text>
                  <TouchableOpacity
                    activeOpacity={0.72}
                    onPress={() => setIsCreateModalOpen(false)}
                    accessibilityRole="button"
                    accessibilityLabel="Tutup modal"
                    style={styles.modalCloseBtn}
                  >
                    <X size={20} color={PALETTE.textMuted} />
                  </TouchableOpacity>
                </View>

                <TextInput
                  value={newPlaylistName}
                  onChangeText={setNewPlaylistName}
                  placeholder="Nama Playlist (contoh: Santai Sore)"
                  placeholderTextColor={PALETTE.textMuted}
                  style={styles.modalInput}
                  autoFocus
                />

                <TextInput
                  value={newPlaylistDesc}
                  onChangeText={setNewPlaylistDesc}
                  placeholder="Deskripsi singkat (opsional)"
                  placeholderTextColor={PALETTE.textMuted}
                  style={[styles.modalInput, { height: 64, textAlignVertical: 'top' }]}
                  multiline
                />

                {newPlaylistCoverUri ? (
                  <View style={styles.uploadPreviewRow}>
                    <Image
                      source={{ uri: newPlaylistCoverUri }}
                      style={styles.uploadPreviewImg}
                      alt="Pratinjau sampul playlist"
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.uploadSelectedTitle}>Foto sampul dipilih</Text>
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={handlePickCoverForNewPlaylist}
                        style={{ minHeight: 38, justifyContent: 'center' }}
                      >
                        <Text style={styles.uploadChangeLink}>Ganti Foto</Text>
                      </TouchableOpacity>
                    </View>
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => setNewPlaylistCoverUri(null)}
                      style={styles.uploadRemoveBtn}
                    >
                      <Text style={styles.uploadRemoveText}>Hapus</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handlePickCoverForNewPlaylist}
                    accessibilityRole="button"
                    style={styles.uploadCoverBtn}
                  >
                    <ImagePlus size={18} color={PALETTE.textSecondary} />
                    <Text style={styles.uploadCoverBtnText}>Pilih Foto Sampul dari Galeri</Text>
                  </TouchableOpacity>
                )}

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => setIsCreateModalOpen(false)}
                    style={styles.modalCancelBtn}
                  >
                    <Text style={styles.modalCancelText}>Batal</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.82}
                    onPress={handleCreatePlaylist}
                    style={styles.modalSubmitBtn}
                  >
                    <Check size={16} color={PALETTE.accentInk} />
                    <Text style={styles.modalSubmitText}>Simpan</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </KeyboardAvoidingView>
          </Modal>

          {/* Modal: Impor dari Spotify */}
          <Modal
            visible={isSpotifyModalOpen}
            transparent
            animationType="fade"
            statusBarTranslucent={true}
            onRequestClose={() => {
              if (!isImportingSpotify) setIsSpotifyModalOpen(false);
            }}
          >
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={styles.modalBackdrop}
            >
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <SpotifyLogo size={22} color={PALETTE.accent} style={{ marginRight: 8 }} />
                    <Text style={styles.modalTitle}>Impor dari Spotify</Text>
                  </View>
                  {!isImportingSpotify && (
                    <TouchableOpacity
                      activeOpacity={0.72}
                      onPress={() => setIsSpotifyModalOpen(false)}
                      accessibilityRole="button"
                      accessibilityLabel="Tutup modal"
                      style={styles.modalCloseBtn}
                    >
                      <X size={20} color={PALETTE.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>

                <Text style={styles.spotifyModalSub}>
                  Tempel tautan playlist Spotify publik dari aplikasi Spotify Anda.
                </Text>

                <TextInput
                  value={spotifyUrl}
                  onChangeText={setSpotifyUrl}
                  placeholder="https://open.spotify.com/playlist/..."
                  placeholderTextColor={PALETTE.textMuted}
                  style={styles.modalInput}
                  editable={!isImportingSpotify}
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                {isImportingSpotify && (
                  <View style={styles.importLoadingRow}>
                    <ActivityIndicator size="small" color={PALETTE.steelAccent} />
                    <Text style={styles.importStatusText}>{importStatusText}</Text>
                  </View>
                )}

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    disabled={isImportingSpotify}
                    onPress={() => setIsSpotifyModalOpen(false)}
                    style={[styles.modalCancelBtn, isImportingSpotify && { opacity: 0.4 }]}
                  >
                    <Text style={styles.modalCancelText}>Batal</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.82}
                    disabled={isImportingSpotify}
                    onPress={handleImportSpotify}
                    style={[styles.modalSubmitBtn, isImportingSpotify && { opacity: 0.6 }]}
                  >
                    {isImportingSpotify ? (
                      <ActivityIndicator size="small" color={PALETTE.accentInk} />
                    ) : (
                      <>
                        <ExternalLink size={16} color={PALETTE.accentInk} />
                        <Text style={styles.modalSubmitText}>Mulai Impor</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </KeyboardAvoidingView>
          </Modal>
        </View>
      </FocusTransitionView>
    </GradientBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  screenTitle: {
    fontSize: 26,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.5,
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.accent,
  },
  headerAddText: {
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
  listContent: {
    paddingBottom: 162,
  },
  likedBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    marginBottom: SPACING.xl,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  likedBannerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  likedBannerIconBox: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surfaceContainerHigh,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likedBannerTitle: {
    fontSize: 16,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  likedBannerSub: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  likedBannerPlayBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PALETTE.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    marginBottom: SPACING.md,
    fontVariant: ['tabular-nums'],
  },
  inlinePromptCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  inlinePromptText: {
    fontSize: 13,
    color: PALETTE.textMuted,
    lineHeight: 19,
  },
  gridRow: {
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  squareCardWrap: {
    width: GRID_ITEM_SIZE,
    height: GRID_ITEM_SIZE,
  },
  squareCardInner: {
    width: '100%',
    height: '100%',
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    position: 'relative',
  },
  squareCoverImage: {
    width: '100%',
    height: '100%',
  },
  squareCoverFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: PALETTE.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: SPACING.md,
    paddingTop: 22,
    paddingBottom: 10,
  },
  squareTitle: {
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  squareSub: {
    fontSize: 11.5,
    color: PALETTE.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  playlistDetailHeader: {
    marginBottom: SPACING.lg,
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
  playlistHeroCard: {
    flexDirection: 'row',
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
  },
  playlistHeroImageTouch: {
    position: 'relative',
  },
  playlistHeroImage: {
    width: 88,
    height: 88,
    borderRadius: RADIUS.md,
  },
  playlistHeroFallback: {
    width: 88,
    height: 88,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  changeCoverBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    right: 4,
    backgroundColor: 'rgba(9, 12, 16, 0.85)',
    borderRadius: RADIUS.sm,
    paddingVertical: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  changeCoverText: {
    fontSize: 10,
    color: PALETTE.textPrimary,
    fontWeight: TYPE_WEIGHT.semibold,
    marginLeft: 3,
  },
  playlistHeroInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: 14,
  },
  playlistTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  playlistHeroTitle: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  editTitleBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginVertical: 2,
  },
  editTitleInput: {
    flex: 1,
    minHeight: 42,
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
    backgroundColor: PALETTE.surfaceRecessed,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: PALETTE.steelAccent,
    paddingHorizontal: 10,
  },
  confirmTitleBtn: {
    width: 40,
    height: 42,
    borderRadius: RADIUS.sm,
    backgroundColor: PALETTE.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelTitleBtn: {
    width: 40,
    height: 42,
    borderRadius: RADIUS.sm,
    backgroundColor: PALETTE.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistHeroDesc: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  playlistHeroCount: {
    fontSize: 12,
    color: PALETTE.steelAccent,
    marginTop: 4,
    fontWeight: TYPE_WEIGHT.semibold,
    fontVariant: ['tabular-nums'],
  },
  heroActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.accent,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
  },
  playAllBtnText: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
    marginLeft: 6,
  },
  heroDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.destructiveBg,
    borderWidth: 1,
    borderColor: PALETTE.destructiveBorder,
    minHeight: 40,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
  },
  heroDeleteBtnText: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.destructive,
    marginLeft: 5,
  },
  trackItemWithDelete: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  removeTrackBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
  },
  loadingStateText: {
    marginTop: SPACING.md,
    fontSize: 13,
    color: PALETTE.textMuted,
    fontWeight: TYPE_WEIGHT.medium,
  },
  detailEmptyCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xxl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  detailEmptyTitle: {
    marginTop: SPACING.md,
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  detailEmptyDesc: {
    marginTop: 6,
    fontSize: 13,
    color: PALETTE.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyCenterWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingBottom: 90,
  },
  emptyCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xxl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  emptyTitle: {
    marginTop: 14,
    fontSize: 17,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    textAlign: 'center',
  },
  emptyDesc: {
    marginTop: SPACING.sm,
    fontSize: 13.5,
    color: PALETTE.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: SPACING.xl,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.accent,
    gap: 6,
  },
  emptyPrimaryBtnText: {
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
  emptySpotifyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    gap: 6,
  },
  emptySpotifyBtnText: {
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 7, 10, 0.78)',
    justifyContent: 'flex-end',
  },
  actionSheetContent: {
    backgroundColor: PALETTE.surfaceElevated,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingTop: 10,
    paddingHorizontal: SPACING.xl,
    borderTopWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  actionSheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: PALETTE.borderStrong,
    alignSelf: 'center',
    marginBottom: SPACING.lg,
  },
  actionSheetHeaderTitle: {
    fontSize: 17,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    marginBottom: SPACING.sm,
  },
  actionOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  actionOptionLast: {
    borderBottomWidth: 0,
  },
  actionOptionTextGroup: {
    flex: 1,
    marginLeft: SPACING.lg,
  },
  actionOptionTitle: {
    fontSize: 15.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  actionOptionDesc: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  actionSheetCancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    marginTop: SPACING.xs,
  },
  actionSheetCancelText: {
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textMuted,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 7, 10, 0.78)',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  modalContent: {
    backgroundColor: PALETTE.surfaceElevated,
    padding: SPACING.xl,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  modalCloseBtn: {
    width: 44,
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  spotifyModalSub: {
    fontSize: 13,
    color: PALETTE.textMuted,
    marginBottom: 14,
    lineHeight: 19,
  },
  modalInput: {
    backgroundColor: PALETTE.surfaceRecessed,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: PALETTE.border,
    color: PALETTE.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: SPACING.md,
    fontSize: 14,
    marginBottom: SPACING.md,
  },
  uploadCoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PALETTE.borderStrong,
    minHeight: 48,
    paddingHorizontal: 14,
    marginBottom: SPACING.md,
  },
  uploadCoverBtnText: {
    fontSize: 13.5,
    color: PALETTE.textSecondary,
    fontWeight: TYPE_WEIGHT.medium,
    marginLeft: SPACING.sm,
  },
  uploadPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.md,
    padding: 10,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  uploadPreviewImg: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.sm,
    marginRight: 10,
  },
  uploadSelectedTitle: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  uploadChangeLink: {
    color: PALETTE.steelAccent,
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  uploadRemoveBtn: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.sm,
    backgroundColor: PALETTE.destructiveBg,
  },
  uploadRemoveText: {
    fontSize: 12,
    color: PALETTE.destructive,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  importLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.md,
    paddingHorizontal: SPACING.xs,
  },
  importStatusText: {
    fontSize: 12.5,
    color: PALETTE.textSecondary,
    marginLeft: SPACING.sm,
    fontWeight: TYPE_WEIGHT.medium,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: SPACING.sm,
    gap: SPACING.sm,
  },
  modalCancelBtn: {
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    justifyContent: 'center',
  },
  modalCancelText: {
    color: PALETTE.textMuted,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  modalSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.accent,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
  },
  modalSubmitText: {
    color: PALETTE.accentInk,
    fontWeight: TYPE_WEIGHT.bold,
    marginLeft: 6,
  },
});
