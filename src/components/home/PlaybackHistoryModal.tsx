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
import { PALETTE } from '../../theme/colors';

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
        <GradientBackground preset="solid">
          {/* Full Screen Obsidian Header */}
          <View style={[styles.header, { paddingTop: topInset + 6 }]}>
            <View style={styles.headerLeft}>
              <TouchableOpacity
                onPress={onClose}
                style={styles.backBtn}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Kembali"
              >
                <ChevronLeft size={22} color={PALETTE.textPrimary} />
              </TouchableOpacity>
              <View style={styles.titleGroup}>
                <Text style={styles.title}>Riwayat Pemutaran</Text>
                {historyTracks.length > 0 && (
                  <View style={styles.countBadge}>
                    <Text style={styles.countText}>{historyTracks.length}</Text>
                  </View>
                )}
              </View>
            </View>

            {historyTracks.length > 0 && (
              <TouchableOpacity
                onPress={handleClearHistory}
                style={styles.clearBtn}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Hapus Riwayat"
              >
                <Trash2 size={17} color="#FCA5A5" />
              </TouchableOpacity>
            )}
          </View>

          {/* Body Content */}
          {isLoading ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={PALETTE.coralAccent} />
            </View>
          ) : historyTracks.length === 0 ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Clock size={40} color={PALETTE.coralAccent} />
              </View>
              <Text style={styles.emptyTitle}>Belum Ada Riwayat</Text>
              <Text style={styles.emptySubtitle}>
                Lagu yang kamu putar akan otomatis tercatat di sini.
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
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.hairlineBorder,
    backgroundColor: PALETTE.base,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.3,
  },
  countBadge: {
    backgroundColor: 'rgba(251, 103, 57, 0.16)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(251, 103, 57, 0.38)',
  },
  countText: {
    color: PALETTE.coralAccent,
    fontSize: 11.5,
    fontWeight: '800',
  },
  clearBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.32)',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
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
  emptyIconCircle: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: PALETTE.editorialSurface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    color: PALETTE.zincSoft,
    textAlign: 'center',
    lineHeight: 20,
  },
});
