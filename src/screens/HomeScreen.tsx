import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  Easing,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { RotateCw, AlertCircle, Music } from 'lucide-react-native';
import { GradientBackground } from '../components/common/GradientBackground';
import { FocusTransitionView } from '../components/common/FocusTransitionView';
import { GreetingHeader } from '../components/home/GreetingHeader';
import { SpotlightTrackCard } from '../components/home/SpotlightTrackCard';
import { EditorialTrackRow } from '../components/home/EditorialTrackRow';
import { FamousArtistAvatar } from '../components/home/FamousArtistAvatar';
import { PlaybackHistoryModal } from '../components/home/PlaybackHistoryModal';
import { Skeleton } from '../components/common/SkeletonLoader';
import { TrackMenuModal } from '../components/player/TrackMenuModal';
import { useProfileStore } from '../store/useProfileStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useArtistStore } from '../store/useArtistStore';
import { PlayerManager } from '../services/audio/playerManager';
import { MusicSearchService } from '../services/metadata/musicSearchService';
import { FamousArtistItem, getRandomFamousArtists } from '../data/famousArtists';
import { Track } from '../types/music';
import { PALETTE } from '../theme/colors';

type HomeTabKey = 'rekomendasi' | 'laguBaru';

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { photoUri, refreshProfileSongs } = useProfileStore();
  const { currentTrack, isPlaying, playTrack, togglePlayPause } = usePlayerStore();
  const { openArtist } = useArtistStore();

  const [activeTab, setActiveTab] = useState<HomeTabKey>('rekomendasi');
  const [recommendedTracks, setRecommendedTracks] = useState<Track[]>([]);
  const [newReleaseTracks, setNewReleaseTracks] = useState<Track[]>([]);
  const [famousArtists, setFamousArtists] = useState<FamousArtistItem[]>(() =>
    getRandomFamousArtists(10)
  );
  const [loadingMap, setLoadingMap] = useState<Record<HomeTabKey, boolean>>({
    rekomendasi: true,
    laguBaru: true,
  });
  const [errorMap, setErrorMap] = useState<Record<HomeTabKey, string | null>>({
    rekomendasi: null,
    laguBaru: null,
  });
  const [selectedMenuTrack, setSelectedMenuTrack] = useState<Track | null>(null);
  const [isHistoryModalVisible, setIsHistoryModalVisible] = useState(false);

  const spinAnim = useRef(new Animated.Value(0)).current;
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const artistScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Reset Beranda back to its primary top section and reshuffle artists when leaving the tab
  useFocusEffect(
    useCallback(() => {
      return () => {
        scrollViewRef.current?.scrollTo({ y: 0, animated: false });
        artistScrollRef.current?.scrollTo({ x: 0, animated: false });
        setActiveTab('rekomendasi');
        setFamousArtists(getRandomFamousArtists(10));
      };
    }, [])
  );

  const triggerSpin = () => {
    spinAnim.setValue(0);
    Animated.timing(spinAnim, {
      toValue: 1,
      duration: 650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const fetchRecommendations = async (animate: boolean = true) => {
    try {
      setLoadingMap((prev) => ({ ...prev, rekomendasi: true }));
      setErrorMap((prev) => ({ ...prev, rekomendasi: null }));
      if (animate) triggerSpin();

      const tracks = await MusicSearchService.getTrendingTracks({ throwOnError: true });
      setRecommendedTracks(tracks);
      if (tracks.length > 0) {
        PlayerManager.prewarmTracks(tracks);
      }
    } catch {
      setErrorMap((prev) => ({
        ...prev,
        rekomendasi: 'Gagal memuat lagu rekomendasi. Periksa koneksi internet Anda.',
      }));
    } finally {
      setLoadingMap((prev) => ({ ...prev, rekomendasi: false }));
    }
  };

  const fetchNewReleases = async (animate: boolean = true) => {
    try {
      setLoadingMap((prev) => ({ ...prev, laguBaru: true }));
      setErrorMap((prev) => ({ ...prev, laguBaru: null }));
      if (animate) triggerSpin();

      const tracks = await MusicSearchService.getNewReleaseTracks({ throwOnError: true });
      setNewReleaseTracks(tracks);
      if (tracks.length > 0) {
        PlayerManager.prewarmTracks(tracks);
      }
    } catch {
      setErrorMap((prev) => ({
        ...prev,
        laguBaru: 'Gagal memuat lagu baru. Periksa koneksi internet Anda.',
      }));
    } finally {
      setLoadingMap((prev) => ({ ...prev, laguBaru: false }));
    }
  };

  const handleRefresh = () => {
    if (activeTab === 'rekomendasi') {
      fetchRecommendations(true);
    } else {
      fetchNewReleases(true);
    }
  };

  useEffect(() => {
    fetchRecommendations(false);
    fetchNewReleases(false);
  }, []);

  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const displayedTracks = activeTab === 'rekomendasi' ? recommendedTracks : newReleaseTracks;
  const isCurrentLoading = loadingMap[activeTab];
  const currentError = errorMap[activeTab];
  const spotlightTrack = displayedTracks[0] || null;
  const chartTracks = displayedTracks.slice(1, 10);

  const handleTrackPress = (track: Track) => {
    if (currentTrack?.id === track.id) {
      togglePlayPause();
      return;
    }
    playTrack(track, displayedTracks, 'catalog');
  };

  return (
    <GradientBackground preset="solid">
      <FocusTransitionView>
      <GreetingHeader
        photoUri={photoUri}
        onProfilePress={() => navigation.navigate('Profil')}
        onHistoryPress={() => setIsHistoryModalVisible(true)}
      />

      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Editorial underline tabs + transparent refresh trigger */}
        <View style={styles.tabHeaderRow}>
          <View style={styles.tabsGroup} accessibilityRole="tablist">
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setActiveTab('rekomendasi')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'rekomendasi' }}
              style={styles.underlineTab}
            >
              <Text
                style={[
                  styles.underlineTabText,
                  activeTab === 'rekomendasi' && styles.underlineTabTextActive,
                ]}
              >
                Rekomendasi
              </Text>
              <View
                style={[
                  styles.activeBar,
                  activeTab !== 'rekomendasi' && styles.inactiveBar,
                ]}
              />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setActiveTab('laguBaru')}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'laguBaru' }}
              style={styles.underlineTab}
            >
              <Text
                style={[
                  styles.underlineTabText,
                  activeTab === 'laguBaru' && styles.underlineTabTextActive,
                ]}
              >
                Lagu Baru
              </Text>
              <View
                style={[
                  styles.activeBar,
                  activeTab !== 'laguBaru' && styles.inactiveBar,
                ]}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            activeOpacity={0.65}
            onPress={handleRefresh}
            accessibilityRole="button"
            accessibilityLabel="Muat ulang daftar lagu"
            style={styles.refreshBtn}
          >
            <Animated.View style={{ transform: [{ rotate: spin }] }}>
              <RotateCw size={19} color={PALETTE.zincSoft} />
            </Animated.View>
          </TouchableOpacity>
        </View>

        {/* Subtle inline refresh status when updating existing tracks */}
        {isCurrentLoading && displayedTracks.length > 0 && (
          <Text style={styles.refreshStatusText}>Memperbarui daftar lagu...</Text>
        )}

        {/* State 1: Initial Loading */}
        {isCurrentLoading && displayedTracks.length === 0 ? (
          <View style={styles.loadingWrapper}>
            <Text style={styles.loadingLabel}>Memuat daftar lagu...</Text>
            <Skeleton width="100%" height={224} borderRadius={16} style={styles.spotlightSkeleton} />
            {[1, 2, 3, 4, 5].map((idx) => (
              <View key={idx} style={styles.rowSkeleton}>
                <Skeleton width={22} height={14} borderRadius={4} />
                <Skeleton width={48} height={48} borderRadius={8} style={{ marginLeft: 8 }} />
                <View style={styles.rowSkeletonText}>
                  <Skeleton width="72%" height={15} borderRadius={4} />
                  <Skeleton width="46%" height={12} borderRadius={4} style={{ marginTop: 6 }} />
                </View>
              </View>
            ))}
          </View>
        ) : currentError && displayedTracks.length === 0 ? (
          /* State 2: Error */
          <View style={styles.feedbackCard}>
            <AlertCircle size={26} color={PALETTE.coralAccent} />
            <Text style={styles.feedbackTitle}>Koneksi Terganggu</Text>
            <Text style={styles.feedbackBody}>{currentError}</Text>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={handleRefresh}
              accessibilityRole="button"
              accessibilityLabel="Coba muat ulang daftar lagu"
              style={styles.retryButton}
            >
              <Text style={styles.retryButtonText}>Coba Lagi</Text>
            </TouchableOpacity>
          </View>
        ) : displayedTracks.length === 0 ? (
          /* State 3: Empty */
          <View style={styles.feedbackCard}>
            <Music size={26} color={PALETTE.zincMuted} />
            <Text style={styles.feedbackTitle}>Daftar Lagu Kosong</Text>
            <Text style={styles.feedbackBody}>
              Belum ada lagu yang tersedia untuk kategori ini sekarang.
            </Text>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={handleRefresh}
              accessibilityRole="button"
              accessibilityLabel="Muat ulang daftar lagu"
              style={styles.retryButton}
            >
              <Text style={styles.retryButtonText}>Muat Ulang</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* Loaded Content: #1 Spotlight Card + Numbered Chart List (02-10) */
          <View>
            {spotlightTrack && (
              <SpotlightTrackCard
                track={spotlightTrack}
                sectionLabel={activeTab === 'rekomendasi' ? 'Pilihan Utama' : 'Rilis Terbaru'}
                isActive={currentTrack?.id === spotlightTrack.id}
                isPlaying={currentTrack?.id === spotlightTrack.id && isPlaying}
                onPress={() => handleTrackPress(spotlightTrack)}
                onMorePress={(t) => setSelectedMenuTrack(t)}
              />
            )}

            {chartTracks.length > 0 && (
              <View style={styles.chartSection}>
                <Text style={styles.chartHeading}>
                  {activeTab === 'rekomendasi' ? 'Peringkat Pilihan' : 'Baru Rilis Lainnya'}
                </Text>
                {chartTracks.map((track, idx) => {
                  const isActive = currentTrack?.id === track.id;
                  return (
                    <EditorialTrackRow
                      key={track.id}
                      rank={idx + 2}
                      track={track}
                      isActive={isActive}
                      isPlaying={isActive && isPlaying}
                      isLast={idx === chartTracks.length - 1}
                      onPress={() => handleTrackPress(track)}
                      onMorePress={(t) => setSelectedMenuTrack(t)}
                    />
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* Bottom Section: Artis & Band Terkenal (Horizontal 10 circles, auto-reshuffles on focus) */}
        <View style={styles.artistSection}>
          <Text style={styles.artistSectionTitle}>Artis & Band Terkenal</Text>
          <ScrollView
            ref={artistScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.artistScrollContent}
          >
            {famousArtists.map((artist) => (
              <FamousArtistAvatar
                key={artist.id}
                artist={artist}
                onPress={(name) => openArtist(name)}
              />
            ))}
          </ScrollView>
        </View>
      </ScrollView>

      <PlaybackHistoryModal
        visible={isHistoryModalVisible}
        onClose={() => setIsHistoryModalVisible(false)}
        onMorePress={(t) => setSelectedMenuTrack(t)}
      />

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
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 144,
    paddingTop: 4,
  },
  tabHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  tabsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
  },
  underlineTab: {
    minHeight: 44,
    justifyContent: 'flex-end',
    paddingTop: 6,
  },
  underlineTabText: {
    fontSize: 16,
    fontWeight: '600',
    color: PALETTE.zincMuted,
    letterSpacing: -0.2,
    paddingBottom: 10,
  },
  underlineTabTextActive: {
    fontSize: 17,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  activeBar: {
    height: 3,
    borderRadius: 2,
    backgroundColor: PALETTE.coralAccent,
  },
  inactiveBar: {
    backgroundColor: 'transparent',
  },
  refreshBtn: {
    width: 44,
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  refreshStatusText: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.zincMuted,
    paddingHorizontal: 18,
    marginBottom: 10,
  },
  loadingWrapper: {
    paddingHorizontal: 18,
  },
  loadingLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: PALETTE.zincMuted,
    marginBottom: 12,
  },
  spotlightSkeleton: {
    marginBottom: 18,
  },
  rowSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  rowSkeletonText: {
    flex: 1,
    marginLeft: 12,
  },
  feedbackCard: {
    marginHorizontal: 18,
    padding: 24,
    borderRadius: 16,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    alignItems: 'center',
  },
  feedbackTitle: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '700',
    color: PALETTE.textPrimary,
  },
  feedbackBody: {
    marginTop: 6,
    fontSize: 13.5,
    color: PALETTE.zincMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryButton: {
    marginTop: 16,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 10,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: PALETTE.coralInk,
  },
  chartSection: {
    marginTop: 22,
  },
  chartHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.zincMuted,
    paddingHorizontal: 18,
    marginBottom: 6,
  },
  artistSection: {
    marginTop: 28,
    marginBottom: 12,
  },
  artistSectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.3,
    paddingHorizontal: 18,
    marginBottom: 14,
  },
  artistScrollContent: {
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
});
