import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  ScrollView,
  TextInput,
  Alert,
  Platform,
  Animated,
  Easing,
} from 'react-native';
import Image from '../common/ArtworkImage';
import {
  Heart,
  Plus,
  ListMusic,
  X,
  Check,
  FolderPlus,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from 'lucide-react-native';
import { Track, Playlist } from '../../types/music';
import { DatabaseService } from '../../services/storage/database';
import { PALETTE } from '../../theme/colors';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useProfileStore } from '../../store/useProfileStore';

interface TrackMenuModalProps {
  track: Track | null;
  visible: boolean;
  onClose: () => void;
  asOverlay?: boolean;
}

export const TrackMenuModal: React.FC<TrackMenuModalProps> = ({
  track,
  visible,
  onClose,
  asOverlay = false,
}) => {
  const [isLiked, setIsLiked] = useState(false);
  const [isInProfile, setIsInProfile] = useState(false);
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [showCreateInput, setShowCreateInput] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isActionPending, setIsActionPending] = useState(false);

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const sheetSlideAnim = useRef(new Animated.Value(120)).current;

  const { refreshLibrary } = useLibraryStore();
  const { refreshProfileSongs } = useProfileStore();

  useEffect(() => {
    if (track && visible) {
      backdropAnim.setValue(0);
      sheetSlideAnim.setValue(110);
      Animated.parallel([
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 210,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(sheetSlideAnim, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();

      DatabaseService.isSongLiked(track.id).then(setIsLiked);
      DatabaseService.isSongInProfile(track.id, track.title, track.artist).then(setIsInProfile);
      DatabaseService.getPlaylists().then(setPlaylists);
      setShowPlaylistPicker(false);
      setShowCreateInput(false);
      setStatusMessage(null);
      setIsActionPending(false);
    }
  }, [track, visible]);

  if (!visible || !track) return null;

  const handleOpenPlaylistPicker = () => {
    if (isActionPending) return;
    setShowPlaylistPicker(true);
  };

  const handleToggleLike = async () => {
    if (isActionPending) return;
    setIsActionPending(true);

    const nextState = !isLiked;
    setIsLiked(nextState);
    setStatusMessage(nextState ? 'Ditambahkan ke Lagu Favorit' : 'Dihapus dari Lagu Favorit');

    try {
      if (nextState) {
        await DatabaseService.addLikedSong(track);
      } else {
        await DatabaseService.removeLikedSong(track.id);
      }
      await refreshLibrary();
    } catch (err) {
      console.warn('handleToggleLike error:', err);
      setIsLiked(!nextState);
    } finally {
      setTimeout(() => {
        setIsActionPending(false);
        onClose();
      }, 650);
    }
  };

  const handleToggleProfileSong = async () => {
    if (isActionPending) return;

    if (isInProfile) {
      setIsActionPending(true);
      setIsInProfile(false);
      setStatusMessage('Dihapus dari Profil');

      try {
        await DatabaseService.removeProfileSong(track.id, track.title, track.artist);
        await refreshProfileSongs();
      } catch (err) {
        console.warn('handleToggleProfileSong remove error:', err);
      } finally {
        setTimeout(() => {
          setIsActionPending(false);
          onClose();
        }, 650);
      }
    } else {
      const currentCount = await DatabaseService.getProfileSongsCount();
      if (currentCount >= 10) {
        Alert.alert(
          'Profil Penuh (Maksimal 10 Lagu)',
          'Profil sudah mencapai batas maksimal 10 lagu. Hapus salah satu lagu dari profil terlebih dahulu sebelum menambahkan lagu baru.'
        );
        setStatusMessage('Profil penuh! Maksimal 10 lagu.');
        return;
      }

      setIsActionPending(true);
      const result = await DatabaseService.addProfileSong(track);

      if (!result.success) {
        Alert.alert(
          'Profil Penuh',
          result.message || 'Maksimal 10 lagu yang dapat ditampilkan di profil.'
        );
        setStatusMessage(result.message || 'Profil penuh! Maksimal 10 lagu.');
        setIsActionPending(false);
        return;
      }

      setIsInProfile(true);
      setStatusMessage('Ditampilkan di Profil');
      await refreshProfileSongs();

      setTimeout(() => {
        setIsActionPending(false);
        onClose();
      }, 650);
    }
  };

  const handleAddToPlaylist = async (playlistId: string, playlistName: string) => {
    if (isActionPending) return;
    setIsActionPending(true);

    try {
      await DatabaseService.addTrackToPlaylist(playlistId, track);
      setStatusMessage(`Ditambahkan ke "${playlistName}"`);
      await refreshLibrary();
      setTimeout(() => {
        setIsActionPending(false);
        onClose();
      }, 750);
    } catch {
      setStatusMessage('Lagu sudah ada di playlist ini');
      setIsActionPending(false);
    }
  };

  const handleCreateNewPlaylist = async () => {
    if (!newPlaylistName.trim() || isActionPending) return;
    setIsActionPending(true);

    try {
      const pl = await DatabaseService.createPlaylist(newPlaylistName.trim());
      await DatabaseService.addTrackToPlaylist(pl.id, track);
      setStatusMessage(`Playlist "${newPlaylistName.trim()}" dibuat & lagu ditambahkan`);
      await refreshLibrary();
      setTimeout(() => {
        setIsActionPending(false);
        onClose();
      }, 800);
    } catch {
      Alert.alert('Gagal', 'Tidak dapat membuat playlist baru');
      setIsActionPending(false);
    }
  };

  const isErrorStatus =
    Boolean(statusMessage) &&
    (statusMessage!.includes('penuh') ||
      statusMessage!.includes('Gagal') ||
      statusMessage!.includes('sudah ada'));

  const modalBody = (
    <View style={styles.sheetOverlayWrap}>
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheetContainer,
          { transform: [{ translateY: sheetSlideAnim }] },
        ]}
      >
        {/* Top Grab Handle */}
        <View style={styles.handlePillWrap}>
          <View style={styles.handlePill} />
        </View>

        {/* Track Header */}
        <View style={styles.trackHeader}>
          <Image
            source={{
              uri:
                track.artwork ||
                'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=500&q=80',
              cache: 'force-cache',
            }}
            style={styles.trackImage}
          />
          <View style={styles.trackText}>
            <Text numberOfLines={1} style={styles.trackTitle}>
              {track.title}
            </Text>
            <Text numberOfLines={1} style={styles.trackArtist}>
              {track.artist}
              {track.album ? ` · ${track.album}` : ''}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Tutup menu lagu"
            style={styles.closeBtn}
          >
            <X size={20} color={PALETTE.zincSoft} />
          </TouchableOpacity>
        </View>

        {/* Status Feedback Banner */}
        {statusMessage && (
          <View
            style={[
              styles.statusToast,
              isErrorStatus && styles.statusToastError,
            ]}
          >
            {isErrorStatus ? (
              <AlertCircle size={16} color="#FCA5A5" />
            ) : (
              <Check size={16} color={PALETTE.coralAccent} />
            )}
            <Text
              style={[
                styles.statusText,
                isErrorStatus && styles.statusTextError,
              ]}
            >
              {statusMessage}
            </Text>
          </View>
        )}

        {!showPlaylistPicker ? (
          <View style={styles.menuOptions}>
            {/* Option 1: Save to Playlist */}
            <TouchableOpacity
              activeOpacity={0.78}
              style={styles.menuItem}
              onPress={handleOpenPlaylistPicker}
              accessibilityRole="button"
            >
              <View style={styles.iconBox}>
                <ListMusic size={21} color={PALETTE.coralAccent} />
              </View>
              <View style={styles.menuItemTextCol}>
                <Text style={styles.menuItemTitle}>Tambahkan ke Playlist</Text>
                <Text style={styles.menuItemSubtitle}>
                  Simpan lagu ke salah satu playlist buatanmu
                </Text>
              </View>
              <ChevronRight size={18} color={PALETTE.zincMuted} />
            </TouchableOpacity>

            {/* Option 2: Favorite / Sukai */}
            <TouchableOpacity
              activeOpacity={0.78}
              style={styles.menuItem}
              onPress={handleToggleLike}
              accessibilityRole="button"
            >
              <View style={[styles.iconBox, isLiked && styles.iconBoxCoralFilled]}>
                <Heart
                  size={21}
                  color={isLiked ? PALETTE.coralInk : PALETTE.coralAccent}
                  fill={isLiked ? PALETTE.coralInk : 'transparent'}
                />
              </View>
              <View style={styles.menuItemTextCol}>
                <Text style={styles.menuItemTitle}>
                  {isLiked ? 'Hapus dari Lagu Favorit' : 'Sukai Lagu'}
                </Text>
                <Text style={styles.menuItemSubtitle}>
                  {isLiked
                    ? 'Lagu tersimpan di koleksi favoritmu'
                    : 'Simpan ke daftar lagu favoritmu'}
                </Text>
              </View>
            </TouchableOpacity>

            {/* Option 3: Tampilkan di Profil */}
            <TouchableOpacity
              activeOpacity={0.78}
              style={styles.menuItem}
              onPress={handleToggleProfileSong}
              accessibilityRole="button"
            >
              <View style={[styles.iconBox, isInProfile && styles.iconBoxCoralFilled]}>
                <UserCheck
                  size={21}
                  color={isInProfile ? PALETTE.coralInk : PALETTE.coralAccent}
                />
              </View>
              <View style={styles.menuItemTextCol}>
                <Text style={styles.menuItemTitle}>
                  {isInProfile ? 'Hapus dari Profil' : 'Tampilkan di Profil'}
                </Text>
                <Text style={styles.menuItemSubtitle}>
                  {isInProfile
                    ? 'Sedang dipajang di halaman profilmu'
                    : 'Pajang lagu pilihan ini di halaman profilmu'}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        ) : (
          /* Playlist Picker View */
          <View style={styles.playlistSection}>
            <View style={styles.playlistSectionHeader}>
              <TouchableOpacity
                onPress={() => {
                  setShowPlaylistPicker(false);
                  setShowCreateInput(false);
                }}
                style={styles.pickerBackBtn}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <ChevronLeft size={20} color={PALETTE.textPrimary} />
                <Text style={styles.playlistSectionTitle}>Pilih Playlist</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowCreateInput(!showCreateInput)}
                style={styles.newPlaylistBtn}
                activeOpacity={0.78}
                accessibilityRole="button"
              >
                <FolderPlus size={15} color={PALETTE.coralInk} />
                <Text style={styles.newPlaylistBtnText}>Buat Baru</Text>
              </TouchableOpacity>
            </View>

            {showCreateInput && (
              <View style={styles.createRow}>
                <TextInput
                  value={newPlaylistName}
                  onChangeText={setNewPlaylistName}
                  placeholder="Nama playlist baru..."
                  placeholderTextColor={PALETTE.zincMuted}
                  style={styles.createInput}
                  autoFocus
                />
                <TouchableOpacity
                  onPress={handleCreateNewPlaylist}
                  style={styles.createSaveBtn}
                  activeOpacity={0.8}
                >
                  <Text style={styles.createSaveBtnText}>Simpan</Text>
                </TouchableOpacity>
              </View>
            )}

            <ScrollView style={styles.playlistScroll} showsVerticalScrollIndicator={false}>
              {playlists.length === 0 && !showCreateInput ? (
                <View style={styles.emptyPlaylist}>
                  <Text style={styles.emptyText}>Belum ada playlist.</Text>
                  <TouchableOpacity
                    onPress={() => setShowCreateInput(true)}
                    style={styles.createFirstBtn}
                    activeOpacity={0.78}
                  >
                    <Text style={styles.createFirstText}>Buat Playlist Pertama</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                playlists.map((pl) => (
                  <TouchableOpacity
                    key={pl.id}
                    style={styles.playlistItem}
                    activeOpacity={0.75}
                    onPress={() => handleAddToPlaylist(pl.id, pl.name)}
                  >
                    <View style={styles.playlistIcon}>
                      <ListMusic size={18} color={PALETTE.coralAccent} />
                    </View>
                    <View style={styles.playlistTextWrapper}>
                      <Text style={styles.playlistName}>{pl.name}</Text>
                      <Text style={styles.playlistCount}>
                        {pl.trackCount || 0} lagu
                      </Text>
                    </View>
                    <Plus size={18} color={PALETTE.zincSoft} />
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        )}
      </Animated.View>
    </View>
  );

  if (asOverlay) {
    return <View style={styles.overlayRoot}>{modalBody}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalRoot}>{modalBody}</View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 99999,
    elevation: 25,
    justifyContent: 'flex-end',
  },
  sheetOverlayWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 4, 8, 0.78)',
  },
  sheetContainer: {
    backgroundColor: PALETTE.editorialSurface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 28,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    maxHeight: '78%',
    zIndex: 2,
    elevation: 26,
  },
  handlePillWrap: {
    alignItems: 'center',
    paddingBottom: 12,
  },
  handlePill: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  trackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  trackImage: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#1E1B26',
  },
  trackText: {
    flex: 1,
    marginLeft: 14,
    marginRight: 8,
  },
  trackTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  trackArtist: {
    fontSize: 13,
    color: PALETTE.zincSoft,
    marginTop: 3,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusToast: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(251, 103, 57, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 103, 57, 0.4)',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginTop: 12,
    gap: 8,
  },
  statusToastError: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  statusText: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  statusTextError: {
    color: '#FCA5A5',
  },
  menuOptions: {
    paddingTop: 14,
    paddingBottom: 6,
    gap: 10,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 62,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: '#1E1B26',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(251, 103, 57, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  iconBoxCoralFilled: {
    backgroundColor: PALETTE.coralAccent,
  },
  menuItemTextCol: {
    flex: 1,
    marginRight: 8,
  },
  menuItemTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  menuItemSubtitle: {
    fontSize: 12.5,
    color: PALETTE.zincSoft,
    marginTop: 2,
  },
  playlistSection: {
    paddingTop: 14,
    maxHeight: 320,
  },
  playlistSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  pickerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 6,
  },
  playlistSectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  newPlaylistBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: PALETTE.coralAccent,
    borderRadius: 18,
  },
  newPlaylistBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: PALETTE.coralInk,
  },
  createRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  createInput: {
    flex: 1,
    height: 44,
    backgroundColor: '#1E1B26',
    borderRadius: 12,
    paddingHorizontal: 14,
    color: PALETTE.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  createSaveBtn: {
    backgroundColor: PALETTE.coralAccent,
    borderRadius: 12,
    paddingHorizontal: 18,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  createSaveBtnText: {
    color: PALETTE.coralInk,
    fontWeight: '800',
    fontSize: 13.5,
  },
  playlistScroll: {
    maxHeight: 220,
  },
  emptyPlaylist: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyText: {
    color: PALETTE.zincSoft,
    fontSize: 13.5,
  },
  createFirstBtn: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: PALETTE.coralAccent,
    borderRadius: 20,
    minHeight: 44,
    justifyContent: 'center',
  },
  createFirstText: {
    color: PALETTE.coralInk,
    fontSize: 13,
    fontWeight: '800',
  },
  playlistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  playlistIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(251, 103, 57, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  playlistTextWrapper: {
    flex: 1,
  },
  playlistName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  playlistCount: {
    fontSize: 12,
    color: PALETTE.zincSoft,
    marginTop: 2,
  },
});
