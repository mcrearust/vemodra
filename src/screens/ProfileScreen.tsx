import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Switch,
  Alert,
  TouchableOpacity,
  Modal,
  Platform,
  StatusBar,
} from 'react-native';
import Image from '../components/common/ArtworkImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useIsFocused, useFocusEffect } from '@react-navigation/native';
import { FocusTransitionView } from '../components/common/FocusTransitionView';
import {
  User,
  Camera,
  Trash2,
  Check,
  Heart,
  ListMusic,
  History,
  ChevronRight,
  ChevronLeft,
  X,
  Calendar,
  ImagePlus,
  Pencil,
  Globe,
  Play,
  Crown,
} from 'lucide-react-native';
import { useProfileStore } from '../store/useProfileStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { PlayerManager } from '../services/audio/playerManager';
import { DatabaseService } from '../services/storage/database';
import { isDevFounder } from '../services/security/securityService';
import { TrackMenuModal } from '../components/player/TrackMenuModal';
import { Track } from '../types/music';
import { PALETTE } from '../theme/colors';

const BANNER_PRESETS = [
  '#09080D',
  '#14121A',
  '#FB6739',
  '#C93556',
  '#812566',
  '#1E293B',
  '#0F766E',
  '#B45309',
];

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
    memberSince,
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

  React.useEffect(() => {
    if (isFocused) {
      refreshProfileSongs();
    }
  }, [isFocused, stats.likedCount]);

  const displayedSongs = (profileSongs || []).slice(0, 10);

  const isEn = settings.language === 'en';

  const [activeTab, setActiveTab] = useState<'main' | 'activity' | 'settings'>('main');
  const mainScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const songsHorizontalRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useFocusEffect(
    useCallback(() => {
      return () => {
        mainScrollRef.current?.scrollTo({ y: 0, animated: false });
        songsHorizontalRef.current?.scrollTo({ x: 0, animated: false });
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
    Alert.alert(
      isEn ? 'Success' : 'Sukses',
      isEn ? 'Profile successfully saved!' : 'Profil berhasil disimpan!'
    );
  };

  const handlePickBanner = async () => {
    const success = await pickAndSaveBannerImage();
    if (success) {
      Alert.alert(
        isEn ? 'Success' : 'Sukses',
        isEn ? 'Banner image successfully updated!' : 'Gambar banner berhasil diperbarui!'
      );
    }
  };

  const handleRemoveBanner = async () => {
    await removeBannerImage();
    Alert.alert(
      isEn ? 'Success' : 'Sukses',
      isEn ? 'Banner image removed, reset to color preset.' : 'Gambar banner dihapus, kembali ke warna preset.'
    );
  };

  const t = {
    memberSince: isEn ? 'Member Since' : 'Bergabung Sejak',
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
    playbackHeader: isEn ? 'Playback & Caching' : 'Pengaturan Pemutar & Caching',
    gaplessTitle: 'Gapless Playback',
    gaplessDesc: isEn
      ? 'Smooth transition between queue tracks without gaps.'
      : 'Transisi halus tanpa jeda antar lagu di antrean.',
    cachingTitle: isEn ? 'Local Audio Caching' : 'Audio Caching Lokal',
    cachingDesc: isEn
      ? 'Cache recently played music locally to save data.'
      : 'Simpan potongan lagu yang baru diputar agar hemat kuota internet.',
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

        {/* 16:9 Profile Banner */}
        <View
          style={[
            styles.bannerContainer,
            { backgroundColor: bannerColor || PALETTE.editorialSurface },
          ]}
        >
          {bannerImageUri && (
            <Image
              source={{ uri: bannerImageUri }}
              style={styles.bannerImage}
              resizeMode="cover"
            />
          )}

          <TouchableOpacity
            onPress={openEditModal}
            style={styles.bannerPencilBtn}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel={t.editProfileTitle}
          >
            <Pencil size={17} color={PALETTE.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Overlapping Profile Avatar */}
        <View style={styles.avatarRow}>
          <View style={styles.avatarWrapper}>
            <View style={styles.avatarCircle}>
              {photoUri ? (
                <Image source={{ uri: photoUri }} style={styles.avatarImage} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <User size={44} color={PALETTE.zincSoft} />
                </View>
              )}
            </View>
          </View>
        </View>

        {/* Profile Identity & Editorial Underline Tabs */}
        <View style={styles.profileInfoSection}>
          <View style={styles.nameRow}>
            <Text style={styles.displayName}>{displayName}</Text>
            {isDevFounder() && (
              <View style={styles.crownBadgeContainer}>
                <Crown size={17} color="#FFD700" fill="#FFD700" />
              </View>
            )}
          </View>

          {bio ? <Text style={styles.bioText}>{bio}</Text> : null}

          <View style={styles.tabsSegment} accessibilityRole="tablist">
            <TouchableOpacity
              onPress={() => setActiveTab('main')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'main' }}
              style={styles.tabSegmentItem}
            >
              <Text style={[styles.tabSegmentText, activeTab === 'main' && styles.tabSegmentTextActive]}>
                {t.tabMain}
              </Text>
              <View style={[styles.tabIndicator, activeTab !== 'main' && styles.tabIndicatorHidden]} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setActiveTab('activity')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'activity' }}
              style={styles.tabSegmentItem}
            >
              <Text style={[styles.tabSegmentText, activeTab === 'activity' && styles.tabSegmentTextActive]}>
                {t.tabActivity}
              </Text>
              <View style={[styles.tabIndicator, activeTab !== 'activity' && styles.tabIndicatorHidden]} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setActiveTab('settings')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'settings' }}
              style={styles.tabSegmentItem}
            >
              <Text style={[styles.tabSegmentText, activeTab === 'settings' && styles.tabSegmentTextActive]}>
                {t.tabSettings}
              </Text>
              <View style={[styles.tabIndicator, activeTab !== 'settings' && styles.tabIndicatorHidden]} />
            </TouchableOpacity>
          </View>

          {activeTab === 'main' && (
            <View style={styles.tabContentContainer}>
              <View style={styles.memberSinceCard}>
                <Text style={styles.sectionHeaderLabel}>{t.memberSince}</Text>
                <View style={styles.memberSinceRow}>
                  <View style={styles.memberIconCircle}>
                    <Calendar size={14} color={PALETTE.coralAccent} />
                  </View>
                  <Text style={styles.memberSinceText}>{memberSince || '-'}</Text>
                </View>
              </View>

              <View style={styles.favoriteSectionContainer}>
                <View style={styles.favoriteHeaderRow}>
                  <Text style={styles.sectionHeaderLabel}>{t.likedSongs}</Text>
                </View>

                {displayedSongs.length > 0 ? (
                  <ScrollView
                    ref={songsHorizontalRef}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.favoriteCarouselContent}
                  >
                    {displayedSongs.map((song, songIndex) => {
                      const isCurrent = currentTrack?.id === song.id;
                      const cardArtwork =
                        song.artwork && !song.artwork.includes('photo-1511671782779-c97d3d27a1d4')
                          ? song.artwork
                          : song.id?.startsWith('yt_')
                          ? `https://i.ytimg.com/vi/${song.id.replace('yt_', '')}/hqdefault.jpg`
                          : undefined;

                      return (
                        <TouchableOpacity
                          key={song.id}
                          activeOpacity={0.78}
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
                              />
                            ) : (
                              <View style={styles.favoriteCardFallback}>
                                <ListMusic size={26} color={PALETTE.zincMuted} />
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
                                color={isCurrent && isPlaying ? PALETTE.coralInk : PALETTE.textPrimary}
                                fill={isCurrent && isPlaying ? PALETTE.coralInk : PALETTE.textPrimary}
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
                    })}
                  </ScrollView>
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
                  <View style={styles.statIconBadge}>
                    <Heart size={18} color={PALETTE.coralAccent} />
                  </View>
                  <Text style={styles.statValue}>{stats.likedCount}</Text>
                  <Text style={styles.statLabel}>{t.statLiked}</Text>
                </View>

                <View style={styles.statBox}>
                  <View style={styles.statIconBadge}>
                    <ListMusic size={18} color={PALETTE.coralAccent} />
                  </View>
                  <Text style={styles.statValue}>{stats.playlistCount}</Text>
                  <Text style={styles.statLabel}>{t.statPlaylists}</Text>
                </View>

                <View style={styles.statBox}>
                  <View style={styles.statIconBadge}>
                    <History size={18} color={PALETTE.coralAccent} />
                  </View>
                  <Text style={styles.statValue}>{stats.playedHistoryCount}</Text>
                  <Text style={styles.statLabel}>{t.statHistory}</Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.surfaceCard, { marginTop: 14 }]}
                activeOpacity={0.75}
                onPress={() => navigation.navigate('Koleksi', { initialTab: 'playlists' })}
                accessibilityRole="button"
              >
                <View style={styles.cardRowBetween}>
                  <Text style={styles.cardTitle}>{t.managePlaylists}</Text>
                  <ChevronRight size={18} color={PALETTE.zincMuted} />
                </View>
              </TouchableOpacity>
            </View>
          )}

          {activeTab === 'settings' && (
            <View style={styles.tabContentContainer}>
              <Text style={styles.sectionHeaderLabel}>{t.langHeader}</Text>
              <TouchableOpacity
                style={[styles.surfaceCard, styles.langPickerRow]}
                activeOpacity={0.75}
                onPress={() => setIsLangModalOpen(true)}
                accessibilityRole="button"
              >
                <View style={styles.langLeft}>
                  <View style={styles.langIconCircle}>
                    <Globe size={18} color={PALETTE.coralAccent} />
                  </View>
                  <View>
                    <Text style={styles.cardTitle}>{t.langHeader}</Text>
                    <Text style={styles.langSubLabel}>
                      {settings.language === 'en' ? 'English (US)' : 'Bahasa Indonesia'}
                    </Text>
                  </View>
                </View>
                <View style={styles.langRight}>
                  <View style={styles.langBadge}>
                    <Text style={styles.langBadgeText}>
                      {settings.language === 'en' ? 'EN' : 'ID'}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={PALETTE.zincMuted} />
                </View>
              </TouchableOpacity>

              <Text style={[styles.sectionHeaderLabel, { marginTop: 18 }]}>
                {t.playbackHeader}
              </Text>

              <View style={styles.surfaceCard}>
                <View style={styles.settingRow}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingLabel}>{t.gaplessTitle}</Text>
                    <Text style={styles.settingDesc}>{t.gaplessDesc}</Text>
                  </View>
                  <Switch
                    value={settings.gaplessPlayback}
                    onValueChange={(val) => updateSetting('gaplessPlayback', val)}
                    trackColor={{ false: '#27272A', true: PALETTE.coralAccent }}
                    thumbColor={settings.gaplessPlayback ? PALETTE.coralInk : '#A1A1AA'}
                  />
                </View>

                <View style={[styles.settingRow, { borderBottomWidth: 0 }]}>
                  <View style={styles.settingInfo}>
                    <Text style={styles.settingLabel}>{t.cachingTitle}</Text>
                    <Text style={styles.settingDesc}>{t.cachingDesc}</Text>
                  </View>
                  <Switch
                    value={settings.audioCaching}
                    onValueChange={(val) => updateSetting('audioCaching', val)}
                    trackColor={{ false: '#27272A', true: PALETTE.coralAccent }}
                    thumbColor={settings.audioCaching ? PALETTE.coralInk : '#A1A1AA'}
                  />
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
        <View style={[styles.editFullScreenRoot, { paddingTop: topInset }]}>
          <View style={styles.editFullScreenHeader}>
            <TouchableOpacity
              onPress={() => setIsEditModalOpen(false)}
              style={styles.editBackBtn}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
            >
              <ChevronLeft size={22} color={PALETTE.textPrimary} />
            </TouchableOpacity>

            <Text style={styles.editFullScreenTitle}>{t.editProfileTitle}</Text>

            <TouchableOpacity
              onPress={handleSaveProfile}
              style={styles.editHeaderSaveBtn}
              activeOpacity={0.82}
              accessibilityRole="button"
            >
              <Text style={styles.editHeaderSaveBtnText}>{t.saveQuick}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.editFullScreenScroll}
          >
            <Text style={[styles.inputLabel, { marginTop: 4 }]}>{t.bannerSection}</Text>

            <View
              style={[
                styles.modalBannerPreview,
                { backgroundColor: editBannerColor || PALETTE.editorialSurface },
              ]}
            >
              {bannerImageUri && (
                <Image
                  source={{ uri: bannerImageUri }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
              )}
              <View style={styles.bannerRatioBadge}>
                <Text style={styles.bannerRatioText}>16:9</Text>
              </View>
            </View>
            <View style={styles.bannerColorRow}>
              {BANNER_PRESETS.map((color) => (
                <TouchableOpacity
                  key={color}
                  onPress={() => {
                    setEditBannerColor(color);
                    if (bannerImageUri) removeBannerImage();
                  }}
                  style={[
                    styles.colorDot,
                    { backgroundColor: color },
                    editBannerColor === color && !bannerImageUri && styles.colorDotSelected,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Pilih warna banner ${color}`}
                >
                  {editBannerColor === color && !bannerImageUri && (
                    <Check size={14} color={color === '#FB6739' ? PALETTE.coralInk : '#FFFFFF'} strokeWidth={3} />
                  )}
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.bannerGalleryRow}>
              <TouchableOpacity
                onPress={handlePickBanner}
                style={styles.pickBannerBtn}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <ImagePlus size={16} color={PALETTE.textPrimary} />
                <Text style={styles.pickBannerBtnText}>
                  {bannerImageUri ? t.changeBannerBtn : t.pickBannerBtn}
                </Text>
              </TouchableOpacity>

              {bannerImageUri && (
                <TouchableOpacity
                  onPress={handleRemoveBanner}
                  style={styles.removeBannerBtn}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Hapus banner"
                >
                  <Trash2 size={16} color="#FCA5A5" />
                </TouchableOpacity>
              )}
            </View>

            <Text style={styles.inputLabel}>{t.avatarSection}</Text>
            <View style={styles.editAvatarRow}>
              <View style={styles.editAvatarPreviewCircle}>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.avatarImage} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <User size={30} color={PALETTE.zincSoft} />
                  </View>
                )}
              </View>

              <View style={styles.editAvatarActions}>
                <TouchableOpacity
                  onPress={pickAndSaveProfilePhoto}
                  style={styles.pickAvatarBtn}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                >
                  <Camera size={15} color={PALETTE.textPrimary} />
                  <Text style={styles.pickAvatarBtnText}>
                    {photoUri ? t.pickAvatarBtn : t.chooseAvatarBtn}
                  </Text>
                </TouchableOpacity>

                {photoUri && (
                  <TouchableOpacity
                    onPress={removeProfilePhoto}
                    style={styles.removeAvatarBtn}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                  >
                    <Trash2 size={15} color="#FCA5A5" />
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
              placeholderTextColor={PALETTE.zincMuted}
              style={styles.textInput}
              maxLength={30}
            />

            <Text style={styles.inputLabel}>{t.bioLabel}</Text>
            <TextInput
              value={editBio}
              onChangeText={setEditBio}
              placeholder={t.bioPlaceholder}
              placeholderTextColor={PALETTE.zincMuted}
              style={[styles.textInput, styles.textArea]}
              multiline
              numberOfLines={3}
              maxLength={160}
            />
          </ScrollView>
        </View>
      </Modal>

      {/* Language Selection Modal */}
      <Modal
        visible={isLangModalOpen}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setIsLangModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setIsLangModalOpen(false)}
          />
          <View style={styles.langModalCard}>
            <View style={styles.langModalHeader}>
              <Text style={styles.langModalTitle}>{t.selectLangTitle}</Text>
              <TouchableOpacity
                onPress={() => setIsLangModalOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Tutup pilihan bahasa"
                style={styles.langCloseBtn}
              >
                <X size={18} color={PALETTE.textPrimary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[
                styles.langOptionItem,
                settings.language === 'id' && styles.langOptionItemActive,
              ]}
              onPress={() => {
                updateSetting('language', 'id');
                setIsLangModalOpen(false);
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
            >
              <View style={styles.langOptionRow}>
                <View style={styles.langCodeChip}>
                  <Text style={styles.langCodeChipText}>ID</Text>
                </View>
                <View>
                  <Text style={styles.langOptionText}>Bahasa Indonesia</Text>
                  <Text style={styles.langOptionSub}>Indonesia (ID)</Text>
                </View>
              </View>
              {settings.language === 'id' && (
                <View style={styles.langCheckBadge}>
                  <Check size={14} color={PALETTE.coralInk} strokeWidth={3} />
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.langOptionItem,
                settings.language === 'en' && styles.langOptionItemActive,
              ]}
              onPress={() => {
                updateSetting('language', 'en');
                setIsLangModalOpen(false);
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
            >
              <View style={styles.langOptionRow}>
                <View style={styles.langCodeChip}>
                  <Text style={styles.langCodeChipText}>EN</Text>
                </View>
                <View>
                  <Text style={styles.langOptionText}>English</Text>
                  <Text style={styles.langOptionSub}>English (US)</Text>
                </View>
              </View>
              {settings.language === 'en' && (
                <View style={styles.langCheckBadge}>
                  <Check size={14} color={PALETTE.coralInk} strokeWidth={3} />
                </View>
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
    paddingBottom: 144,
  },
  bannerContainer: {
    width: '100%',
    aspectRatio: 16 / 9,
    position: 'relative',
    overflow: 'hidden',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  modalBannerPreview: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    position: 'relative',
  },
  bannerRatioBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(9, 8, 13, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  bannerRatioText: {
    color: PALETTE.textPrimary,
    fontSize: 10.5,
    fontWeight: '700',
  },
  bannerPencilBtn: {
    position: 'absolute',
    top: 12,
    right: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(9, 8, 13, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    zIndex: 10,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 18,
    marginTop: -44,
  },
  avatarWrapper: {
    position: 'relative',
    width: 88,
    height: 88,
  },
  avatarCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: PALETTE.editorialSurface,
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
    backgroundColor: PALETTE.editorialSurface,
  },
  profileInfoSection: {
    paddingHorizontal: 18,
    marginTop: 12,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  crownBadgeContainer: {
    backgroundColor: 'rgba(255, 215, 0, 0.14)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  displayName: {
    fontSize: 24,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.4,
  },
  bioText: {
    fontSize: 13.5,
    color: PALETTE.zincSoft,
    marginTop: 6,
    lineHeight: 19,
  },
  tabsSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    gap: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  tabSegmentItem: {
    minHeight: 44,
    justifyContent: 'flex-end',
  },
  tabSegmentText: {
    fontSize: 15,
    fontWeight: '600',
    color: PALETTE.zincMuted,
    paddingBottom: 10,
  },
  tabSegmentTextActive: {
    color: PALETTE.textPrimary,
    fontWeight: '800',
  },
  tabIndicator: {
    height: 3,
    backgroundColor: PALETTE.coralAccent,
    borderRadius: 2,
  },
  tabIndicatorHidden: {
    backgroundColor: 'transparent',
  },
  tabContentContainer: {
    marginTop: 18,
  },
  surfaceCard: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  cardRowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  memberSinceCard: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  sectionHeaderLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PALETTE.zincMuted,
    marginBottom: 8,
  },
  memberSinceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  memberIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(251, 103, 57, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberSinceText: {
    fontSize: 13.5,
    color: PALETTE.textPrimary,
    fontWeight: '600',
  },
  favoriteSectionContainer: {
    marginTop: 20,
    marginBottom: 8,
    width: '100%',
  },
  favoriteHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  favoriteCarouselContent: {
    gap: 12,
    paddingRight: 20,
    paddingBottom: 4,
  },
  favoriteCarouselCard: {
    width: 112,
  },
  favoriteCardImageWrap: {
    width: 112,
    height: 112,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  favoriteCardActiveBorder: {
    borderColor: PALETTE.coralAccent,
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
    backgroundColor: PALETTE.editorialSurface,
  },
  cardPlayBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(9, 8, 13, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardPlayBadgeActive: {
    backgroundColor: PALETTE.coralAccent,
  },
  favoriteCardTitle: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 6,
  },
  favoriteCardArtist: {
    color: PALETTE.zincMuted,
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 2,
  },
  emptyFavoriteCard: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 14,
    paddingVertical: 18,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  emptyFavoriteSubtitle: {
    color: PALETTE.zincMuted,
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  statBox: {
    flex: 1,
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  statIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(251, 103, 57, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: 11.5,
    color: PALETTE.zincMuted,
    marginTop: 2,
    textAlign: 'center',
  },
  langPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  langLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  langIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(251, 103, 57, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langSubLabel: {
    fontSize: 12.5,
    color: PALETTE.zincMuted,
    marginTop: 2,
  },
  langRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  langBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: PALETTE.coralAccent,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
  },
  langModalCard: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 18,
    padding: 20,
    width: '88%',
    maxWidth: 360,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  langModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  langModalTitle: {
    fontSize: 17,
    fontWeight: '800',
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
    minHeight: 54,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    backgroundColor: PALETTE.base,
  },
  langOptionItemActive: {
    backgroundColor: 'rgba(251, 103, 57, 0.12)',
    borderColor: PALETTE.coralAccent,
  },
  langOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  langCodeChip: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langCodeChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  langOptionText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  langOptionSub: {
    fontSize: 12,
    color: PALETTE.zincMuted,
    marginTop: 1,
  },
  langCheckBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  settingInfo: {
    flex: 1,
    marginRight: 12,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  settingDesc: {
    fontSize: 12,
    color: PALETTE.zincMuted,
    marginTop: 2,
  },
  editFullScreenRoot: {
    flex: 1,
    backgroundColor: PALETTE.base,
  },
  editFullScreenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  editBackBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PALETTE.editorialSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editFullScreenTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  editHeaderSaveBtn: {
    backgroundColor: PALETTE.coralAccent,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editHeaderSaveBtnText: {
    color: PALETTE.coralInk,
    fontSize: 13.5,
    fontWeight: '800',
  },
  editFullScreenScroll: {
    padding: 20,
    paddingBottom: 50,
  },
  editAvatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 8,
    marginTop: 6,
  },
  editAvatarPreviewCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1.5,
    borderColor: PALETTE.hairlineBorder,
    overflow: 'hidden',
  },
  editAvatarActions: {
    flex: 1,
    gap: 8,
  },
  pickAvatarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PALETTE.editorialSurface,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    gap: 6,
  },
  pickAvatarBtnText: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  removeAvatarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    gap: 6,
  },
  removeAvatarBtnText: {
    color: '#FCA5A5',
    fontSize: 12.5,
    fontWeight: '700',
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PALETTE.zincMuted,
    marginBottom: 8,
    marginTop: 14,
  },
  bannerColorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 10,
  },
  colorDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  colorDotSelected: {
    borderColor: '#FFFFFF',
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
    backgroundColor: PALETTE.editorialSurface,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    gap: 8,
  },
  pickBannerBtnText: {
    color: PALETTE.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  removeBannerBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  textInput: {
    backgroundColor: PALETTE.editorialSurface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: PALETTE.textPrimary,
    fontSize: 14,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  textArea: {
    height: 84,
    textAlignVertical: 'top',
  },
});
