import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Alert,
  ActivityIndicator,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Trash2, Clock } from 'lucide-react-native';
import { Track } from '../../types/music';
import { DatabaseService } from '../../services/storage/database';
import { TrackListItem } from '../player/TrackListItem';
import { GradientBackground } from '../common/GradientBackground';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useProfileStore } from '../../store/useProfileStore';
import { PALETTE, SPACING, TYPE_WEIGHT } from '../../theme/colors';

interface PlaybackHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  onMorePress: (track: Track) => void;
}

export const PlaybackHistoryModal: React.FC<PlaybackHistoryModalProps> = ({
  visible,
  onClose,
  onMorePress,
}) => {
  const [historyTracks, setHistoryTracks] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : 20
  );

  const { currentTrack, isPlaying, playTrack } = usePlayerStore();
  const { refreshStats } = useProfileStore();

  const loadHistory = async () => {
    try {
      setIsLoading(true);
      const tracks = await DatabaseService.getPlaybackHistory(50);
      setHistoryTracks(tracks);
    } catch (err) {
      console.warn('Failed to load playback history:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (visible) {
      loadHistory();
    }
  }, [visible]);

  const handleClearHistory = () => {
    Alert.alert(
      'Hapus Riwayat',
      'Apakah Anda yakin ingin menghapus semua riwayat pemutaran musik?',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            await DatabaseService.clearHistory();
            setHistoryTracks([]);
            await refreshStats();
          },
        },
      ]
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalRoot}>
        <GradientBackground preset="midnightFade">
          <View style={[styles.header, { paddingTop: topInset + 8 }]}>
            <View style={styles.headerLeft}>
              <TouchableOpacity
                activeOpacity={0.74}
                onPress={onClose}
                style={styles.backBtn}
                accessibilityRole="button"
                accessibilityLabel="Kembali"
              >
                <ChevronLeft size={22} color={PALETTE.textPrimary} />
              </TouchableOpacity>
              <Text style={styles.title}>
                Riwayat Pemutaran
                {historyTracks.length > 0 ? (
                  <Text style={styles.titleCount}>{` (${historyTracks.length})`}</Text>
                ) : null}
              </Text>
            </View>

            {historyTracks.length > 0 && (
              <TouchableOpacity
                activeOpacity={0.74}
                onPress={handleClearHistory}
                style={styles.clearBtn}
                accessibilityRole="button"
                accessibilityLabel="Hapus Riwayat"
              >
                <Trash2 size={18} color={PALETTE.destructive} />
              </TouchableOpacity>
            )}
          </View>

          {isLoading ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={PALETTE.steelAccent} />
            </View>
          ) : historyTracks.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Clock size={36} color={PALETTE.textMuted} />
              <Text style={styles.emptyTitle}>Belum Ada Riwayat</Text>
              <Text style={styles.emptySubtitle}>
                Lagu yang kamu putar akan tercatat di sini.
              </Text>
            </View>
          ) : (
            <FlatList
              data={historyTracks}
              keyExtractor={(item, idx) => `${item.id}_${idx}`}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const isActive = currentTrack?.id === item.id || currentTrack?.title === item.title;
                return (
                  <TrackListItem
                    track={item}
                    isActive={isActive}
                    isPlaying={isActive && isPlaying}
                    onPress={() => playTrack(item, historyTracks, 'catalog')}
                    onMorePress={() => onMorePress(item)}
                  />
                );
              }}
            />
          )}
        </GradientBackground>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: PALETTE.base,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PALETTE.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
    minWidth: 0,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.3,
  },
  titleCount: {
    color: PALETTE.textMuted,
    fontWeight: TYPE_WEIGHT.medium,
    fontVariant: ['tabular-nums'],
  },
  clearBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PALETTE.destructiveBg,
    borderWidth: 1,
    borderColor: PALETTE.destructiveBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: 120,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  emptyTitle: {
    marginTop: SPACING.lg,
    fontSize: 17,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    color: PALETTE.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
});
