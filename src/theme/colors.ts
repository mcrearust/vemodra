export const PALETTE = {
  // Base dark obsidian background
  base: '#09080D',
  
  // Surface / Cards
  surface: '#14111F',
  surfaceBorder: 'rgba(139, 92, 246, 0.20)',
  surfaceBorderStrong: 'rgba(139, 92, 246, 0.25)',
  
  // Accents & Glows
  primary: '#7C3AED',
  primaryLight: '#8B5CF6',
  primaryDark: '#5B21B6',
  softHighlight: '#C4B5FD',
  
  // Slider Gradient
  sliderStart: '#6D28D9',
  sliderEnd: '#A78BFA',
  
  // Typography
  textPrimary: '#F8FAFC',
  textMuted: '#94A3B8',
  textSubtle: '#64748B',

  // Editorial brand tokens (derived from Vemodra logo: Obsidian + Coral-Orange)
  editorialSurface: '#14121A',
  hairlineBorder: 'rgba(255, 255, 255, 0.08)',
  coralAccent: '#FB6739',
  coralInk: '#09080D',
  magentaAccent: '#C93556',
  zincMuted: '#A1A1AA',
  zincSoft: '#D4D4D8',

  // Glass overlay
  obsidianGlass: 'rgba(20, 17, 31, 0.88)',
  glassCard: 'rgba(20, 17, 31, 0.72)',
  glowShadow: 'rgba(124, 58, 237, 0.45)',
  glowShadowStrong: 'rgba(124, 58, 237, 0.70)',
};

export const GRADIENTS = {
  // Preset 1: Midnight Fade (Home & Library Screens)
  midnightFade: {
    colors: ['#241046', '#110B1D', '#09080D'] as const,
    locations: [0, 0.35, 1.0] as const,
    start: { x: 0.5, y: 0 },
    end: { x: 0.5, y: 1 },
  },

  // Preset 2: Velvet Aura (Now Playing Full-Screen Modal)
  velvetAura: {
    colors: ['#4C1D95', '#1E1B4B', '#09080D'] as const,
    locations: [0, 0.45, 1.0] as const,
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },

  // Preset 3: Obsidian Glass (Floating Mini-Player & Bottom Navigation)
  obsidianGlass: {
    backgroundColor: 'rgba(20, 17, 31, 0.88)',
    borderTopColor: 'rgba(139, 92, 246, 0.25)',
    borderTopWidth: 1,
  },
  
  // Accent button glow gradient
  primaryGlow: {
    colors: ['#8B5CF6', '#7C3AED', '#5B21B6'] as const,
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },

  // Slider gradient
  progressTrack: {
    colors: ['#6D28D9', '#A78BFA'] as const,
    start: { x: 0, y: 0.5 },
    end: { x: 1, y: 0.5 },
  }
};
