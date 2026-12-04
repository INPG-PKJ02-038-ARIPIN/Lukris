/**
 * LUKRIS Studio — 8 Coordinated Theme Palettes (Dark & Light)
 * Single source of truth shared between Home, Editor Settings, CSS variables, and Canvas renderers.
 */

export const DEFAULT_THEME_PALETTE = 'sunlit_iron';

export const THEME_PALETTES = Object.freeze([
  {
    id: 'lime',
    label: 'Neon Lime',
    sublabel: 'Electric Green',
    dark: {
      accent: '#a3ff12',
      hover: '#beff52',
      accent2: '#76d900',
      rgb: '163, 255, 18',
      emphasis: '#d4ff7a',
      ink: '#091202',
      bg: '#090b10',
      surface: '#10141d',
      surface2: '#161c28',
      card: '#131823',
      cardHover: '#1a2130',
      border: '#252f42',
      borderStrong: '#32405a'
    },
    light: {
      accent: '#4d9900',
      hover: '#3d7a00',
      accent2: '#65a30d',
      rgb: '77, 153, 0',
      emphasis: '#2f6100',
      ink: '#ffffff',
      bg: '#eef2f7',
      surface: '#ffffff',
      surface2: '#f1f5f9',
      card: '#ffffff',
      cardHover: '#f8fafd',
      border: '#cbd5e1',
      borderStrong: '#94a3b8'
    }
  },
  {
    id: 'purple_night',
    label: 'Purple Night',
    sublabel: 'Violet Glow',
    dark: {
      accent: '#b366ff',
      hover: '#c994ff',
      accent2: '#8b3dff',
      rgb: '179, 102, 255',
      emphasis: '#e2c4ff',
      ink: '#12061f',
      bg: '#0b0714',
      surface: '#130d22',
      surface2: '#1b1330',
      card: '#160f28',
      cardHover: '#21173b',
      border: '#2f234c',
      borderStrong: '#43326b'
    },
    light: {
      accent: '#7c3aed',
      hover: '#6d28d9',
      accent2: '#8b5cf6',
      rgb: '124, 58, 237',
      emphasis: '#5b21b6',
      ink: '#ffffff',
      bg: '#f3f0fa',
      surface: '#ffffff',
      surface2: '#ede8f8',
      card: '#ffffff',
      cardHover: '#f8f6fd',
      border: '#d6ccf0',
      borderStrong: '#a795d9'
    }
  },
  {
    id: 'crimson_edge',
    label: 'Crimson Edge',
    sublabel: 'Sharp Red',
    dark: {
      accent: '#ff3358',
      hover: '#ff6682',
      accent2: '#d91438',
      rgb: '255, 51, 88',
      emphasis: '#ffb3c1',
      ink: '#1a0409',
      bg: '#0d0608',
      surface: '#160b0f',
      surface2: '#211016',
      card: '#1b0d12',
      cardHover: '#29141b',
      border: '#3d1d27',
      borderStrong: '#572a38'
    },
    light: {
      accent: '#dc2626',
      hover: '#b91c1c',
      accent2: '#e11d48',
      rgb: '220, 38, 38',
      emphasis: '#991b1b',
      ink: '#ffffff',
      bg: '#faf0f2',
      surface: '#ffffff',
      surface2: '#f7e6ea',
      card: '#ffffff',
      cardHover: '#fdf6f8',
      border: '#ebc5cd',
      borderStrong: '#d18e9c'
    }
  },
  {
    id: 'indigo_shadow',
    label: 'Indigo Shadow',
    sublabel: 'Deep Indigo',
    dark: {
      accent: '#757cff',
      hover: '#9aa0ff',
      accent2: '#5258e6',
      rgb: '117, 124, 255',
      emphasis: '#c7caff',
      ink: '#07091f',
      bg: '#070914',
      surface: '#0e1226',
      surface2: '#151b36',
      card: '#11162e',
      cardHover: '#1b2242',
      border: '#252e59',
      borderStrong: '#35417a'
    },
    light: {
      accent: '#4f46e5',
      hover: '#4338ca',
      accent2: '#6366f1',
      rgb: '79, 70, 229',
      emphasis: '#3730a3',
      ink: '#ffffff',
      bg: '#eef0fa',
      surface: '#ffffff',
      surface2: '#e5e9f7',
      card: '#ffffff',
      cardHover: '#f5f6fc',
      border: '#c7d0eb',
      borderStrong: '#93a2d6'
    }
  },
  {
    id: 'magenta_dream',
    label: 'Magenta Dream',
    sublabel: 'Vivid Pink',
    dark: {
      accent: '#ff3eb5',
      hover: '#ff75ca',
      accent2: '#d91b8f',
      rgb: '255, 62, 181',
      emphasis: '#ffb3e2',
      ink: '#1c0413',
      bg: '#0e0610',
      surface: '#180c1c',
      surface2: '#231229',
      card: '#1d0e22',
      cardHover: '#2c1634',
      border: '#421f4d',
      borderStrong: '#5d2c6b'
    },
    light: {
      accent: '#db2777',
      hover: '#be185d',
      accent2: '#ec4899',
      rgb: '219, 39, 119',
      emphasis: '#9d174d',
      ink: '#ffffff',
      bg: '#faf0f7',
      surface: '#ffffff',
      surface2: '#f7e6f2',
      card: '#ffffff',
      cardHover: '#fdf5fb',
      border: '#eac4de',
      borderStrong: '#d18cba'
    }
  },
  {
    id: 'royal_shadow',
    label: 'Royal Shadow',
    sublabel: 'Sapphire',
    dark: {
      accent: '#4f8bff',
      hover: '#7aa8ff',
      accent2: '#2563eb',
      rgb: '79, 139, 255',
      emphasis: '#bdd4ff',
      ink: '#040d21',
      bg: '#060a14',
      surface: '#0c1426',
      surface2: '#121e38',
      card: '#0f182e',
      cardHover: '#182647',
      border: '#21345e',
      borderStrong: '#314b85'
    },
    light: {
      accent: '#2563eb',
      hover: '#1d4ed8',
      accent2: '#3b82f6',
      rgb: '37, 99, 235',
      emphasis: '#1e40af',
      ink: '#ffffff',
      bg: '#eef3fb',
      surface: '#ffffff',
      surface2: '#e4ecf9',
      card: '#ffffff',
      cardHover: '#f5f8fd',
      border: '#c5d5ef',
      borderStrong: '#8eaee0'
    }
  },
  {
    id: 'cyan_classic',
    label: 'Cyan Classic',
    sublabel: 'Awal',
    dark: {
      accent: '#00e5ff',
      hover: '#59efff',
      accent2: '#00b8d4',
      rgb: '0, 229, 255',
      emphasis: '#9ef6ff',
      ink: '#03191e',
      bg: '#090b10',
      surface: '#10141d',
      surface2: '#161c28',
      card: '#131823',
      cardHover: '#1a2130',
      border: '#233347',
      borderStrong: '#314863'
    },
    light: {
      accent: '#0891b2',
      hover: '#0e7490',
      accent2: '#06b6d4',
      rgb: '8, 145, 178',
      emphasis: '#155e75',
      ink: '#ffffff',
      bg: '#edf6f9',
      surface: '#ffffff',
      surface2: '#e3f1f6',
      card: '#ffffff',
      cardHover: '#f4fafc',
      border: '#c0dce5',
      borderStrong: '#84b7c7'
    }
  },
  {
    id: 'emerald_black',
    label: 'Emerald Black',
    sublabel: 'Pitch Emerald',
    dark: {
      accent: '#10b981',
      hover: '#34d399',
      accent2: '#059669',
      rgb: '16, 185, 129',
      emphasis: '#a7f3d0',
      ink: '#021710',
      bg: '#040907',
      surface: '#09130f',
      surface2: '#0f1f18',
      card: '#0c1813',
      cardHover: '#142820',
      border: '#19382b',
      borderStrong: '#25523f'
    },
    light: {
      accent: '#059669',
      hover: '#047857',
      accent2: '#10b981',
      rgb: '5, 150, 105',
      emphasis: '#065f46',
      ink: '#ffffff',
      bg: '#ecf8f3',
      surface: '#ffffff',
      surface2: '#e2f4ec',
      card: '#ffffff',
      cardHover: '#f4fbf8',
      border: '#bde2d2',
      borderStrong: '#82c2a7'
    }
  },
  {
    id: 'sunlit_iron',
    label: 'Forged Iron',
    sublabel: 'Sunlit Steel',
    dark: {
      accent: '#e5c17d',
      hover: '#f4d9a2',
      accent2: '#b68f4c',
      rgb: '229, 193, 125',
      emphasis: '#fae6bc',
      ink: '#14110b',
      bg: '#0d0e11',
      surface: '#14161b',
      surface2: '#1b1e25',
      card: '#17191f',
      cardHover: '#22262f',
      border: '#353a45',
      borderStrong: '#7a6d56'
    },
    light: {
      accent: '#8c5e1a',
      hover: '#704910',
      accent2: '#b57f2c',
      rgb: '140, 94, 26',
      emphasis: '#52340a',
      ink: '#ffffff',
      bg: '#e6e8ed',
      surface: '#f4f5f8',
      surface2: '#e1e4eb',
      card: '#f8f9fb',
      cardHover: '#eceff4',
      border: '#b8becb',
      borderStrong: '#7e7463'
    }
  }
]);

export const THEME_PALETTE_IDS = Object.freeze(THEME_PALETTES.map((p) => p.id));

const PALETTE_MAP = new Map(THEME_PALETTES.map((p) => [p.id, p]));

export function normalizeThemePalette(rawId, fallback = DEFAULT_THEME_PALETTE) {
  const key = String(rawId || '').trim().toLowerCase();
  if (PALETTE_MAP.has(key)) return key;
  if (key === 'indigo') return 'indigo_shadow';
  if (key === 'emerald') return 'emerald_black';
  if (key === 'cyan') return 'cyan_classic';
  if (key === 'iron' || key === 'arang_besi' || key === 'sunlit-iron' || key === 'forged_iron' || key === 'forged-iron') return 'sunlit_iron';
  if (PALETTE_MAP.has(fallback)) return fallback;
  return DEFAULT_THEME_PALETTE;
}

export function getThemePaletteEntry(id) {
  return PALETTE_MAP.get(normalizeThemePalette(id)) || THEME_PALETTES[0];
}

export function getThemePaletteColors(id, mode = 'dark') {
  const entry = getThemePaletteEntry(id);
  return mode === 'light' ? entry.light : entry.dark;
}

export function getActiveDocumentAccentColors() {
  if (typeof document === 'undefined') return getThemePaletteColors(DEFAULT_THEME_PALETTE, 'dark');
  const docEl = document.documentElement;
  const isLight = docEl.classList.contains('mf-theme-light') || docEl.classList.contains('lk-theme-light');
  const id = docEl.getAttribute('data-lk-accent') || DEFAULT_THEME_PALETTE;
  return getThemePaletteColors(id, isLight ? 'light' : 'dark');
}
