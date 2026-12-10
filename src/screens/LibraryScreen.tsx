import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Modal,
  TextInput,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  Platform,
  StatusBar,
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
import { PALETTE } from '../theme/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_ITEM_SIZE = (SCREEN_WIDTH - 36 - 12) / 2;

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
          // On-device artwork lookup is a real YouTube extraction, so cap it
          // instead of resolving every track in a large playlist.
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
      Alert.alert('Error', 'Gagal memperbarui nama playlist.');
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
      const result = await MusicSearchService.importSpotifyPlaylist(rawUrl);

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
    <GradientBackground preset="solid">
      <FocusTransitionView>
      <View style={[styles.container, { paddingTop: topInset + 10 }]}>
        {!isInsideDetail && (
          <View style={styles.headerRow}>
            <View style={styles.headerTextGroup}>
              <Text style={styles.screenTitle}>Koleksi Saya</Text>
              <Text style={styles.screenSubtitle}>
                Playlist lokal, daftar favorit, dan impor Spotify
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => setIsActionSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Tambah playlist atau impor Spotify"
              style={styles.headerPlusBtn}
            >
              <Plus size={22} color={PALETTE.coralInk} strokeWidth={2.6} />
            </TouchableOpacity>
          </View>
        )}

        {selectedPlaylist ? (
          <View style={{ flex: 1 }}>
            <View style={styles.playlistDetailHeader}>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => {
                  setSelectedPlaylist(null);
                  setIsEditingPlaylistTitle(false);
                }}
                accessibilityRole="button"
                accessibilityLabel="Kembali ke koleksi"
                style={styles.backBtn}
              >
                <ChevronLeft size={22} color={PALETTE.coralAccent} />
                <Text style={styles.backBtnText}>Kembali ke Koleksi</Text>
              </TouchableOpacity>

              <View style={styles.playlistHeroCard}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleChangePlaylistCover}
                  accessibilityRole="button"
                  accessibilityLabel="Ganti foto sampul playlist"
                  style={styles.playlistHeroImageTouch}
                >
                  {selectedPlaylist.coverUri ? (
                    <Image
                      source={{ uri: selectedPlaylist.coverUri }}
                      style={styles.playlistHeroImage}
                    />
                  ) : (
                    <View style={styles.playlistHeroFallback}>
                      <ListMusic size={34} color={PALETTE.coralAccent} />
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
                        placeholderTextColor={PALETTE.zincMuted}
                        returnKeyType="done"
                        onSubmitEditing={handleSavePlaylistTitle}
                      />
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={handleSavePlaylistTitle}
                        accessibilityRole="button"
                        accessibilityLabel="Simpan nama playlist"
                        style={styles.confirmTitleBtn}
                      >
                        <Check size={16} color={PALETTE.coralInk} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={handleCancelEditPlaylistTitle}
                        accessibilityRole="button"
                        accessibilityLabel="Batal ubah nama"
                        style={styles.cancelTitleBtn}
                      >
                        <X size={16} color={PALETTE.zincMuted} />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={styles.playlistTitleContainer}>
                      <Text style={styles.playlistHeroTitle} numberOfLines={2}>
                        {selectedPlaylist.name}
                      </Text>
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={handleStartEditPlaylistTitle}
                        accessibilityRole="button"
                        accessibilityLabel="Ubah nama playlist"
                        style={styles.editTitleBtn}
                      >
                        <Pencil size={14} color={PALETTE.coralAccent} />
                      </TouchableOpacity>
                    </View>
                  )}
                  <Text style={styles.playlistHeroDesc} numberOfLines={2}>
                    {selectedPlaylist.description || 'Playlist Lokal Vemodra'}
                  </Text>
                  <Text style={styles.playlistHeroCount}>
                    {playlistTracks.length} Lagu tersimpan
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
                        <Play size={14} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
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
                      <Trash2 size={14} color="#FCA5A5" />
                      <Text style={styles.heroDeleteBtnText}>Hapus</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </View>

            {isLoadingPlaylistTracks ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={PALETTE.coralAccent} />
                <Text style={styles.loadingStateText}>Memuat lagu dalam playlist...</Text>
              </View>
            ) : playlistTracks.length === 0 ? (
              <View style={styles.detailEmptyCard}>
                <ListMusic size={28} color={PALETTE.zincMuted} />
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
                        activeOpacity={0.7}
                        onPress={() => handleRemoveTrackFromPlaylist(item.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Hapus ${item.title} dari playlist`}
                        style={styles.removeTrackBtn}
                      >
                        <Trash2 size={16} color="#FCA5A5" />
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
                activeOpacity={0.7}
                onPress={() => setViewingLiked(false)}
                accessibilityRole="button"
                accessibilityLabel="Kembali ke koleksi"
                style={styles.backBtn}
              >
                <ChevronLeft size={22} color={PALETTE.coralAccent} />
                <Text style={styles.backBtnText}>Kembali ke Koleksi</Text>
              </TouchableOpacity>

              <View style={styles.playlistHeroCard}>
                <View style={[styles.playlistHeroFallback, styles.likedHeroIconBox]}>
                  <Heart size={32} color={PALETTE.coralAccent} fill={PALETTE.coralAccent} />
                </View>
                <View style={styles.playlistHeroInfo}>
                  <Text style={styles.playlistHeroTitle}>Lagu Favorit</Text>
                  <Text style={styles.playlistHeroDesc}>
                    Semua lagu yang Anda sukai
                  </Text>
                  <Text style={styles.playlistHeroCount}>
                    {likedSongs.length} Lagu tersimpan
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
                        <Play size={14} color={PALETTE.coralInk} fill={PALETTE.coralInk} />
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
                        <Trash2 size={14} color="#FCA5A5" />
                        <Text style={styles.heroDeleteBtnText}>Kosongkan</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            </View>

            {likedSongs.length === 0 ? (
              <View style={styles.detailEmptyCard}>
                <Heart size={28} color={PALETTE.zincMuted} />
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
                        activeOpacity={0.7}
                        onPress={() => handleRemoveLikedSong(item.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Hapus ${item.title} dari favorit`}
                        style={styles.removeTrackBtn}
                      >
                        <Trash2 size={16} color="#FCA5A5" />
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
              <ListMusic size={34} color={PALETTE.coralAccent} />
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
                  <Plus size={16} color={PALETTE.coralInk} />
                  <Text style={styles.emptyPrimaryBtnText}>Buat Playlist</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => setIsSpotifyModalOpen(true)}
                  accessibilityRole="button"
                  style={styles.emptySpotifyBtn}
                >
                  <SpotifyLogo size={16} color={PALETTE.coralAccent} />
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
                    activeOpacity={0.84}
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
                        <Heart size={22} color={PALETTE.coralAccent} fill={PALETTE.coralAccent} />
                      </View>
                      <View style={{ flex: 1 }}>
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
                      <Play size={16} color={PALETTE.coralInk} fill={PALETTE.coralInk} style={{ marginLeft: 1 }} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                )}

                <Text style={styles.sectionHeading}>
                  Daftar Putar ({playlists.length})
                </Text>

                {playlists.length === 0 && (
                  <View style={styles.inlinePromptCard}>
                    <Text style={styles.inlinePromptText}>
                      Belum ada playlist. Ketuk tombol + di kanan atas untuk membuat atau mengimpor playlist.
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
                    <Image source={{ uri: item.coverUri }} style={styles.squareCoverImage} />
                  ) : (
                    <View style={styles.squareCoverFallback}>
                      <ListMusic size={34} color={PALETTE.zincMuted} />
                    </View>
                  )}
                  <LinearGradient
                    colors={['rgba(9, 8, 13, 0.10)', 'rgba(9, 8, 13, 0.88)', 'rgba(9, 8, 13, 0.96)']}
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

        {/* Action Sheet Modal */}
        <Modal
          visible={isActionSheetOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setIsActionSheetOpen(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setIsActionSheetOpen(false)}
            style={styles.modalBackdrop}
          >
            <TouchableOpacity activeOpacity={1} style={styles.actionSheetContent}>
              <View style={styles.actionSheetHandle} />
              <Text style={styles.actionSheetHeaderTitle}>Tambah ke Koleksi</Text>
              <Text style={styles.actionSheetHeaderSub}>
                Pilih metode penambahan daftar putar musik
              </Text>

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  setIsActionSheetOpen(false);
                  setTimeout(() => setIsCreateModalOpen(true), 180);
                }}
                accessibilityRole="button"
                style={styles.actionOptionItem}
              >
                <View style={styles.actionOptionIconCoral}>
                  <ListPlus size={20} color={PALETTE.coralAccent} />
                </View>
                <View style={styles.actionOptionTextGroup}>
                  <Text style={styles.actionOptionTitle}>Buat Playlist Baru</Text>
                  <Text style={styles.actionOptionDesc}>
                    Buat daftar putar lokal baru dan atur lagu sendiri
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  setIsActionSheetOpen(false);
                  setTimeout(() => setIsSpotifyModalOpen(true), 180);
                }}
                accessibilityRole="button"
                style={styles.actionOptionItem}
              >
                <View style={styles.actionOptionIconSpotify}>
                  <SpotifyLogo size={22} color={PALETTE.coralAccent} />
                </View>
                <View style={styles.actionOptionTextGroup}>
                  <Text style={styles.actionOptionTitle}>Impor dari Spotify</Text>
                  <Text style={styles.actionOptionDesc}>
                    Tempel link playlist Spotify publik dan impor lagunya
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setIsActionSheetOpen(false)}
                accessibilityRole="button"
                style={styles.actionSheetCancelBtn}
              >
                <Text style={styles.actionSheetCancelText}>Tutup</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Modal: Buat Playlist Baru */}
        <Modal
          visible={isCreateModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setIsCreateModalOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Buat Playlist Baru</Text>
                <TouchableOpacity
                  onPress={() => setIsCreateModalOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Tutup modal"
                  style={styles.modalCloseBtn}
                >
                  <X size={20} color={PALETTE.zincMuted} />
                </TouchableOpacity>
              </View>

              <TextInput
                value={newPlaylistName}
                onChangeText={setNewPlaylistName}
                placeholder="Nama Playlist (contoh: Santai Sore)"
                placeholderTextColor={PALETTE.zincMuted}
                style={styles.modalInput}
                autoFocus
              />

              <TextInput
                value={newPlaylistDesc}
                onChangeText={setNewPlaylistDesc}
                placeholder="Deskripsi singkat (opsional)"
                placeholderTextColor={PALETTE.zincMuted}
                style={[styles.modalInput, { height: 64, textAlignVertical: 'top' }]}
                multiline
              />

              {newPlaylistCoverUri ? (
                <View style={styles.uploadPreviewRow}>
                  <Image source={{ uri: newPlaylistCoverUri }} style={styles.uploadPreviewImg} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.uploadSelectedTitle}>Foto sampul dipilih</Text>
                    <TouchableOpacity
                      onPress={handlePickCoverForNewPlaylist}
                      style={{ minHeight: 36, justifyContent: 'center' }}
                    >
                      <Text style={styles.uploadChangeLink}>Ganti Foto</Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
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
                  <ImagePlus size={18} color={PALETTE.coralAccent} />
                  <Text style={styles.uploadCoverBtnText}>Pilih Foto Sampul dari Galeri</Text>
                </TouchableOpacity>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  onPress={() => setIsCreateModalOpen(false)}
                  style={styles.modalCancelBtn}
                >
                  <Text style={styles.modalCancelText}>Batal</Text>
                </TouchableOpacity>

                <TouchableOpacity onPress={handleCreatePlaylist} style={styles.modalSubmitBtn}>
                  <Check size={16} color={PALETTE.coralInk} />
                  <Text style={styles.modalSubmitText}>Simpan</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Modal: Impor dari Spotify */}
        <Modal
          visible={isSpotifyModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!isImportingSpotify) setIsSpotifyModalOpen(false);
          }}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <SpotifyLogo size={22} color={PALETTE.coralAccent} style={{ marginRight: 8 }} />
                  <Text style={styles.modalTitle}>Impor dari Spotify</Text>
                </View>
                {!isImportingSpotify && (
                  <TouchableOpacity
                    onPress={() => setIsSpotifyModalOpen(false)}
                    accessibilityRole="button"
                    accessibilityLabel="Tutup modal"
                    style={styles.modalCloseBtn}
                  >
                    <X size={20} color={PALETTE.zincMuted} />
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
                placeholderTextColor={PALETTE.zincMuted}
                style={styles.modalInput}
                editable={!isImportingSpotify}
                autoCapitalize="none"
                autoCorrect={false}
              />

              {isImportingSpotify && (
                <View style={styles.importLoadingRow}>
                  <ActivityIndicator size="small" color={PALETTE.coralAccent} />
                  <Text style={styles.importStatusText}>{importStatusText}</Text>
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  disabled={isImportingSpotify}
                  onPress={() => setIsSpotifyModalOpen(false)}
                  style={[styles.modalCancelBtn, isImportingSpotify && { opacity: 0.4 }]}
                >
                  <Text style={styles.modalCancelText}>Batal</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isImportingSpotify}
                  onPress={handleImportSpotify}
                  style={[styles.modalSubmitBtn, styles.spotifySubmitBtn, isImportingSpotify && { opacity: 0.6 }]}
                >
                  {isImportingSpotify ? (
                    <ActivityIndicator size="small" color={PALETTE.coralInk} />
                  ) : (
                    <>
                      <ExternalLink size={16} color={PALETTE.coralInk} />
                      <Text style={styles.modalSubmitText}>Mulai Impor</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
      </FocusTransitionView>
    </GradientBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  headerTextGroup: {
    flex: 1,
    paddingRight: 12,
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
  },
  headerPlusBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingBottom: 144,
  },
  likedBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  likedBannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  likedBannerIconBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(251, 103, 57, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  likedBannerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  likedBannerSub: {
    fontSize: 12.5,
    color: PALETTE.zincMuted,
    marginTop: 2,
  },
  likedBannerPlayBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    marginBottom: 12,
  },
  inlinePromptCard: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  inlinePromptText: {
    fontSize: 13,
    color: PALETTE.zincMuted,
    lineHeight: 19,
  },
  gridRow: {
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  squareCardWrap: {
    width: GRID_ITEM_SIZE,
    height: GRID_ITEM_SIZE,
  },
  squareCardInner: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    position: 'relative',
  },
  squareCoverImage: {
    width: '100%',
    height: '100%',
  },
  squareCoverFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: PALETTE.editorialSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    paddingTop: 22,
    paddingBottom: 10,
  },
  squareTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  squareSub: {
    fontSize: 11.5,
    color: PALETTE.zincSoft,
    marginTop: 2,
  },
  playlistDetailHeader: {
    marginBottom: 16,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    marginBottom: 8,
  },
  backBtnText: {
    fontSize: 14,
    color: PALETTE.coralAccent,
    fontWeight: '700',
    marginLeft: 4,
  },
  playlistHeroCard: {
    flexDirection: 'row',
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    alignItems: 'center',
  },
  playlistHeroImageTouch: {
    position: 'relative',
  },
  playlistHeroImage: {
    width: 88,
    height: 88,
    borderRadius: 12,
  },
  playlistHeroFallback: {
    width: 88,
    height: 88,
    borderRadius: 12,
    backgroundColor: '#1E1B28',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  likedHeroIconBox: {
    backgroundColor: 'rgba(251, 103, 57, 0.14)',
  },
  changeCoverBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    right: 4,
    backgroundColor: 'rgba(9, 8, 13, 0.85)',
    borderRadius: 8,
    paddingVertical: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  changeCoverText: {
    fontSize: 10,
    color: PALETTE.textPrimary,
    fontWeight: '700',
    marginLeft: 3,
  },
  playlistHeroInfo: {
    flex: 1,
    marginLeft: 14,
  },
  playlistTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playlistHeroTitle: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  editTitleBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(251, 103, 57, 0.12)',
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
    fontSize: 15,
    fontWeight: '700',
    color: PALETTE.textPrimary,
    backgroundColor: '#09080D',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PALETTE.coralAccent,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  confirmTitleBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelTitleBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistHeroDesc: {
    fontSize: 12.5,
    color: PALETTE.zincMuted,
    marginTop: 2,
  },
  playlistHeroCount: {
    fontSize: 12,
    color: PALETTE.coralAccent,
    marginTop: 4,
    fontWeight: '700',
  },
  heroActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.coralAccent,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  playAllBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: PALETTE.coralInk,
    marginLeft: 6,
  },
  heroDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  heroDeleteBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FCA5A5',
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
    marginTop: 12,
    fontSize: 13,
    color: PALETTE.zincMuted,
    fontWeight: '600',
  },
  detailEmptyCard: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  detailEmptyTitle: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  detailEmptyDesc: {
    marginTop: 6,
    fontSize: 13,
    color: PALETTE.zincMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyCenterWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingBottom: 90,
  },
  emptyCard: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  emptyTitle: {
    marginTop: 14,
    fontSize: 17,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    textAlign: 'center',
  },
  emptyDesc: {
    marginTop: 8,
    fontSize: 13.5,
    color: PALETTE.zincMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: PALETTE.coralAccent,
    gap: 6,
  },
  emptyPrimaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: PALETTE.coralInk,
  },
  emptySpotifyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: 'rgba(251, 103, 57, 0.45)',
    gap: 6,
  },
  emptySpotifyBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  actionSheetContent: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  actionSheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  actionSheetHeaderTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  actionSheetHeaderSub: {
    fontSize: 13,
    color: PALETTE.zincMuted,
    marginTop: 4,
    marginBottom: 16,
  },
  actionOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#09080D',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  actionOptionIconCoral: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(251, 103, 57, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionOptionIconSpotify: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(251, 103, 57, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionOptionTextGroup: {
    flex: 1,
    marginLeft: 14,
  },
  actionOptionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  actionOptionDesc: {
    fontSize: 12.5,
    color: PALETTE.zincMuted,
    marginTop: 2,
  },
  actionSheetCancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    marginTop: 4,
  },
  actionSheetCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: PALETTE.zincMuted,
  },
  modalContent: {
    backgroundColor: PALETTE.editorialSurface,
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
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
    color: PALETTE.zincMuted,
    marginBottom: 14,
    lineHeight: 19,
  },
  modalInput: {
    backgroundColor: '#09080D',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    color: PALETTE.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    marginBottom: 12,
  },
  uploadCoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#09080D',
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(251, 103, 57, 0.45)',
    minHeight: 48,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  uploadCoverBtnText: {
    fontSize: 13.5,
    color: PALETTE.coralAccent,
    fontWeight: '600',
    marginLeft: 8,
  },
  uploadPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#09080D',
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  uploadPreviewImg: {
    width: 48,
    height: 48,
    borderRadius: 8,
    marginRight: 10,
  },
  uploadSelectedTitle: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  uploadChangeLink: {
    color: PALETTE.coralAccent,
    fontSize: 12.5,
    fontWeight: '700',
  },
  uploadRemoveBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
  },
  uploadRemoveText: {
    fontSize: 12,
    color: '#FCA5A5',
    fontWeight: '700',
  },
  importLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  importStatusText: {
    fontSize: 12.5,
    color: PALETTE.coralAccent,
    marginLeft: 8,
    fontWeight: '600',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
    gap: 8,
  },
  modalCancelBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  modalCancelText: {
    color: PALETTE.zincMuted,
    fontWeight: '600',
  },
  modalSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.coralAccent,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  spotifySubmitBtn: {
    backgroundColor: PALETTE.coralAccent,
  },
  modalSubmitText: {
    color: PALETTE.coralInk,
    fontWeight: '800',
    marginLeft: 6,
  },
});
