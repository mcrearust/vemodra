/**
 * Vemodra Design Tokens: Forged Studio (Liquid Chrome & Machined Gunmetal)
 * Sampled from logovemodranew.png:
 *   - Liquid Chrome V highlights: #F6F8FA, #EEF2F6, #D3DCE6, #C4CDD6
 *   - Anodized Steel reflection:  #8FA8C2 (WCAG AA+ on gunmetal surfaces)
 *   - Machined Gunmetal chassis:  #090C10, #0E1217, #131820, #1B222C, #242E3A
 */
export const PALETTE = {
  // Tonal Dark Hardware Surfaces
  base: '#090C10',
  surfaceRecessed: '#0E1217',
  surface: '#131820',
  surfaceElevated: '#1B222C',
  surfaceContainerHigh: '#242E3A',

  // Hairline & Metallic Bevel Borders
  border: 'rgba(220, 228, 238, 0.09)',
  borderStrong: 'rgba(231, 235, 237, 0.20)',
  surfaceBorder: 'rgba(220, 228, 238, 0.09)',
  surfaceBorderStrong: 'rgba(231, 235, 237, 0.20)',
  hairlineBorder: 'rgba(220, 228, 238, 0.09)',

  // Primary Focal CTA: Liquid Chrome
  accent: '#EEF2F6',
  accentInk: '#090C10',
  accentSoft: 'rgba(238, 242, 246, 0.14)',
  accentSubtle: 'rgba(238, 242, 246, 0.08)',

  // Secondary Deliberate Accent: Anodized Cool Steel
  steelAccent: '#8FA8C2',
  steelSoft: 'rgba(143, 168, 194, 0.14)',
  steelSubtle: 'rgba(143, 168, 194, 0.08)',
  chromeBevel: '#898F97',
  chromeHighlight: '#F2F5F8',
  gunmetalMid: '#465057',
  gunmetalDark: '#2C353B',

  // Role Aliases
  primary: '#EEF2F6',
  primaryLight: '#F6F8FA',
  primaryDark: '#C4CDD6',
  softHighlight: '#8FA8C2',
  sliderStart: '#8FA8C2',
  sliderEnd: '#DCE6F0',
  editorialSurface: '#131820',

  // Typography (WCAG AA+ verified)
  textPrimary: '#F2F5F8',
  textSecondary: '#C4CDD6',
  textMuted: '#8E9BA8',
  textSubtle: '#7F8B97',
  zincSoft: '#C4CDD6',
  zincMuted: '#8E9BA8',

  // Semantic Destructive
  destructive: '#F87171',
  destructiveBg: 'rgba(248, 113, 113, 0.14)',
  destructiveBorder: 'rgba(248, 113, 113, 0.30)',

  // Scrims for artwork overlays
  scrimTop: 'rgba(9, 12, 16, 0.22)',
  scrimMid: 'rgba(9, 12, 16, 0.68)',
  scrimBottom: 'rgba(9, 12, 16, 0.96)',

  // Surface Overlay Aliases
  obsidianGlass: 'rgba(19, 24, 32, 0.94)',
  glassCard: 'rgba(19, 24, 32, 0.92)',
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
    colors: ['#17202A', '#0F141B', '#090C10'] as const,
    locations: [0, 0.36, 1.0] as const,
    start: { x: 0.5, y: 0 },
    end: { x: 0.5, y: 1 },
  },
  headerWash: {
    colors: ['#17202A', '#0F141B', '#090C10'] as const,
    locations: [0, 0.36, 1.0] as const,
    start: { x: 0.5, y: 0 },
    end: { x: 0.5, y: 1 },
  },
  velvetAura: {
    colors: ['#242E3A', '#131820', '#090C10'] as const,
    locations: [0, 0.45, 1.0] as const,
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  obsidianGlass: {
    backgroundColor: 'rgba(19, 24, 32, 0.94)',
    borderTopColor: 'rgba(231, 235, 237, 0.20)',
    borderTopWidth: 1,
  },
  chromeButton: {
    colors: ['#F6F8FA', '#D3DCE6'] as const,
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  primaryGlow: {
    colors: ['#F6F8FA', '#D3DCE6'] as const,
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  steelProgress: {
    colors: ['#8FA8C2', '#DCE6F0'] as const,
    start: { x: 0, y: 0.5 },
    end: { x: 1, y: 0.5 },
  },
  progressTrack: {
    colors: ['#8FA8C2', '#DCE6F0'] as const,
    start: { x: 0, y: 0.5 },
    end: { x: 1, y: 0.5 },
  },
};
