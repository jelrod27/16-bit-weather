export type ThemeType = 'clear-sky' | 'nord' | 'daybreak' | 'synthwave84' | 'dracula' | 'cyberpunk' | 'matrix';

export interface ThemeDefinition {
  name: ThemeType;
  displayName: string;
  isPremium: boolean;
  description?: string;
}

export const THEME_DEFINITIONS: Record<ThemeType, ThemeDefinition> = {
  'clear-sky': {
    name: 'clear-sky',
    displayName: 'Clear Sky',
    isPremium: false,
    description: 'Cool blue-white surfaces, navy text, and clear cobalt accents'
  },
  nord: {
    name: 'nord',
    displayName: 'Nord',
    isPremium: false,
    description: 'Arctic, north-bluish color palette'
  },
  daybreak: {
    name: 'daybreak',
    displayName: 'Daybreak',
    isPremium: false,
    description: 'Warm dawn light theme with a sunrise horizon'
  },
  synthwave84: {
    name: 'synthwave84',
    displayName: 'Synthwave \'84 🌆',
    isPremium: true,
    description: 'Neon-soaked 1980s Miami aesthetic'
  },
  dracula: {
    name: 'dracula',
    displayName: 'Dracula 🦇',
    isPremium: true,
    description: 'Gothic vampire castle meets modern development'
  },
  cyberpunk: {
    name: 'cyberpunk',
    displayName: 'Cyberpunk 2077 🤖',
    isPremium: true,
    description: 'Futuristic dystopian cityscape'
  },
  matrix: {
    name: 'matrix',
    displayName: 'Terminal Green (Matrix) 💻',
    isPremium: true,
    description: 'Classic phosphor terminal with Matrix look'
  }
};

// Default theme applied to guests (unauthenticated users) and as the
// fallback when a premium theme is dropped on logout. Must be a free theme.
export const DEFAULT_THEME: ThemeType = 'clear-sky';

export const THEME_LIST = Object.keys(THEME_DEFINITIONS) as ThemeType[];

export const FREE_THEMES = THEME_LIST.filter(
  theme => !THEME_DEFINITIONS[theme].isPremium
);

// Get list of premium themes
export const PREMIUM_THEMES = THEME_LIST.filter(
  theme => THEME_DEFINITIONS[theme].isPremium
);

// Check if a theme is premium
export const isThemePremium = (theme: ThemeType): boolean => {
  return THEME_DEFINITIONS[theme]?.isPremium ?? false;
};

// Get theme definition
export const getThemeDefinition = (theme: ThemeType): ThemeDefinition => {
  return THEME_DEFINITIONS[theme] || THEME_DEFINITIONS[DEFAULT_THEME];
};
/** Light palettes need saturated status/icon text rather than pastel dark-theme tints. */
export function isLightTheme(theme: string): boolean {
  return theme === 'clear-sky' || theme === 'daybreak';
}
