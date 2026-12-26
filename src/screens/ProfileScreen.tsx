import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  FlatList,
  Switch,
  Pressable,
  TouchableOpacity,
  Modal,
  Platform,
  StatusBar,
  Keyboard,
  KeyboardAvoidingView,
} from 'react-native';
import Image from '../components/common/ArtworkImage';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useIsFocused, useFocusEffect } from '@react-navigation/native';
import { FocusTransitionView } from '../components/common/FocusTransitionView';
import {
  User,
  Camera,
  Trash2,
  Check,
  ChevronRight,
  ChevronLeft,
  X,
  ImagePlus,
  Pencil,
  Globe,
  Play,
  Crown,
  Heart,
  ListMusic,
  History,
} from 'lucide-react-native';
import { useProfileStore } from '../store/useProfileStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { PlayerManager } from '../services/audio/playerManager';
import { isDevFounder } from '../services/security/securityService';
import { TrackMenuModal } from '../components/player/TrackMenuModal';
import { Track } from '../types/music';
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../theme/colors';

const BANNER_PRESETS = [
  '#0C0608',
  '#261319',
  '#3A121E',
  '#52192A',
  '#301420',
  '#421626',
  '#2C1822',
  '#1C0C12',
];

interface BannerColorPickerProps {
  selectedColor: string;
  hasImage: boolean;
  onSelect: (color: string) => void;
}

const BannerColorPicker: React.FC<BannerColorPickerProps> = ({
  selectedColor,
  hasImage,
  onSelect,
}) => (
  <View style={styles.bannerColorRow}>
    {BANNER_PRESETS.map((color) => {
      const isSelected = selectedColor === color && !hasImage;
      return (
        <TouchableOpacity
          key={color}
          activeOpacity={0.8}
          onPress={() => onSelect(color)}
          style={[
            styles.colorDot,
            { backgroundColor: color },
            isSelected && styles.colorDotSelected,
          ]}
          accessibilityRole="button"
          accessibilityState={{ selected: isSelected }}
          accessibilityLabel={`Pilih warna banner ${color}`}
        >
          {isSelected && (
            <Check size={14} color={PALETTE.textPrimary} strokeWidth={3} />
          )}
        </TouchableOpacity>
      );
    })}
  </View>
);

export const ProfileScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 20
  );

  const { currentTrack, isPlaying, playTrack, openNowPlaying } = usePlayerStore();
  const {
    displayName,
    bio,
    bannerColor,
    bannerImageUri,
    photoUri,
    stats,
    profileSongs,
    settings,
    updateProfile,
    pickAndSaveProfilePhoto,
    removeProfilePhoto,
    pickAndSaveBannerImage,
    removeBannerImage,
    updateSetting,
    refreshProfileSongs,
  } = useProfileStore();

  const isFocused = useIsFocused();

  useEffect(() => {
    if (isFocused) {
      refreshProfileSongs();
    }
  }, [isFocused, stats.likedCount]);

  const displayedSongs = (profileSongs || []).slice(0, 10);

  useEffect(() => {
    if (isFocused && displayedSongs.length > 0) {
      PlayerManager.prewarmTracks(displayedSongs);
    }
  }, [isFocused, displayedSongs.length]);
  const isEn = settings.language === 'en';

  const [activeTab, setActiveTab] = useState<'main' | 'activity' | 'settings'>('main');
  const mainScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const songsListRef = useRef<FlatList<Track>>(null);
  const toastTimerRef = useRef<any>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        Keyboard.dismiss();
        mainScrollRef.current?.scrollTo({ y: 0, animated: false });
        songsListRef.current?.scrollToOffset({ offset: 0, animated: false });
        setActiveTab('main');
      };
    }, [])
  );

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isLangModalOpen, setIsLangModalOpen] = useState(false);
  const [selectedMenuTrack, setSelectedMenuTrack] = useState<Track | null>(null);

  const [editName, setEditName] = useState(displayName);
  const [editBio, setEditBio] = useState(bio);
  const [editBannerColor, setEditBannerColor] = useState(bannerColor);

  const openEditModal = () => {
    setEditName(displayName);
    setEditBio(bio);
    setEditBannerColor(bannerColor);
    setIsEditModalOpen(true);
  };

  const handleSaveProfile = () => {
    updateProfile({
      displayName: editName,
      bio: editBio,
      bannerColor: editBannerColor,
    });
    setIsEditModalOpen(false);
    showToast(isEn ? 'Profile saved.' : 'Profil disimpan.');
  };

  const handlePickBanner = async () => {
    const success = await pickAndSaveBannerImage();
    if (success) {
      showToast(isEn ? 'Banner image updated.' : 'Gambar banner diperbarui.');
    }
  };

  const handleRemoveBanner = async () => {
    await removeBannerImage();
    showToast(
      isEn ? 'Banner image removed.' : 'Gambar banner dihapus, kembali ke warna preset.'
    );
  };

  const t = {
    likedSongs: isEn ? 'Pinned Favorites' : 'Lagu Pilihan Profil',
    tabMain: isEn ? 'Main' : 'Utama',
    tabActivity: isEn ? 'Activity' : 'Aktivitas',
    tabSettings: isEn ? 'Settings' : 'Pengaturan',
    activityHeader: isEn ? 'Local Activity Statistics' : 'Statistik Aktivitas Lokal',
    statLiked: isEn ? 'Liked Songs' : 'Lagu Disukai',
    statPlaylists: isEn ? 'Playlists' : 'Daftar Putar',
    statHistory: isEn ? 'Play History' : 'Riwayat Putar',
    managePlaylists: isEn ? 'Manage My Playlists' : 'Kelola Playlist Saya',
    langHeader: isEn ? 'Language' : 'Bahasa',
    selectLangTitle: isEn ? 'Select Language' : 'Pilih Bahasa',
    playbackHeader: isEn ? 'Playback & Caching' : 'Pemutar & Caching',
    gaplessTitle: 'Gapless Playback',
    gaplessDesc: isEn
      ? 'Smooth transition between queue tracks without gaps.'
      : 'Transisi halus tanpa jeda antar lagu di antrean.',
    cachingTitle: isEn ? 'Local Audio Caching' : 'Audio Caching Lokal',
    cachingDesc: isEn
      ? 'Cache recently played music locally to save data.'
      : 'Simpan potongan lagu yang baru diputar agar hemat kuota.',
    editProfileTitle: isEn ? 'Edit Profile' : 'Edit Profil',
    avatarSection: isEn ? 'Profile Photo' : 'Foto Profil',
    pickAvatarBtn: isEn ? 'Change Photo from Gallery' : 'Ganti Foto dari Galeri',
    chooseAvatarBtn: isEn ? 'Choose Photo from Gallery' : 'Pilih Foto dari Galeri',
    removeAvatarBtn: isEn ? 'Remove Photo' : 'Hapus Foto',
    bannerSection: isEn ? 'Banner Color' : 'Warna Banner',
    pickBannerBtn: isEn ? 'Choose Banner from Device' : 'Ambil Banner dari Perangkat',
    changeBannerBtn: isEn ? 'Change Banner from Gallery' : 'Ganti Banner dari Galeri',
    usernameLabel: isEn ? 'Username' : 'Username',
    usernamePlaceholder: isEn ? 'Enter your username' : 'Masukkan username Anda',
    bioLabel: isEn ? 'Bio' : 'Bio',
    bioPlaceholder: isEn ? 'Write your profile bio...' : 'Tulis bio profil Anda...',
    saveQuick: isEn ? 'Save' : 'Simpan',
    aboutHeader: isEn ? 'About App' : 'Tentang Aplikasi',
    versionLabel: isEn ? 'Version' : 'Versi',
    developerLabel: isEn ? 'Developer' : 'Pengembang',
  };

  return (
    <View style={styles.screenRoot}>
      <FocusTransitionView>
        <ScrollView
          ref={mainScrollRef}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ height: topInset, backgroundColor: PALETTE.base }} />

          <View
            style={[
              styles.bannerContainer,
              { backgroundColor: bannerColor || PALETTE.surfaceElevated },
            ]}
          >
            {bannerImageUri && (
              <Image
                source={{ uri: bannerImageUri }}
                style={styles.bannerImage}
                resizeMode="cover"
                alt="Banner profil"
              />
            )}

            <LinearGradient
              colors={['transparent', 'rgba(12, 6, 8, 0.55)', PALETTE.base]}
              locations={[0.4, 0.8, 1]}
              style={styles.bannerFade}
              pointerEvents="none"
            />

            <TouchableOpacity
              activeOpacity={0.78}
              onPress={openEditModal}
              style={styles.bannerPencilBtn}
              accessibilityRole="button"
              accessibilityLabel={t.editProfileTitle}
            >
              <Pencil size={16} color={PALETTE.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={styles.avatarRow}>
            <View style={styles.avatarCircle}>
              {photoUri ? (
                <Image
                  source={{ uri: photoUri }}
                  style={styles.avatarImage}
                  alt="Foto profil pengguna"
                />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <User size={42} color={PALETTE.textSecondary} />
                </View>
              )}
            </View>
          </View>

          <View style={styles.profileInfoSection}>
            <View style={styles.nameRow}>
              <Text style={styles.displayName}>{displayName}</Text>
              {isDevFounder() && (
                <Crown size={17} color={PALETTE.accent} fill={PALETTE.accent} />
              )}
            </View>

            {bio ? <Text style={styles.bioText}>{bio}</Text> : null}

            {toastMessage && (
              <View style={styles.inlineToast}>
                <Check size={15} color={PALETTE.steelAccent} />
                <Text style={styles.inlineToastText}>{toastMessage}</Text>
              </View>
            )}

            {/* Recessed Studio Segmented Switcher (matches Beranda signature) */}
            <View style={styles.segmentedTrack} accessibilityRole="tablist">
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('main')}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'main' }}
                style={[styles.segmentTab, activeTab === 'main' && styles.segmentTabActive]}
              >
                <Text style={[styles.segmentTabText, activeTab === 'main' && styles.segmentTabTextActive]}>
                  {t.tabMain}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('activity')}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'activity' }}
                style={[styles.segmentTab, activeTab === 'activity' && styles.segmentTabActive]}
              >
                <Text style={[styles.segmentTabText, activeTab === 'activity' && styles.segmentTabTextActive]}>
                  {t.tabActivity}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('settings')}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'settings' }}
                style={[styles.segmentTab, activeTab === 'settings' && styles.segmentTabActive]}
              >
                <Text style={[styles.segmentTabText, activeTab === 'settings' && styles.segmentTabTextActive]}>
                  {t.tabSettings}
                </Text>
              </TouchableOpacity>
            </View>

            {activeTab === 'main' && (
              <View style={styles.tabContentContainer}>
                <View style={styles.favoriteSectionContainer}>
                  <Text style={styles.sectionHeaderLabel}>{t.likedSongs}</Text>

                  {displayedSongs.length > 0 ? (
                    <FlatList
                      ref={songsListRef}
                      horizontal
                      data={displayedSongs}
                      keyExtractor={(song) => song.id}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.favoriteCarouselContent}
                      renderItem={({ item: song, index: songIndex }) => {
                        const isCurrent = currentTrack?.id === song.id;
                        const cardArtwork =
                          song.artwork && !song.artwork.includes('photo-1511671782779-c97d3d27a1d4')
                            ? song.artwork
                            : song.id?.startsWith('yt_')
                            ? `https://i.ytimg.com/vi/${song.id.replace('yt_', '')}/hqdefault.jpg`
                            : undefined;

                        return (
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPressIn={() => PlayerManager.prewarmTrack(song)}
                            onPress={() => {
                              if (songIndex === displayedSongs.length - 1 && displayedSongs.length > 1) {
                                const otherFavorites = displayedSongs.filter((s) => s.id !== song.id);
                                const shuffledFavorites = [...otherFavorites].sort(() => 0.5 - Math.random());
                                playTrack(song, [song, ...shuffledFavorites], 'profile_favorites');
                              } else {
                                playTrack(song, displayedSongs, 'profile_favorites');
                              }
                              openNowPlaying();
                            }}
                            onLongPress={() => setSelectedMenuTrack(song)}
                            accessibilityRole="button"
                            accessibilityLabel={`Putar ${song.title} oleh ${song.artist}`}
                            style={styles.favoriteCarouselCard}
                          >
                            <View style={[styles.favoriteCardImageWrap, isCurrent && styles.favoriteCardActiveBorder]}>
                              {cardArtwork ? (
                                <Image
                                  source={{ uri: cardArtwork, cache: 'force-cache' }}
                                  style={styles.favoriteCardImage}
                                  alt={`Sampul ${song.title}`}
                                />
                              ) : (
                                <View style={styles.favoriteCardFallback}>
                                  <User size={24} color={PALETTE.textMuted} />
                                </View>
                              )}
                              <View
                                style={[
                                  styles.cardPlayBadge,
                                  isCurrent && isPlaying && styles.cardPlayBadgeActive,
                                ]}
                              >
                                <Play
                                  size={11}
                                  color={isCurrent && isPlaying ? PALETTE.accentInk : PALETTE.textPrimary}
                                  fill={isCurrent && isPlaying ? PALETTE.accentInk : PALETTE.textPrimary}
                                  style={{ marginLeft: 1 }}
                                />
                              </View>
                            </View>
                            <Text numberOfLines={1} style={styles.favoriteCardTitle}>
                              {song.title}
                            </Text>
                            <Text numberOfLines={1} style={styles.favoriteCardArtist}>
                              {song.artist}
                            </Text>
                          </TouchableOpacity>
                        );
                      }}
                    />
                  ) : (
                    <View style={styles.emptyFavoriteCard}>
                      <Text style={styles.emptyFavoriteSubtitle}>
                        Anda belum menyematkan lagu pilihan ke profil.
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            )}

            {activeTab === 'activity' && (
              <View style={styles.tabContentContainer}>
                <Text style={styles.sectionHeaderLabel}>{t.activityHeader}</Text>

                <View style={styles.statsGrid}>
                  <View style={styles.statBox}>
                    <Heart size={18} color={PALETTE.steelAccent} />
                    <Text style={styles.statValue}>{stats.likedCount}</Text>
                    <Text style={styles.statLabel}>{t.statLiked}</Text>
                  </View>

                  <View style={styles.statBox}>
                    <ListMusic size={18} color={PALETTE.steelAccent} />
                    <Text style={styles.statValue}>{stats.playlistCount}</Text>
                    <Text style={styles.statLabel}>{t.statPlaylists}</Text>
                  </View>

                  <View style={styles.statBox}>
                    <History size={18} color={PALETTE.steelAccent} />
                    <Text style={styles.statValue}>{stats.playedHistoryCount}</Text>
                    <Text style={styles.statLabel}>{t.statHistory}</Text>
                  </View>
                </View>

                <TouchableOpacity
                  activeOpacity={0.76}
                  style={styles.listRowCard}
                  onPress={() => navigation.navigate('Koleksi', { initialTab: 'playlists' })}
                  accessibilityRole="button"
                >
                  <Text style={styles.cardTitle}>{t.managePlaylists}</Text>
                  <ChevronRight size={18} color={PALETTE.textMuted} />
                </TouchableOpacity>
              </View>
            )}

            {activeTab === 'settings' && (
              <View style={styles.tabContentContainer}>
                <Text style={styles.sectionHeaderLabel}>{t.langHeader}</Text>
                <TouchableOpacity
                  activeOpacity={0.76}
                  style={styles.settingsCard}
                  onPress={() => setIsLangModalOpen(true)}
                  accessibilityRole="button"
                >
                  <View style={styles.langPickerRow}>
                    <View style={styles.langLeft}>
                      <Globe size={19} color={PALETTE.steelAccent} />
                      <View>
                        <Text style={styles.cardTitle}>{t.langHeader}</Text>
                        <Text style={styles.langSubLabel}>
                          {settings.language === 'en' ? 'English (US)' : 'Bahasa Indonesia'}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.langRight}>
                      <Text style={styles.langBadgeText}>
                        {settings.language === 'en' ? 'EN' : 'ID'}
                      </Text>
                      <ChevronRight size={18} color={PALETTE.textMuted} />
                    </View>
                  </View>
                </TouchableOpacity>

                <Text style={[styles.sectionHeaderLabel, { marginTop: SPACING.xl }]}>
                  {t.playbackHeader}
                </Text>

                <View style={styles.settingsCard}>
                  <View style={[styles.settingRow, styles.settingRowBorder]}>
                    <View style={styles.settingInfo}>
                      <Text style={styles.settingLabel}>{t.gaplessTitle}</Text>
                      <Text style={styles.settingDesc}>{t.gaplessDesc}</Text>
                    </View>
                    <Switch
                      value={settings.gaplessPlayback}
                      onValueChange={(val) => updateSetting('gaplessPlayback', val)}
                      trackColor={{ false: PALETTE.surfaceContainerHigh, true: PALETTE.steelAccent }}
                      thumbColor={settings.gaplessPlayback ? PALETTE.accent : PALETTE.textMuted}
                    />
                  </View>

                  <View style={styles.settingRow}>
                    <View style={styles.settingInfo}>
                      <Text style={styles.settingLabel}>{t.cachingTitle}</Text>
                      <Text style={styles.settingDesc}>{t.cachingDesc}</Text>
                    </View>
                    <Switch
                      value={settings.audioCaching}
                      onValueChange={(val) => updateSetting('audioCaching', val)}
                      trackColor={{ false: PALETTE.surfaceContainerHigh, true: PALETTE.steelAccent }}
                      thumbColor={settings.audioCaching ? PALETTE.accent : PALETTE.textMuted}
                    />
                  </View>
                </View>

                <Text style={[styles.sectionHeaderLabel, { marginTop: SPACING.xl }]}>
                  {t.aboutHeader}
                </Text>

                <View style={styles.settingsCard}>
                  <View style={[styles.settingRow, styles.settingRowBorder]}>
                    <Text style={styles.settingLabel}>{t.versionLabel}</Text>
                    <Text style={styles.langSubLabel}>v2.1.0</Text>
                  </View>

                  <View style={styles.settingRow}>
                    <Text style={styles.settingLabel}>{t.developerLabel}</Text>
                    <Text style={styles.langSubLabel}>Mcrearust</Text>
                  </View>
                </View>
              </View>
            )}
          </View>
        </ScrollView>

        {/* Edit Profile Modal */}
        <Modal
          visible={isEditModalOpen}
          animationType="slide"
          transparent={false}
          statusBarTranslucent={true}
          onRequestClose={() => setIsEditModalOpen(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[styles.editFullScreenRoot, { paddingTop: topInset }]}
          >
            <View style={styles.editFullScreenHeader}>
              <TouchableOpacity
                activeOpacity={0.74}
                onPress={() => setIsEditModalOpen(false)}
                style={styles.editBackBtn}
                accessibilityRole="button"
                accessibilityLabel="Kembali"
              >
                <ChevronLeft size={22} color={PALETTE.textPrimary} />
              </TouchableOpacity>

              <Text style={styles.editFullScreenTitle}>{t.editProfileTitle}</Text>

              <TouchableOpacity
                activeOpacity={0.82}
                onPress={handleSaveProfile}
                style={styles.editHeaderSaveBtn}
                accessibilityRole="button"
              >
                <Text style={styles.editHeaderSaveBtnText}>{t.saveQuick}</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.editFullScreenScroll}
            >
              <Text style={[styles.inputLabel, { marginTop: SPACING.xs }]}>{t.bannerSection}</Text>

              <View
                style={[
                  styles.modalBannerPreview,
                  { backgroundColor: editBannerColor || PALETTE.surfaceElevated },
                ]}
              >
                {bannerImageUri && (
                  <Image
                    source={{ uri: bannerImageUri }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                    alt="Pratinjau banner profil"
                  />
                )}
                <View style={styles.bannerRatioBadge}>
                  <Text style={styles.bannerRatioText}>16:9</Text>
                </View>
              </View>

              <BannerColorPicker
                selectedColor={editBannerColor}
                hasImage={Boolean(bannerImageUri)}
                onSelect={(color) => {
                  setEditBannerColor(color);
                  if (bannerImageUri) removeBannerImage();
                }}
              />

              <View style={styles.bannerGalleryRow}>
                <TouchableOpacity
                  activeOpacity={0.78}
                  onPress={handlePickBanner}
                  style={styles.pickBannerBtn}
                  accessibilityRole="button"
                >
                  <ImagePlus size={16} color={PALETTE.textPrimary} />
                  <Text style={styles.pickBannerBtnText}>
                    {bannerImageUri ? t.changeBannerBtn : t.pickBannerBtn}
                  </Text>
                </TouchableOpacity>

                {bannerImageUri && (
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={handleRemoveBanner}
                    style={styles.removeBannerBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Hapus banner"
                  >
                    <Trash2 size={16} color={PALETTE.destructive} />
                  </TouchableOpacity>
                )}
              </View>

              <Text style={styles.inputLabel}>{t.avatarSection}</Text>
              <View style={styles.editAvatarRow}>
                <View style={styles.editAvatarPreviewCircle}>
                  {photoUri ? (
                    <Image
                      source={{ uri: photoUri }}
                      style={styles.avatarImage}
                      alt="Pratinjau foto profil"
                    />
                  ) : (
                    <View style={styles.avatarPlaceholder}>
                      <User size={30} color={PALETTE.textSecondary} />
                    </View>
                  )}
                </View>

                <View style={styles.editAvatarActions}>
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={pickAndSaveProfilePhoto}
                    style={styles.pickAvatarBtn}
                    accessibilityRole="button"
                  >
                    <Camera size={15} color={PALETTE.textPrimary} />
                    <Text style={styles.pickAvatarBtnText}>
                      {photoUri ? t.pickAvatarBtn : t.chooseAvatarBtn}
                    </Text>
                  </TouchableOpacity>

                  {photoUri && (
                    <TouchableOpacity
                      activeOpacity={0.78}
                      onPress={removeProfilePhoto}
                      style={styles.removeAvatarBtn}
                      accessibilityRole="button"
                    >
                      <Trash2 size={15} color={PALETTE.destructive} />
                      <Text style={styles.removeAvatarBtnText}>{t.removeAvatarBtn}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <Text style={styles.inputLabel}>{t.usernameLabel}</Text>
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder={t.usernamePlaceholder}
                placeholderTextColor={PALETTE.textMuted}
                style={styles.textInput}
                maxLength={30}
              />

              <Text style={styles.inputLabel}>{t.bioLabel}</Text>
              <TextInput
                value={editBio}
                onChangeText={setEditBio}
                placeholder={t.bioPlaceholder}
                placeholderTextColor={PALETTE.textMuted}
                style={[styles.textInput, styles.textArea]}
                multiline
                numberOfLines={3}
                maxLength={160}
              />
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>

        {/* Bottom Sheet: Language Selection */}
        <Modal
          visible={isLangModalOpen}
          animationType="fade"
          transparent={true}
          statusBarTranslucent={true}
          onRequestClose={() => setIsLangModalOpen(false)}
        >
          <View style={styles.sheetBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setIsLangModalOpen(false)}
            />
            <View style={[styles.langSheetCard, { paddingBottom: Math.max(insets.bottom, 20) }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.langModalHeader}>
                <Text style={styles.langModalTitle}>{t.selectLangTitle}</Text>
                <TouchableOpacity
                  activeOpacity={0.72}
                  onPress={() => setIsLangModalOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Tutup pilihan bahasa"
                  style={styles.langCloseBtn}
                >
                  <X size={18} color={PALETTE.textPrimary} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                activeOpacity={0.76}
                style={[
                  styles.langOptionItem,
                  settings.language === 'id' && styles.langOptionItemActive,
                ]}
                onPress={() => {
                  updateSetting('language', 'id');
                  setIsLangModalOpen(false);
                }}
                accessibilityRole="button"
              >
                <View style={styles.langOptionRow}>
                  <Text style={styles.langCodeText}>ID</Text>
                  <View>
                    <Text style={styles.langOptionText}>Bahasa Indonesia</Text>
                    <Text style={styles.langOptionSub}>Indonesia (ID)</Text>
                  </View>
                </View>
                {settings.language === 'id' && (
                  <Check size={18} color={PALETTE.steelAccent} strokeWidth={2.8} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.76}
                style={[
                  styles.langOptionItem,
                  styles.langOptionLast,
                  settings.language === 'en' && styles.langOptionItemActive,
                ]}
                onPress={() => {
                  updateSetting('language', 'en');
                  setIsLangModalOpen(false);
                }}
                accessibilityRole="button"
              >
                <View style={styles.langOptionRow}>
                  <Text style={styles.langCodeText}>EN</Text>
                  <View>
                    <Text style={styles.langOptionText}>English</Text>
                    <Text style={styles.langOptionSub}>English (US)</Text>
                  </View>
                </View>
                {settings.language === 'en' && (
                  <Check size={18} color={PALETTE.steelAccent} strokeWidth={2.8} />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <TrackMenuModal
          track={selectedMenuTrack}
          visible={Boolean(selectedMenuTrack)}
          onClose={() => {
            setSelectedMenuTrack(null);
            refreshProfileSongs();
          }}
        />
      </FocusTransitionView>
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: PALETTE.base,
  },
  scrollContent: {
    paddingBottom: 162,
  },
  bannerContainer: {
    width: '100%',
    aspectRatio: 16 / 9,
    position: 'relative',
    overflow: 'hidden',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  bannerFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '60%',
  },
  modalBannerPreview: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: PALETTE.border,
    position: 'relative',
  },
  bannerRatioBadge: {
    position: 'absolute',
    top: SPACING.sm,
    right: SPACING.sm,
    backgroundColor: 'rgba(12, 6, 8, 0.78)',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderRadius: 6,
  },
  bannerRatioText: {
    color: PALETTE.textPrimary,
    fontSize: 10.5,
    fontWeight: TYPE_WEIGHT.semibold,
    fontVariant: ['tabular-nums'],
  },
  bannerPencilBtn: {
    position: 'absolute',
    top: SPACING.md,
    right: 14,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(12, 6, 8, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    zIndex: 10,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: SPACING.lg,
    marginTop: -44,
  },
  avatarCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 4,
    borderColor: PALETTE.base,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.surfaceElevated,
  },
  profileInfoSection: {
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.md,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  displayName: {
    fontSize: 24,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.4,
  },
  bioText: {
    fontSize: 13.5,
    color: PALETTE.textSecondary,
    marginTop: 6,
    lineHeight: 19,
  },
  inlineToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.md,
    paddingVertical: 10,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  inlineToastText: {
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textPrimary,
  },
  segmentedTrack: {
    flexDirection: 'row',
    backgroundColor: PALETTE.surfaceRecessed,
    borderRadius: RADIUS.md,
    padding: 3,
    marginTop: SPACING.lg,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  segmentTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentTabActive: {
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  segmentTabText: {
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textMuted,
  },
  segmentTabTextActive: {
    color: PALETTE.textPrimary,
    fontWeight: TYPE_WEIGHT.bold,
  },
  tabContentContainer: {
    marginTop: SPACING.lg,
  },
  sectionHeaderLabel: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textMuted,
    marginBottom: 8,
  },
  favoriteSectionContainer: {
    marginBottom: SPACING.sm,
    width: '100%',
  },
  favoriteCarouselContent: {
    gap: SPACING.md,
    paddingRight: SPACING.xl,
    paddingBottom: SPACING.xs,
    paddingTop: SPACING.xs,
  },
  favoriteCarouselCard: {
    width: 112,
  },
  favoriteCardImageWrap: {
    width: 112,
    height: 112,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  favoriteCardActiveBorder: {
    borderColor: PALETTE.steelAccent,
    borderWidth: 1.5,
  },
  favoriteCardImage: {
    width: '100%',
    height: '100%',
  },
  favoriteCardFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.surfaceElevated,
  },
  cardPlayBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(12, 6, 8, 0.80)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardPlayBadgeActive: {
    backgroundColor: PALETTE.accent,
  },
  favoriteCardTitle: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.semibold,
    marginTop: 6,
  },
  favoriteCardArtist: {
    color: PALETTE.textMuted,
    fontSize: 11.5,
    fontWeight: TYPE_WEIGHT.medium,
    marginTop: 2,
  },
  emptyFavoriteCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  emptyFavoriteSubtitle: {
    color: PALETTE.textMuted,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.medium,
    textAlign: 'center',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: SPACING.xs,
  },
  statBox: {
    flex: 1,
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: PALETTE.border,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  statValue: {
    fontSize: 20,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: 11.5,
    color: PALETTE.textMuted,
    textAlign: 'center',
  },
  listRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    marginTop: SPACING.md,
    paddingHorizontal: 14,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  settingsCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: PALETTE.border,
    paddingHorizontal: 14,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  langPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 58,
    paddingVertical: SPACING.md,
  },
  langLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  langSubLabel: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  langRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  langBadgeText: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textSecondary,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 60,
    paddingVertical: SPACING.md,
  },
  settingRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  settingInfo: {
    flex: 1,
    marginRight: SPACING.md,
  },
  settingLabel: {
    fontSize: 14.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  settingDesc: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    marginTop: 2,
    lineHeight: 18,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 4, 6, 0.78)',
    justifyContent: 'flex-end',
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: PALETTE.borderStrong,
    alignSelf: 'center',
    marginBottom: SPACING.md,
  },
  langSheetCard: {
    backgroundColor: PALETTE.surfaceElevated,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingTop: 10,
    paddingHorizontal: SPACING.xl,
    borderTopWidth: 1,
    borderColor: PALETTE.borderStrong,
  },
  langModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  langModalTitle: {
    fontSize: 17,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  langCloseBtn: {
    width: 44,
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  langOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 58,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  langOptionLast: {
    borderBottomWidth: 0,
  },
  langOptionItemActive: {
    backgroundColor: PALETTE.steelSubtle,
    borderRadius: RADIUS.md,
  },
  langOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  langCodeText: {
    width: 28,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textSecondary,
  },
  langOptionText: {
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textPrimary,
  },
  langOptionSub: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: 1,
  },
  editFullScreenRoot: {
    flex: 1,
    backgroundColor: PALETTE.base,
  },
  editFullScreenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  editBackBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editFullScreenTitle: {
    fontSize: 17,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  editHeaderSaveBtn: {
    backgroundColor: PALETTE.accent,
    minHeight: 40,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editHeaderSaveBtnText: {
    color: PALETTE.accentInk,
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.bold,
  },
  editFullScreenScroll: {
    padding: SPACING.xl,
    paddingBottom: 50,
  },
  editAvatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: SPACING.sm,
    marginTop: 6,
  },
  editAvatarPreviewCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    overflow: 'hidden',
  },
  editAvatarActions: {
    flex: 1,
    gap: SPACING.sm,
  },
  pickAvatarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.surface,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: PALETTE.border,
    gap: 6,
  },
  pickAvatarBtnText: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  removeAvatarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.destructiveBg,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: PALETTE.destructiveBorder,
    gap: 6,
  },
  removeAvatarBtnText: {
    color: PALETTE.destructive,
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: TYPE_WEIGHT.semibold,
    color: PALETTE.textMuted,
    marginBottom: SPACING.sm,
    marginTop: 14,
  },
  bannerColorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    marginBottom: 10,
  },
  colorDot: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: PALETTE.borderStrong,
  },
  colorDotSelected: {
    borderColor: PALETTE.accent,
    borderWidth: 2,
  },
  bannerGalleryRow: {
    flexDirection: 'row',
    gap: 10,
    marginVertical: 6,
  },
  pickBannerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.surface,
    minHeight: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: PALETTE.border,
    gap: SPACING.sm,
  },
  pickBannerBtnText: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.semibold,
  },
  removeBannerBtn: {
    backgroundColor: PALETTE.destructiveBg,
    minWidth: 46,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PALETTE.destructiveBorder,
  },
  textInput: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    paddingVertical: SPACING.md,
    color: PALETTE.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  textArea: {
    height: 84,
    textAlignVertical: 'top',
  },
});
