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

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // 1. Theme Mode (Light / Dark / System / Aqua)
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => {
    const stored = localStorage.getItem('pf_theme_mode');
    const migrationComplete = localStorage.getItem('pf_theme_mode_aqua_migrated') === 'true';
    if (!migrationComplete) {
      const initialMode: ThemeMode =
        stored === 'light'
          ? 'aqua-light'
          : stored === 'dark'
            ? 'aqua-dark'
            : stored === 'system' || stored === 'aqua-light' || stored === 'aqua-dark'
              ? stored
              : 'aqua-dark';
      localStorage.setItem('pf_theme_mode_aqua_migrated', 'true');
      if (stored === 'light' || stored === 'dark') {
        localStorage.setItem('pf_theme_mode', initialMode);
      }
      return initialMode;
    }

    return stored === 'light' ||
      stored === 'dark' ||
      stored === 'system' ||
      stored === 'aqua-light' ||
      stored === 'aqua-dark'
      ? stored
      : 'aqua-dark';
  });

  const [theme, setThemeState] = useState<'light' | 'dark'>('dark');

  // 2. Accent Color
  const [accentColor, setAccentColorState] = useState<AccentColor>(() => {
    return (localStorage.getItem('pf_accent_color') as AccentColor) || 'indigo';
  });

  // 3. Typography Size
  const [typographySize, setTypographySizeState] = useState<TypographySize>(() => {
    return (localStorage.getItem('pf_typography_size') as TypographySize) || 'default';
  });

  // 3b. Interface Density (Comfortable / Compact)
  const [uiDensity, setUiDensityState] = useState<UiDensity>(() => {
    return (localStorage.getItem('pf_ui_density') as UiDensity) || 'comfortable';
  });

  // 4. Accessibility / Reduce Motion
  const [reduceMotion, setReduceMotionState] = useState<boolean>(() => {
    return localStorage.getItem('pf_reduce_motion') === 'true';
  });

  const [showAquaPond, setShowAquaPondState] = useState<boolean>(() => {
    return localStorage.getItem('pf_aqua_pond_enabled') !== 'false';
  });

  // 5. Chat Wallpaper, Custom URL & Text Color Theme
  const [chatWallpaper, setChatWallpaperState] = useState<ChatWallpaper>(() => {
    const stored = localStorage.getItem('pf_chat_wallpaper');
    return isChatWallpaper(stored) ? stored : 'whatsapp';
  });

  const [customWallpaperUrl, setCustomWallpaperUrlState] = useState<string>(() => {
    return localStorage.getItem('pf_chat_wallpaper_url') || '';
  });

  const [chatTextTheme, setChatTextThemeState] = useState<ChatTextTheme>(() => {
    const stored = localStorage.getItem('pf_chat_text_theme');
    return isChatTextTheme(stored) ? stored : 'default';
  });

  // --- Handlers & Synchronization Effects ---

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
    localStorage.setItem('pf_accent_color', accentColor);
    localStorage.setItem('pf_accent_theme', accentColor);
  }, [accentColor]);

  // Handle Typography Scale (updates data-size attribute)
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-size', typographySize);
    localStorage.setItem('pf_typography_size', typographySize);
  }, [typographySize]);

  // Handle Interface Density (updates data-density attribute)
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-density', uiDensity);
    localStorage.setItem('pf_ui_density', uiDensity);
  }, [uiDensity]);

  // Handle Accessibility (adds / removes .reduce-motion class)
  useEffect(() => {
    const root = document.documentElement;
    if (reduceMotion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }
    localStorage.setItem('pf_reduce_motion', String(reduceMotion));
  }, [reduceMotion]);

  const setThemeMode = (mode: ThemeMode) => {
    setThemeModeState(mode);
    localStorage.setItem('pf_theme_mode', mode);
    localStorage.setItem('pf_theme_mode_aqua_migrated', 'true');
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
    localStorage.setItem('pf_accent_color', color);
    localStorage.setItem('pf_accent_theme', color);
    window.dispatchEvent(new Event('storage'));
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
    localStorage.setItem('pf_aqua_pond_enabled', String(show));
  };

  const setChatWallpaper = (wallpaper: ChatWallpaper) => {
    setChatWallpaperState(wallpaper);
    localStorage.setItem('pf_chat_wallpaper', wallpaper);
    window.dispatchEvent(new CustomEvent('chat-wallpaper-changed', { detail: wallpaper }));
  };

  const setCustomWallpaperUrl = (url: string) => {
    const trimmed = url.trim();
    setCustomWallpaperUrlState(trimmed);
    localStorage.setItem('pf_chat_wallpaper_url', trimmed);
  };

  const setChatTextTheme = (textTheme: ChatTextTheme) => {
    setChatTextThemeState(textTheme);
    localStorage.setItem('pf_chat_text_theme', textTheme);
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