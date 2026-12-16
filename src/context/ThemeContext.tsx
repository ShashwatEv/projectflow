import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  isChatTextTheme,
  isChatWallpaper,
  type ChatTextTheme,
  type ChatWallpaper,
} from '../lib/chatThemes';

export type ThemeMode = 'light' | 'dark' | 'system' | 'aqua-light' | 'aqua-dark';
export type AccentColor = 'indigo' | 'emerald' | 'blue' | 'purple' | 'rose' | 'orange';
export type TypographySize = 'compact' | 'default' | 'large';
export type UiDensity = 'comfortable' | 'compact';
export type { ChatTextTheme, ChatWallpaper };

interface ThemeContextType {
  theme: 'light' | 'dark';
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  setTheme: (theme: 'light' | 'dark') => void;
  accentColor: AccentColor;
  setAccentColor: (color: AccentColor) => void;
  typographySize: TypographySize;
  setTypographySize: (size: TypographySize) => void;
  uiDensity: UiDensity;
  setUiDensity: (density: UiDensity) => void;
  reduceMotion: boolean;
  setReduceMotion: (reduce: boolean) => void;
  showAquaPond: boolean;
  setShowAquaPond: (show: boolean) => void;
  chatWallpaper: ChatWallpaper;
  setChatWallpaper: (wallpaper: ChatWallpaper) => void;
  customWallpaperUrl: string;
  setCustomWallpaperUrl: (url: string) => void;
  chatTextTheme: ChatTextTheme;
  setChatTextTheme: (textTheme: ChatTextTheme) => void;
}

const VALID_THEME_MODES: ThemeMode[] = ['light', 'dark', 'system', 'aqua-light', 'aqua-dark'];
const VALID_ACCENTS: AccentColor[] = ['indigo', 'emerald', 'blue', 'purple', 'rose', 'orange'];
const VALID_SIZES: TypographySize[] = ['compact', 'default', 'large'];
const VALID_DENSITIES: UiDensity[] = ['comfortable', 'compact'];

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

function isThemeMode(value: string | null): value is ThemeMode {
  return Boolean(value && VALID_THEME_MODES.includes(value as ThemeMode));
}

function isAccentColor(value: string | null): value is AccentColor {
  return Boolean(value && VALID_ACCENTS.includes(value as AccentColor));
}

function isTypographySize(value: string | null): value is TypographySize {
  return Boolean(value && VALID_SIZES.includes(value as TypographySize));
}

function isUiDensity(value: string | null): value is UiDensity {
  return Boolean(value && VALID_DENSITIES.includes(value as UiDensity));
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // 1. Theme Mode (Light / Dark / System / Aqua)
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => {
    const stored = readStorage('pf_theme_mode');
    const migrationComplete = readStorage('pf_theme_mode_aqua_migrated') === 'true';
    if (!migrationComplete) {
      const initialMode: ThemeMode =
        stored === 'light'
          ? 'aqua-light'
          : stored === 'dark'
            ? 'aqua-dark'
            : isThemeMode(stored)
              ? stored
              : 'aqua-dark';
      writeStorage('pf_theme_mode_aqua_migrated', 'true');
      if (stored === 'light' || stored === 'dark') {
        writeStorage('pf_theme_mode', initialMode);
      }
      return initialMode;
    }

    return isThemeMode(stored) ? stored : 'aqua-dark';
  });

  const [theme, setThemeState] = useState<'light' | 'dark'>('dark');

  // 2. Accent Color
  const [accentColor, setAccentColorState] = useState<AccentColor>(() => {
    const stored = readStorage('pf_accent_color');
    return isAccentColor(stored) ? stored : 'indigo';
  });

  // 3. Typography Size
  const [typographySize, setTypographySizeState] = useState<TypographySize>(() => {
    const stored = readStorage('pf_typography_size');
    return isTypographySize(stored) ? stored : 'default';
  });

  // 3b. Interface Density (Comfortable / Compact)
  const [uiDensity, setUiDensityState] = useState<UiDensity>(() => {
    const stored = readStorage('pf_ui_density');
    return isUiDensity(stored) ? stored : 'comfortable';
  });

  // 4. Accessibility / Reduce Motion
  const [reduceMotion, setReduceMotionState] = useState<boolean>(() => {
    return readStorage('pf_reduce_motion') === 'true';
  });

  const [showAquaPond, setShowAquaPondState] = useState<boolean>(() => {
    return readStorage('pf_aqua_pond_enabled') !== 'false';
  });

  // 5. Chat Wallpaper, Custom URL & Text Color Theme
  const [chatWallpaper, setChatWallpaperState] = useState<ChatWallpaper>(() => {
    const stored = readStorage('pf_chat_wallpaper');
    return isChatWallpaper(stored) ? stored : 'whatsapp';
  });

  const [customWallpaperUrl, setCustomWallpaperUrlState] = useState<string>(() => {
    return readStorage('pf_chat_wallpaper_url') || '';
  });

  const [chatTextTheme, setChatTextThemeState] = useState<ChatTextTheme>(() => {
    const stored = readStorage('pf_chat_text_theme');
    return isChatTextTheme(stored) ? stored : 'default';
  });

  // Sync theme changes across browser tabs / pop-out preview windows
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleStorageSync = (event: StorageEvent) => {
      if (event.key === 'pf_theme_mode' && isThemeMode(event.newValue)) {
        setThemeModeState(event.newValue);
      } else if (event.key === 'pf_accent_color' && isAccentColor(event.newValue)) {
        setAccentColorState(event.newValue);
      } else if (event.key === 'pf_typography_size' && isTypographySize(event.newValue)) {
        setTypographySizeState(event.newValue);
      } else if (event.key === 'pf_ui_density' && isUiDensity(event.newValue)) {
        setUiDensityState(event.newValue);
      } else if (event.key === 'pf_reduce_motion') {
        setReduceMotionState(event.newValue === 'true');
      } else if (event.key === 'pf_aqua_pond_enabled') {
        setShowAquaPondState(event.newValue !== 'false');
      }
    };

    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  // Handle base and Aqua theme modes
  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      let resolved: 'light' | 'dark' = 'dark';
      if (themeMode === 'system') {
        resolved = mediaQuery.matches ? 'dark' : 'light';
      } else if (themeMode === 'aqua-dark') {
        resolved = 'dark';
      } else if (themeMode === 'aqua-light') {
        resolved = 'light';
      } else {
        resolved = themeMode;
      }

      setThemeState(resolved);
      root.dataset.themeMode = themeMode;
      root.dataset.aquaMode =
        themeMode === 'aqua-light' || themeMode === 'aqua-dark' ? 'true' : 'false';
      if (resolved === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    };

    applyTheme();

    const listener = () => {
      if (themeMode === 'system') applyTheme();
    };

    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }, [themeMode]);

  // Handle Accent Color (updates data-accent attribute)
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-accent', accentColor);
    writeStorage('pf_accent_color', accentColor);
    writeStorage('pf_accent_theme', accentColor);
  }, [accentColor]);

  // Handle Typography Scale (updates data-size attribute)
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-size', typographySize);
    writeStorage('pf_typography_size', typographySize);
  }, [typographySize]);

  // Handle Interface Density (updates data-density attribute)
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-density', uiDensity);
    writeStorage('pf_ui_density', uiDensity);
  }, [uiDensity]);

  // Handle Accessibility (adds / removes .reduce-motion class)
  useEffect(() => {
    const root = document.documentElement;
    if (reduceMotion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }
    writeStorage('pf_reduce_motion', String(reduceMotion));
  }, [reduceMotion]);

  const setThemeMode = (mode: ThemeMode) => {
    setThemeModeState(mode);
    writeStorage('pf_theme_mode', mode);
    writeStorage('pf_theme_mode_aqua_migrated', 'true');
  };

  const setTheme = (t: 'light' | 'dark') => {
    const nextMode =
      themeMode === 'aqua-light' || themeMode === 'aqua-dark'
        ? t === 'dark'
          ? 'aqua-dark'
          : 'aqua-light'
        : t;
    setThemeMode(nextMode);
  };

  const setAccentColor = (color: AccentColor) => {
    setAccentColorState(color);
    writeStorage('pf_accent_color', color);
    writeStorage('pf_accent_theme', color);
  };

  const setTypographySize = (size: TypographySize) => {
    setTypographySizeState(size);
  };

  const setUiDensity = (density: UiDensity) => {
    setUiDensityState(density);
  };

  const setReduceMotion = (reduce: boolean) => {
    setReduceMotionState(reduce);
  };

  const setShowAquaPond = (show: boolean) => {
    setShowAquaPondState(show);
    writeStorage('pf_aqua_pond_enabled', String(show));
  };

  const setChatWallpaper = (wallpaper: ChatWallpaper) => {
    setChatWallpaperState(wallpaper);
    writeStorage('pf_chat_wallpaper', wallpaper);
    window.dispatchEvent(new CustomEvent('chat-wallpaper-changed', { detail: wallpaper }));
  };

  const setCustomWallpaperUrl = (url: string) => {
    const trimmed = url.trim();
    setCustomWallpaperUrlState(trimmed);
    writeStorage('pf_chat_wallpaper_url', trimmed);
  };

  const setChatTextTheme = (textTheme: ChatTextTheme) => {
    setChatTextThemeState(textTheme);
    writeStorage('pf_chat_text_theme', textTheme);
    window.dispatchEvent(new CustomEvent('chat-text-theme-changed', { detail: textTheme }));
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        themeMode,
        setThemeMode,
        setTheme,
        accentColor,
        setAccentColor,
        typographySize,
        setTypographySize,
        uiDensity,
        setUiDensity,
        reduceMotion,
        setReduceMotion,
        showAquaPond,
        setShowAquaPond,
        chatWallpaper,
        setChatWallpaper,
        customWallpaperUrl,
        setCustomWallpaperUrl,
        chatTextTheme,
        setChatTextTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}