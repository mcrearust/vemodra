import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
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
import { PALETTE } from '../../theme/colors';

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
  onClose: () => void;
}

/**
 * Two-step Spotify-style Lyric Card creator:
 * Step 1: Select up to 2 lyric lines under "Max Pilih 2" and confirm.
 * Step 2: Clean edge-to-edge blurred album cover card with bottom-left Vemodra stamp,
 * captured cleanly via ViewShot and saved straight to device gallery.
 */
export const LyricCardModal: React.FC<LyricCardModalProps> = ({
  visible,
  track,
  artworkUrl,
  lyrics,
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
      setSelectedIndices([]);
      setSavedSuccess(false);
      setIsSaving(false);
      setIsSharing(false);
    }
  }, [visible, track.id]);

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
      Alert.alert('Berhasil Disimpan', 'Card Lirik sudah tersimpan di galeri perangkat kamu.');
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
    } catch {}
    finally {
      setIsSharing(false);
    }
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            activeOpacity={0.7}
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
              {track.title} - {track.artist}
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

            <ScrollView
              style={styles.linesScroll}
              contentContainerStyle={styles.linesContent}
              showsVerticalScrollIndicator={false}
            >
              {lyrics.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyTitle}>Lirik Belum Tersedia</Text>
                  <Text style={styles.emptySub}>
                    Lagu ini belum memiliki lirik untuk dijadikan Card Lirik.
                  </Text>
                </View>
              ) : (
                lyrics.map((line, idx) => {
                  const isSelected = selectedIndices.includes(idx);
                  return (
                    <TouchableOpacity
                      key={`${line.id}_${idx}`}
                      activeOpacity={0.78}
                      onPress={() => toggleLineSelection(idx)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: isSelected }}
                      style={[styles.lineRow, isSelected && styles.lineRowSelected]}
                    >
                      <Text style={[styles.lineText, isSelected && styles.lineTextSelected]}>
                        {line.text}
                      </Text>
                      <View style={[styles.checkCircle, isSelected && styles.checkCircleActive]}>
                        {isSelected && <Check size={14} color={PALETTE.coralInk} strokeWidth={3} />}
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.footerBar}>
              <TouchableOpacity
                activeOpacity={0.85}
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
            {/* Edge-to-Edge Full-Bleed Blurred Album Cover Card */}
            <ViewShot
              ref={cardShotRef}
              options={{ format: 'png', quality: 1, result: 'tmpfile' }}
              style={styles.cardPreview}
            >
              {/* Unpadded full-bleed background fills 100% of card shape */}
              <Image
                source={{ uri: artworkUrl, cache: 'force-cache' }}
                style={styles.cardBgArt}
                blurRadius={40}
                resizeMode="cover"
              />
              <LinearGradient
                colors={[
                  'rgba(10, 9, 14, 0.34)',
                  'rgba(10, 9, 14, 0.56)',
                  'rgba(10, 9, 14, 0.78)',
                ]}
                locations={[0, 0.5, 1]}
                style={StyleSheet.absoluteFill}
              />

              {/* Symmetrical inner content container */}
              <View style={styles.cardInnerPadded}>
                {/* Song Header */}
                <View style={styles.cardSongRow}>
                  <Image
                    source={{ uri: artworkUrl, cache: 'force-cache' }}
                    style={styles.cardArtwork}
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

                {/* Selected Lyrics - crisp symmetrical center */}
                <View style={styles.cardQuoteBody}>
                  {selectedTexts.map((txt, i) => (
                    <Text
                      key={i}
                      style={[
                        styles.cardQuoteText,
                        {
                          fontSize: selectedTexts.length === 1 ? 22 : 19.5,
                          lineHeight: selectedTexts.length === 1 ? 30 : 27,
                        },
                      ]}
                    >
                      {txt}
                    </Text>
                  ))}
                </View>

                {/* Bottom-Left Pure Vemodra Stamp */}
                <View style={styles.cardBrandFooter}>
                  <Image
                    source={logoSource}
                    style={styles.cardBrandLogo}
                    resizeMode="contain"
                  />
                  <Text style={styles.cardBrandName}>Vemodra</Text>
                </View>
              </View>
            </ViewShot>

            {/* Independent Save & Share Action Buttons */}
            <View style={styles.previewActions}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleSaveToDevice}
                disabled={isSaving || isSharing}
                style={styles.saveBtn}
                accessibilityRole="button"
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={PALETTE.coralInk} />
                ) : (
                  <>
                    <Download size={19} color={PALETTE.coralInk} />
                    <Text style={styles.saveBtnText}>
                      {savedSuccess ? 'Tersimpan di Galeri' : 'Simpan ke Perangkat'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.82}
                onPress={handleShareCard}
                disabled={isSaving || isSharing}
                style={styles.shareBtn}
                accessibilityRole="button"
                accessibilityLabel="Bagikan Card Lirik"
              >
                {isSharing ? (
                  <ActivityIndicator size="small" color={PALETTE.coralAccent} />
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
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.hairlineBorder,
  },
  headerBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  headerSub: {
    fontSize: 12,
    color: PALETTE.zincSoft,
    marginTop: 2,
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 18,
    marginTop: 16,
    marginBottom: 10,
  },
  sectionHeadingTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: PALETTE.textPrimary,
    letterSpacing: -0.2,
  },
  sectionHeadingCount: {
    fontSize: 13.5,
    fontWeight: '700',
    color: PALETTE.coralAccent,
  },
  linesScroll: {
    flex: 1,
  },
  linesContent: {
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 24,
    gap: 8,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
  },
  lineRowSelected: {
    backgroundColor: 'rgba(251, 103, 57, 0.16)',
    borderColor: PALETTE.coralAccent,
  },
  lineText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: PALETTE.zincSoft,
    marginRight: 12,
    lineHeight: 22,
  },
  lineTextSelected: {
    color: PALETTE.textPrimary,
    fontWeight: '700',
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleActive: {
    backgroundColor: PALETTE.coralAccent,
    borderColor: PALETTE.coralAccent,
  },
  emptyBox: {
    paddingVertical: 64,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.textPrimary,
  },
  emptySub: {
    fontSize: 13,
    color: PALETTE.zincSoft,
    marginTop: 6,
    textAlign: 'center',
  },
  footerBar: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 30 : 22,
    borderTopWidth: 1,
    borderTopColor: PALETTE.hairlineBorder,
    backgroundColor: PALETTE.base,
  },
  primaryCta: {
    minHeight: 50,
    borderRadius: 25,
    backgroundColor: PALETTE.coralAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaDisabled: {
    backgroundColor: '#1E1B26',
  },
  primaryCtaText: {
    fontSize: 15,
    fontWeight: '800',
    color: PALETTE.coralInk,
  },
  primaryCtaTextDisabled: {
    color: PALETTE.zincMuted,
  },
  previewScroll: {
    flex: 1,
  },
  previewContent: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
    paddingBottom: 38,
  },
  cardPreview: {
    width: PREVIEW_CARD_WIDTH,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#14121A',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    position: 'relative',
  },
  cardBgArt: {
    ...StyleSheet.absoluteFill,
  },
  cardInnerPadded: {
    padding: 22,
    gap: 20,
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
    backgroundColor: '#1E1B26',
  },
  cardSongMeta: {
    flex: 1,
    marginLeft: 12,
  },
  cardSongTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  cardSongArtist: {
    fontSize: 13,
    fontWeight: '600',
    color: '#E4E4E7',
    marginTop: 2,
  },
  cardQuoteBody: {
    gap: 8,
    paddingVertical: 2,
  },
  cardQuoteText: {
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  cardBrandFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cardBrandLogo: {
    width: 24,
    height: 24,
  },
  cardBrandName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  previewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: PREVIEW_CARD_WIDTH,
    marginTop: 22,
  },
  saveBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: 25,
    backgroundColor: PALETTE.coralAccent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: PALETTE.coralInk,
  },
  shareBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: PALETTE.editorialSurface,
    borderWidth: 1,
    borderColor: PALETTE.hairlineBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
