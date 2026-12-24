import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  FlatList,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Dimensions,
  Platform,
  StatusBar,
} from 'react-native';
import Image from '../common/ArtworkImage';
import { X, Check, Download, Share2, ChevronLeft } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import ViewShot from 'react-native-view-shot';
import { Track } from '../../types/music';
import { PALETTE, RADIUS, SPACING, TYPE_WEIGHT } from '../../theme/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const PREVIEW_CARD_WIDTH = Math.min(SCREEN_WIDTH - 48, 340);
const MAX_LYRIC_LINES = 2;

export interface LyricCardLine {
  id: number;
  time: number;
  text: string;
}

interface LyricCardModalProps {
  visible: boolean;
  track: Track;
  artworkUrl: string;
  lyrics: LyricCardLine[];
  initialSelectedIndex?: number | null;
  onClose: () => void;
}

/**
 * Two-step Lyric Card creator:
 * Step 1: Select up to 2 lyric lines under "Max Pilih 2" and confirm.
 * Step 2: Edge-to-edge blurred album cover card with bottom-left Vemodra stamp.
 */
export const LyricCardModal: React.FC<LyricCardModalProps> = ({
  visible,
  track,
  artworkUrl,
  lyrics,
  initialSelectedIndex = null,
  onClose,
}) => {
  const [step, setStep] = useState<'select' | 'preview'>('select');
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const cardShotRef = useRef<any>(null);
  const logoSource = useMemo(() => require('../../../assets/logo_transparent.png'), []);

  useEffect(() => {
    if (visible) {
      setStep('select');
      if (
        typeof initialSelectedIndex === 'number' &&
        initialSelectedIndex >= 0 &&
        initialSelectedIndex < lyrics.length
      ) {
        setSelectedIndices([initialSelectedIndex]);
      } else {
        setSelectedIndices([]);
      }
      setSavedSuccess(false);
      setIsSaving(false);
      setIsSharing(false);
    }
  }, [visible, track.id, initialSelectedIndex, lyrics.length]);

  const toggleLineSelection = (idx: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(idx)) {
        return prev.filter((i) => i !== idx);
      }
      if (prev.length >= MAX_LYRIC_LINES) {
        Alert.alert('Max Pilih 2', 'Kamu hanya dapat memilih maksimal 2 baris lirik.');
        return prev;
      }
      return [...prev, idx].sort((a, b) => a - b);
    });
  };

  const selectedTexts = useMemo(
    () => selectedIndices.map((idx) => lyrics[idx]?.text).filter(Boolean),
    [selectedIndices, lyrics]
  );

  const captureCardPng = async (): Promise<string | null> => {
    if (!cardShotRef.current || typeof cardShotRef.current.capture !== 'function') return null;
    const uri = await cardShotRef.current.capture();
    return uri || null;
  };

  const handleSaveToDevice = async () => {
    if (isSaving || isSharing || selectedTexts.length === 0) return;
    setIsSaving(true);
    setSavedSuccess(false);

    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (!perm.granted) {
        Alert.alert(
          'Izin Galeri Dibutuhkan',
          'Izinkan Vemodra menyimpan gambar Card Lirik ke galeri perangkat kamu.'
        );
        return;
      }

      const fileUri = await captureCardPng();
      if (!fileUri) {
        Alert.alert('Gagal Membuat Gambar', 'Coba ulangi beberapa saat lagi.');
        return;
      }

      await MediaLibrary.saveToLibraryAsync(fileUri);
      setSavedSuccess(true);
    } catch (err) {
      console.warn('[LyricCardModal] Save error:', err);
      Alert.alert('Gagal Menyimpan', 'Tidak dapat menyimpan gambar ke galeri perangkat.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleShareCard = async () => {
    if (isSaving || isSharing || selectedTexts.length === 0) return;
    setIsSharing(true);
    try {
      const fileUri = await captureCardPng();
      if (fileUri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'image/png',
          dialogTitle: `Bagikan Lirik - ${track.title}`,
        });
      }
    } catch {
    } finally {
      setIsSharing(false);
    }
  };

  if (!visible) return null;

  const quoteStyle = {
    fontSize: selectedTexts.length === 1 ? 22 : 19.5,
    lineHeight: selectedTexts.length === 1 ? 30 : 27,
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <View style={styles.header}>
          <TouchableOpacity
            activeOpacity={0.74}
            onPress={step === 'preview' ? () => setStep('select') : onClose}
            accessibilityRole="button"
            accessibilityLabel={step === 'preview' ? 'Kembali pilih lirik' : 'Tutup'}
            style={styles.headerBtn}
          >
            {step === 'preview' ? (
              <ChevronLeft size={24} color={PALETTE.textPrimary} />
            ) : (
              <X size={22} color={PALETTE.textPrimary} />
            )}
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>
              {step === 'select' ? 'Pilih Lirik' : 'Konfirmasi Card Lirik'}
            </Text>
            <Text numberOfLines={1} style={styles.headerSub}>
              {track.title} · {track.artist}
            </Text>
          </View>

          <View style={styles.headerBtn} />
        </View>

        {step === 'select' ? (
          <>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeadingTitle}>Max Pilih 2</Text>
              <Text style={styles.sectionHeadingCount}>
                {selectedIndices.length}/{MAX_LYRIC_LINES}
              </Text>
            </View>

            <FlatList
              data={lyrics}
              keyExtractor={(line, idx) => `${line.id}_${idx}`}
              style={styles.linesScroll}
              contentContainerStyle={styles.linesContent}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyTitle}>Lirik Belum Tersedia</Text>
                  <Text style={styles.emptySub}>
                    Lagu ini belum memiliki lirik untuk dijadikan Card Lirik.
                  </Text>
                </View>
              }
              renderItem={({ item: line, index: idx }) => {
                const isSelected = selectedIndices.includes(idx);
                return (
                  <TouchableOpacity
                    activeOpacity={0.76}
                    onPress={() => toggleLineSelection(idx)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    style={[
                      styles.lineRow,
                      isSelected && styles.lineRowSelected,
                    ]}
                  >
                    <Text style={[styles.lineText, isSelected && styles.lineTextSelected]}>
                      {line.text}
                    </Text>
                    <View style={[styles.checkCircle, isSelected && styles.checkCircleActive]}>
                      {isSelected && <Check size={14} color={PALETTE.accentInk} strokeWidth={3} />}
                    </View>
                  </TouchableOpacity>
                );
              }}
            />

            <View style={styles.footerBar}>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={selectedIndices.length === 0}
                onPress={() => setStep('preview')}
                accessibilityRole="button"
                style={[
                  styles.primaryCta,
                  selectedIndices.length === 0 && styles.primaryCtaDisabled,
                ]}
              >
                <Text
                  style={[
                    styles.primaryCtaText,
                    selectedIndices.length === 0 && styles.primaryCtaTextDisabled,
                  ]}
                >
                  {selectedIndices.length > 0
                    ? `Konfirmasi (${selectedIndices.length} Baris)`
                    : 'Pilih Minimal 1 Baris Lirik'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <ScrollView
            style={styles.previewScroll}
            contentContainerStyle={styles.previewContent}
            showsVerticalScrollIndicator={false}
          >
            <ViewShot
              ref={cardShotRef}
              options={{ format: 'png', quality: 1, result: 'tmpfile' }}
              style={styles.cardPreview}
            >
              <Image
                source={{ uri: artworkUrl, cache: 'force-cache' }}
                style={styles.cardBgArt}
                blurRadius={40}
                resizeMode="cover"
                alt=""
              />
              <LinearGradient
                colors={[
                  'rgba(11, 13, 16, 0.36)',
                  'rgba(11, 13, 16, 0.58)',
                  'rgba(11, 13, 16, 0.82)',
                ]}
                locations={[0, 0.5, 1]}
                style={StyleSheet.absoluteFill}
              />

              <View style={styles.cardInnerPadded}>
                <View style={styles.cardSongRow}>
                  <Image
                    source={{ uri: artworkUrl, cache: 'force-cache' }}
                    style={styles.cardArtwork}
                    alt={`Sampul ${track.title}`}
                  />
                  <View style={styles.cardSongMeta}>
                    <Text numberOfLines={1} style={styles.cardSongTitle}>
                      {track.title}
                    </Text>
                    <Text numberOfLines={1} style={styles.cardSongArtist}>
                      {track.artist}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardQuoteBody}>
                  {selectedTexts[0] ? (
                    <Text style={[styles.cardQuoteText, quoteStyle]}>
                      {selectedTexts[0]}
                    </Text>
                  ) : null}
                  {selectedTexts[1] ? (
                    <Text style={[styles.cardQuoteText, quoteStyle]}>
                      {selectedTexts[1]}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.cardBrandFooter}>
                  <Image
                    source={logoSource}
                    style={styles.cardBrandLogo}
                    resizeMode="contain"
                    alt="Logo Vemodra"
                  />
                  <Text style={styles.cardBrandName}>Vemodra</Text>
                </View>
              </View>
            </ViewShot>

            {savedSuccess && (
              <Text style={styles.savedInlineNotice}>
                Card Lirik tersimpan di galeri perangkat.
              </Text>
            )}

            <View style={styles.previewActions}>
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={handleSaveToDevice}
                disabled={isSaving || isSharing}
                style={styles.saveBtn}
                accessibilityRole="button"
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={PALETTE.accentInk} />
                ) : (
                  <>
                    <Download size={19} color={PALETTE.accentInk} />
                    <Text style={styles.saveBtnText}>
                      {savedSuccess ? 'Tersimpan di Galeri' : 'Simpan ke Perangkat'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleShareCard}
                disabled={isSaving || isSharing}
                style={styles.shareBtn}
                accessibilityRole="button"
                accessibilityLabel="Bagikan Card Lirik"
              >
                {isSharing ? (
                  <ActivityIndicator size="small" color={PALETTE.steelAccent} />
                ) : (
                  <Share2 size={19} color={PALETTE.textPrimary} />
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PALETTE.base,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 48,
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
  headerBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  headerSub: {
    fontSize: 12,
    color: PALETTE.textSecondary,
    marginTop: 2,
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.lg,
    marginBottom: 10,
  },
  sectionHeadingTitle: {
    fontSize: 17,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  sectionHeadingCount: {
    fontSize: 13.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.steelAccent,
    fontVariant: ['tabular-nums'],
  },
  linesScroll: {
    flex: 1,
  },
  linesContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xxl,
    gap: SPACING.sm,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    paddingVertical: SPACING.md,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  lineRowSelected: {
    backgroundColor: PALETTE.steelSoft,
    borderColor: PALETTE.steelAccent,
  },
  lineText: {
    flex: 1,
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textSecondary,
    marginRight: SPACING.md,
    lineHeight: 22,
  },
  lineTextSelected: {
    color: PALETTE.textPrimary,
    fontWeight: TYPE_WEIGHT.bold,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PALETTE.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleActive: {
    backgroundColor: PALETTE.accent,
    borderColor: PALETTE.accent,
  },
  emptyBox: {
    paddingVertical: 64,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  emptySub: {
    fontSize: 13,
    color: PALETTE.textSecondary,
    marginTop: 6,
    textAlign: 'center',
  },
  footerBar: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: Platform.OS === 'ios' ? 30 : 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PALETTE.border,
    backgroundColor: PALETTE.base,
  },
  primaryCta: {
    minHeight: 50,
    borderRadius: RADIUS.full,
    backgroundColor: PALETTE.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaDisabled: {
    backgroundColor: PALETTE.surfaceElevated,
  },
  primaryCtaText: {
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
  primaryCtaTextDisabled: {
    color: PALETTE.textMuted,
  },
  previewScroll: {
    flex: 1,
  },
  previewContent: {
    alignItems: 'center',
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.xl,
    paddingBottom: 38,
  },
  cardPreview: {
    width: PREVIEW_CARD_WIDTH,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    position: 'relative',
  },
  cardBgArt: {
    ...StyleSheet.absoluteFill,
  },
  cardInnerPadded: {
    padding: 22,
    gap: SPACING.xl,
    zIndex: 2,
  },
  cardSongRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardArtwork: {
    width: 50,
    height: 50,
    borderRadius: 10,
    backgroundColor: PALETTE.surfaceElevated,
  },
  cardSongMeta: {
    flex: 1,
    marginLeft: SPACING.md,
  },
  cardSongTitle: {
    fontSize: 15.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
  },
  cardSongArtist: {
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textSecondary,
    marginTop: 2,
  },
  cardQuoteBody: {
    gap: SPACING.sm,
    paddingVertical: 2,
  },
  cardQuoteText: {
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: -0.3,
  },
  cardBrandFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  cardBrandLogo: {
    width: 24,
    height: 24,
  },
  cardBrandName: {
    fontSize: 14.5,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.textPrimary,
    letterSpacing: 0.2,
  },
  savedInlineNotice: {
    marginTop: SPACING.lg,
    fontSize: 13,
    fontWeight: TYPE_WEIGHT.medium,
    color: PALETTE.textSecondary,
  },
  previewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: PREVIEW_CARD_WIDTH,
    marginTop: SPACING.xl,
  },
  saveBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: RADIUS.full,
    backgroundColor: PALETTE.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: TYPE_WEIGHT.bold,
    color: PALETTE.accentInk,
  },
  shareBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: PALETTE.surfaceElevated,
    borderWidth: 1,
    borderColor: PALETTE.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
