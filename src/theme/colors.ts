/**
 * Vemodra Design Tokens: Maroon Studio (Rose-Copper Chrome & Deep Velvet Maroon)
 * Sampled from logomaroon.png:
 *   - Rose-Copper Chrome V highlights: #FAF2F3, #F5E8EA, #E2C8CC, #D8C6CA
 *   - Rose-Copper Accent reflection:   #DF929E (WCAG AA+ on maroon surfaces)
 *   - Deep Velvet Maroon chassis:      #0C0608, #13090C, #1A0D11, #261319, #361B23
 */
export const PALETTE = {
  // Tonal Dark Maroon Surfaces
  base: '#0C0608',
  surfaceRecessed: '#13090C',
  surface: '#1A0D11',
  surfaceElevated: '#261319',
  surfaceContainerHigh: '#361B23',

  // Hairline & Metallic Bevel Borders
  border: 'rgba(244, 218, 224, 0.10)',
  borderStrong: 'rgba(246, 224, 229, 0.22)',
  surfaceBorder: 'rgba(244, 218, 224, 0.10)',
  surfaceBorderStrong: 'rgba(246, 224, 229, 0.22)',
  hairlineBorder: 'rgba(244, 218, 224, 0.10)',

  // Primary Focal CTA: Rose-Tinted Chrome
  accent: '#F5E8EA',
  accentInk: '#0C0608',
  accentSoft: 'rgba(245, 232, 234, 0.14)',
  accentSubtle: 'rgba(245, 232, 234, 0.08)',

  // Secondary Deliberate Accent: Rose-Copper Metallic
  steelAccent: '#DF929E',
  steelSoft: 'rgba(223, 146, 158, 0.16)',
  steelSubtle: 'rgba(223, 146, 158, 0.09)',
  chromeBevel: '#A67C84',
  chromeHighlight: '#F8EFF1',
  gunmetalMid: '#5C2434',
  gunmetalDark: '#3D1521',

  // Role Aliases
  primary: '#F5E8EA',
  primaryLight: '#FAF2F3',
  primaryDark: '#D8C6CA',
  softHighlight: '#DF929E',
  sliderStart: '#C96578',
  sliderEnd: '#F2CBD1',
  editorialSurface: '#1A0D11',

  // Typography (WCAG AA+ verified)
  textPrimary: '#F7F0F2',
  textSecondary: '#D8C6CA',
  textMuted: '#AA949A',
  textSubtle: '#9E868C',
  zincSoft: '#D8C6CA',
  zincMuted: '#AA949A',

  // Semantic Destructive
  destructive: '#FF7B7B',
  destructiveBg: 'rgba(255, 123, 123, 0.14)',
  destructiveBorder: 'rgba(255, 123, 123, 0.34)',

  // Scrims for artwork overlays
  scrimTop: 'rgba(12, 6, 8, 0.22)',
  scrimMid: 'rgba(12, 6, 8, 0.68)',
  scrimBottom: 'rgba(12, 6, 8, 0.96)',

  // Surface Overlay Aliases
  obsidianGlass: 'rgba(26, 13, 17, 0.94)',
  glassCard: 'rgba(26, 13, 17, 0.92)',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

export const TYPE_WEIGHT = {
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
};

export const GRADIENTS = {
  midnightFade: {
    colors: ['#2E111B', '#180A0F', '#0C0608'] as const,
    locations: [0, 0.38, 1.0] as const,
    start: { x: 0.5, y: 0 },
    end: { x: 0.5, y: 1 },
  },
  headerWash: {
    colors: ['#2E111B', '#180A0F', '#0C0608'] as const,
    locations: [0, 0.38, 1.0] as const,
    start: { x: 0.5, y: 0 },
    end: { x: 0.5, y: 1 },
  },
  velvetAura: {
    colors: ['#3C1622', '#1A0D11', '#0C0608'] as const,
    locations: [0, 0.45, 1.0] as const,
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  obsidianGlass: {
    backgroundColor: 'rgba(26, 13, 17, 0.94)',
    borderTopColor: 'rgba(246, 224, 229, 0.22)',
    borderTopWidth: 1,
  },
  chromeButton: {
    colors: ['#FAF2F3', '#E2C8CC'] as const,
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  primaryGlow: {
    colors: ['#FAF2F3', '#E2C8CC'] as const,
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  steelProgress: {
    colors: ['#C96578', '#F2CBD1'] as const,
    start: { x: 0, y: 0.5 },
    end: { x: 1, y: 0.5 },
  },
  progressTrack: {
    colors: ['#C96578', '#F2CBD1'] as const,
    start: { x: 0, y: 0.5 },
    end: { x: 1, y: 0.5 },
  },
};
