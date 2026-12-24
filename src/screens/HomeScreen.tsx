import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  Easing,
  RefreshControl,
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
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../theme/colors';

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
      duration: 600,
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
  const chartTracks = displayedTracks.length > 1 ? displayedTracks.slice(1, 10) : [];

  const handleTrackPress = (track: Track) => {
    if (currentTrack?.id === track.id) {
      togglePlayPause();
      return;
    }
    playTrack(track, displayedTracks, 'catalog');
  };

  return (
    <GradientBackground preset="midnightFade">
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
          refreshControl={
            <RefreshControl
              refreshing={isCurrentLoading && displayedTracks.length > 0}
              onRefresh={handleRefresh}
              tintColor={PALETTE.steelAccent}
              colors={[PALETTE.steelAccent]}
              progressBackgroundColor={PALETTE.surfaceElevated}
            />
          }
        >
          {/* Recessed Studio Segmented Switcher + Refresh button */}
          <View style={styles.switcherRow}>
            <View style={styles.segmentedTrack} accessibilityRole="tablist">
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('rekomendasi')}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'rekomendasi' }}
                style={[
                  styles.segmentTab,
                  activeTab === 'rekomendasi' && styles.segmentTabActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentTabText,
                    activeTab === 'rekomendasi' && styles.segmentTabTextActive,
                  ]}
                >
                  Rekomendasi
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('laguBaru')}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === 'laguBaru' }}
                style={[
                  styles.segmentTab,
                  activeTab === 'laguBaru' && styles.segmentTabActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentTabText,
                    activeTab === 'laguBaru' && styles.segmentTabTextActive,
                  ]}
                >
                  Lagu Baru
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              activeOpacity={0.74}
              onPress={handleRefresh}
              accessibilityRole="button"
              accessibilityLabel="Muat ulang daftar lagu"
              style={styles.refreshBtn}
            >
              <Animated.View style={{ transform: [{ rotate: spin }] }}>
                <RotateCw size={17} color={PALETTE.textSecondary} />
              </Animated.View>
            </TouchableOpacity>
          </View>

          {isCurrentLoading && displayedTracks.length > 0 && (
            <Text style={styles.refreshStatusText}>Memperbarui daftar lagu...</Text>
          )}

          {isCurrentLoading && displayedTracks.length === 0 ? (
            <View style={styles.loadingWrapper}>
              <Text style={styles.loadingLabel}>Memuat daftar lagu...</Text>
              <Skeleton width="100%" height={236} borderRadius={18} style={styles.spotlightSkeleton} />
              <View style={styles.deckContainerSkeleton}>
                {[1, 2, 3, 4, 5].map((idx) => (
                  <View key={idx} style={styles.rowSkeleton}>
                    <Skeleton width={20} height={13} borderRadius={4} />
                    <Skeleton width={46} height={46} borderRadius={RADIUS.sm} style={{ marginLeft: 10 }} />
                    <View style={styles.rowSkeletonText}>
                      <Skeleton width="72%" height={14} borderRadius={4} />
                      <Skeleton width="46%" height={11} borderRadius={4} style={{ marginTop: 6 }} />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : currentError && displayedTracks.length === 0 ? (
            <View style={styles.feedbackCard}>
              <AlertCircle size={26} color={PALETTE.steelAccent} />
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
            <View style={styles.feedbackCard}>
              <Music size={26} color={PALETTE.textMuted} />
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
                  <View style={styles.chartDeck}>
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
                </View>
              )}
            </View>
          )}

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
    paddingBottom: 162,
    paddingTop: SPACING.xs,
  },
  switcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.lg,
    gap: 10,
  },
  segmentedTrack: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: PALETTE.surfaceRecessed,
    borderRadius: RADIUS.md,
    padding: 3,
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
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshStatusText: {
    fontSize: 12,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textMuted,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  loadingWrapper: {
    paddingHorizontal: SPACING.lg,
  },
  loadingLabel: {
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textMuted,
    marginBottom: SPACING.md,
  },
  spotlightSkeleton: {
    marginBottom: SPACING.lg,
  },
  deckContainerSkeleton: {
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: PALETTE.border,
    paddingHorizontal: 14,
    paddingVertical: SPACING.sm,
  },
  rowSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  rowSkeletonText: {
    flex: 1,
    marginLeft: SPACING.md,
  },
  feedbackCard: {
    marginHorizontal: SPACING.lg,
    padding: SPACING.xxl,
    borderRadius: RADIUS.lg,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
  },
  feedbackTitle: {
    marginTop: SPACING.md,
    fontSize: 16,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  feedbackBody: {
    marginTop: 6,
    fontSize: 13.5,
    color: PALETTE.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryButton: {
    marginTop: SPACING.lg,
    minHeight: 44,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
  chartSection: {
    marginTop: SPACING.xxl,
  },
  chartHeading: {
    fontSize: 14.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    paddingHorizontal: SPACING.lg,
    marginBottom: 10,
    letterSpacing: -0.2,
  },
  chartDeck: {
    marginHorizontal: SPACING.lg,
    backgroundColor: PALETTE.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: PALETTE.border,
    overflow: 'hidden',
  },
  artistSection: {
    marginTop: SPACING.xxl + 4,
    marginBottom: SPACING.md,
  },
  artistSectionTitle: {
    fontSize: 17.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.3,
    paddingHorizontal: SPACING.lg,
    marginBottom: 14,
  },
  artistScrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
});
