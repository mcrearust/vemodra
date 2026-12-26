import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  Pressable,
  TouchableOpacity,
  FlatList,
  TextInput,
  Alert,
  Platform,
  Animated,
  Easing,
  KeyboardAvoidingView,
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
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';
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
          'Batas Lagu Profil',
          'Profil sudah mencapai batas 10 lagu. Hapus salah satu lagu dari profil terlebih dahulu.'
        );
        setStatusMessage('Batas 10 lagu profil tercapai.');
        return;
      }

      setIsActionPending(true);
      const result = await DatabaseService.addProfileSong(track);

      if (!result.success) {
        Alert.alert(
          'Batas Lagu Profil',
          result.message || 'Maksimal 10 lagu yang dapat ditampilkan di profil.'
        );
        setStatusMessage(result.message || 'Batas 10 lagu profil tercapai.');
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
    (statusMessage!.includes('Batas') ||
      statusMessage!.includes('penuh') ||
      statusMessage!.includes('Gagal') ||
      statusMessage!.includes('sudah ada'));

  const modalBody = (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.sheetOverlayWrap}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheetContainer,
          { transform: [{ translateY: sheetSlideAnim }] },
        ]}
      >
        <View style={styles.handlePillWrap}>
          <View style={styles.handlePill} />
        </View>

        <View style={styles.trackHeader}>
          <Image
            source={{
              uri:
                track.artwork ||
                'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?w=500&q=80',
              cache: 'force-cache',
            }}
            style={styles.trackImage}
            alt={`Sampul ${track.title}`}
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
            activeOpacity={0.72}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Tutup menu lagu"
            style={styles.closeBtn}
          >
            <X size={20} color={PALETTE.textSecondary} />
          </TouchableOpacity>
        </View>

        {statusMessage && (
          <View
            style={[
              styles.statusToast,
              isErrorStatus && styles.statusToastError,
            ]}
          >
            {isErrorStatus ? (
              <AlertCircle size={16} color={PALETTE.destructive} />
            ) : (
              <Check size={16} color={PALETTE.steelAccent} />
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
            <TouchableOpacity
              activeOpacity={0.74}
              style={styles.menuItem}
              onPress={handleOpenPlaylistPicker}
              accessibilityRole="button"
            >
              <ListMusic size={20} color={PALETTE.textPrimary} />
              <Text style={styles.menuItemTitle}>Tambahkan ke Playlist</Text>
              <ChevronRight size={18} color={PALETTE.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.74}
              style={styles.menuItem}
              onPress={handleToggleLike}
              accessibilityRole="button"
            >
              <Heart
                size={20}
                color={isLiked ? PALETTE.steelAccent : PALETTE.textPrimary}
                fill={isLiked ? PALETTE.steelAccent : 'transparent'}
              />
              <Text style={styles.menuItemTitle}>
                {isLiked ? 'Hapus dari Lagu Favorit' : 'Sukai Lagu'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.74}
              style={[styles.menuItem, styles.menuItemLast]}
              onPress={handleToggleProfileSong}
              accessibilityRole="button"
            >
              <UserCheck
                size={20}
                color={isInProfile ? PALETTE.steelAccent : PALETTE.textPrimary}
              />
              <Text style={styles.menuItemTitle}>
                {isInProfile ? 'Hapus dari Profil' : 'Tampilkan di Profil'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.playlistSection}>
            <View style={styles.playlistSectionHeader}>
              <TouchableOpacity
                activeOpacity={0.74}
                onPress={() => {
                  setShowPlaylistPicker(false);
                  setShowCreateInput(false);
                }}
                style={styles.pickerBackBtn}
                accessibilityRole="button"
              >
                <ChevronLeft size={20} color={PALETTE.textPrimary} />
                <Text style={styles.playlistSectionTitle}>Pilih Playlist</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setShowCreateInput(!showCreateInput)}
                style={styles.newPlaylistBtn}
                accessibilityRole="button"
              >
                <FolderPlus size={15} color={PALETTE.accentInk} />
                <Text style={styles.newPlaylistBtnText}>Buat Baru</Text>
              </TouchableOpacity>
            </View>

            {showCreateInput && (
              <View style={styles.createRow}>
                <TextInput
                  value={newPlaylistName}
                  onChangeText={setNewPlaylistName}
                  placeholder="Nama playlist baru..."
                  placeholderTextColor={PALETTE.textMuted}
                  style={styles.createInput}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={handleCreateNewPlaylist}
                />
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleCreateNewPlaylist}
                  style={styles.createSaveBtn}
                >
                  <Text style={styles.createSaveBtnText}>Simpan</Text>
                </TouchableOpacity>
              </View>
            )}

            <FlatList
              data={playlists}
              keyExtractor={(pl) => pl.id}
              style={styles.playlistScroll}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                !showCreateInput ? (
                  <View style={styles.emptyPlaylist}>
                    <Text style={styles.emptyText}>Belum ada playlist.</Text>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => setShowCreateInput(true)}
                      style={styles.createFirstBtn}
                    >
                      <Text style={styles.createFirstText}>Buat Playlist Pertama</Text>
                    </TouchableOpacity>
                  </View>
                ) : undefined
              }
              renderItem={({ item: pl }) => (
                <TouchableOpacity
                  activeOpacity={0.74}
                  style={styles.playlistItem}
                  onPress={() => handleAddToPlaylist(pl.id, pl.name)}
                >
                  <ListMusic size={20} color={PALETTE.textSecondary} />
                  <View style={styles.playlistTextWrapper}>
                    <Text style={styles.playlistName}>{pl.name}</Text>
                    <Text style={styles.playlistCount}>
                      {pl.trackCount || 0} lagu
                    </Text>
                  </View>
                  <Plus size={18} color={PALETTE.textSecondary} />
                </TouchableOpacity>
              )}
            />
          </View>
        )}
      </Animated.View>
    </KeyboardAvoidingView>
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
    backgroundColor: 'rgba(10, 4, 6, 0.78)',
  },
  sheetContainer: {
    backgroundColor: PALETTE.surfaceElevated,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingTop: 10,
    paddingHorizontal: SPACING.xl,
    paddingBottom: Platform.OS === 'ios' ? 36 : 28,
    borderTopWidth: 1,
    borderColor: PALETTE.borderStrong,
    maxHeight: '78%',
    zIndex: 2,
    elevation: 26,
  },
  handlePillWrap: {
    alignItems: 'center',
    paddingBottom: SPACING.md,
  },
  handlePill: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: PALETTE.borderStrong,
  },
  trackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  trackImage: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.sm,
    backgroundColor: PALETTE.surfaceContainerHigh,
  },
  trackText: {
    flex: 1,
    minWidth: 0,
    marginLeft: 14,
    marginRight: SPACING.sm,
  },
  trackTitle: {
    fontSize: 16,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  trackArtist: {
    fontSize: 13,
    color: PALETTE.textSecondary,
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
    backgroundColor: PALETTE.steelSoft,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
  statusToastError: {
    backgroundColor: PALETTE.destructiveBg,
    borderColor: PALETTE.destructiveBorder,
  },
  statusText: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.semibold,
    flex: 1,
  },
  statusTextError: {
    color: PALETTE.destructive,
  },
  menuOptions: {
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xs,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: SPACING.xs,
    gap: SPACING.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  menuItemLast: {
    borderBottomWidth: 0,
  },
  menuItemTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  playlistSection: {
    paddingTop: 14,
    maxHeight: 340,
  },
  playlistSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  pickerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 6,
  },
  playlistSectionTitle: {
    fontSize: 15.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  newPlaylistBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    gap: 6,
    paddingHorizontal: 14,
    backgroundColor: PALETTE.accent,
    borderRadius: RADIUS.full,
  },
  newPlaylistBtnText: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
  createRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  createInput: {
    flex: 1,
    height: 46,
    backgroundColor: PALETTE.surfaceRecessed,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    color: PALETTE.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  createSaveBtn: {
    backgroundColor: PALETTE.accent,
    borderRadius: RADIUS.md,
    paddingHorizontal: 18,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
  },
  createSaveBtnText: {
    color: PALETTE.accentInk,
    fontWeight: TYPE_WEIGHT.bold,
    fontSize: 13.5,
  },
  playlistScroll: {
    maxHeight: 220,
  },
  emptyPlaylist: {
    paddingVertical: SPACING.xxl,
    alignItems: 'center',
  },
  emptyText: {
    color: PALETTE.textSecondary,
    fontSize: 13.5,
  },
  createFirstBtn: {
    marginTop: SPACING.md,
    paddingVertical: 10,
    paddingHorizontal: SPACING.lg,
    backgroundColor: PALETTE.accent,
    borderRadius: RADIUS.full,
    minHeight: 44,
    justifyContent: 'center',
  },
  createFirstText: {
    color: PALETTE.accentInk,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.bold,
  },
  playlistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.xs,
    gap: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  playlistTextWrapper: {
    flex: 1,
    minWidth: 0,
  },
  playlistName: {
    fontSize: 14.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  playlistCount: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
});
