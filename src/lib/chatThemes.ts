import type { CSSProperties } from 'react';

export type ChatWallpaper =
  | 'default'
  | 'whatsapp'
  | 'telegram'
  | 'subtle-grid'
  | 'dots'
  | 'gradient'
  | 'minimal'
  | 'cyberpunk'
  | 'cherry-blossom'
  | 'city-skyline'
  | 'night-sky'
  | 'mountains'
  | 'forest-mist'
  | 'ocean-sunset'
  | 'custom';

export type ChatTextTheme =
  | 'default'
  | 'red'
  | 'green'
  | 'blue'
  | 'pink'
  | 'orange'
  | 'yellow'
  | 'brown'
  | 'purple'
  | 'teal';

export interface ChatWallpaperOption {
  id: Exclude<ChatWallpaper, 'custom'>;
  name: string;
  desc: string;
  category: 'theme' | 'pattern' | 'scenery';
  bgClass: string;
  previewStyle: string;
  imageUrl?: string;
}

export const CHAT_WALLPAPER_OPTIONS: ChatWallpaperOption[] = [
  {
    id: 'default',
    name: 'App Theme',
    desc: 'Use your workspace background and Aqua pond',
    category: 'theme',
    bgClass:
      'bg-gradient-to-br from-emerald-100/80 via-cyan-100/70 to-teal-200/80 dark:from-slate-950 dark:via-teal-950 dark:to-cyan-950 border-teal-400/40',
    previewStyle: 'none',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Doodle',
    desc: 'Classic geometric doodle',
    category: 'pattern',
    bgClass: 'bg-[#efeae2] dark:bg-[#0b141a] border-[#00a884]/40',
    previewStyle: 'radial-gradient(#128c7e25 1.5px, transparent 1.5px)',
  },
  {
    id: 'telegram',
    name: 'Telegram Clouds',
    desc: 'Iconic soft gradient sky',
    category: 'pattern',
    bgClass:
      'bg-gradient-to-b from-[#72b5e8]/30 via-[#2a75b2]/20 to-[#1d2733] border-sky-400/40',
    previewStyle: 'none',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Neon',
    desc: 'High-contrast dark grid',
    category: 'pattern',
    bgClass: 'bg-[#05050c] border-pink-500/40',
    previewStyle:
      'linear-gradient(to right, #ec489915 1px, transparent 1px), linear-gradient(to bottom, #3b82f615 1px, transparent 1px)',
  },
  {
    id: 'subtle-grid',
    name: 'Subtle Grid',
    desc: 'Technical dot grid',
    category: 'pattern',
    bgClass: 'bg-gray-100 dark:bg-gray-900 border-gray-300 dark:border-gray-700',
    previewStyle:
      'linear-gradient(to right, #80808012 1px, transparent 1px), linear-gradient(to bottom, #80808012 1px, transparent 1px)',
  },
  {
    id: 'dots',
    name: 'Blueprint Dots',
    desc: 'Architectural blueprint',
    category: 'pattern',
    bgClass: 'bg-indigo-50/50 dark:bg-[#0d1117] border-indigo-400/40',
    previewStyle: 'radial-gradient(#6366f125 1.5px, transparent 1.5px)',
  },
  {
    id: 'gradient',
    name: 'Ambient Aurora',
    desc: 'Soft glowing hues',
    category: 'pattern',
    bgClass:
      'bg-gradient-to-br from-indigo-500/10 via-purple-500/10 to-pink-500/5 dark:bg-gray-900 border-purple-400/40',
    previewStyle: 'none',
  },
  {
    id: 'minimal',
    name: 'Clean Solid',
    desc: 'Pure distraction-free',
    category: 'pattern',
    bgClass: 'bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700',
    previewStyle: 'none',
  },
  {
    id: 'cherry-blossom',
    name: 'Cherry Blossom',
    desc: 'Spring sakura canopy',
    category: 'scenery',
    bgClass: 'bg-pink-950 border-pink-400/40',
    previewStyle: 'none',
    imageUrl:
      'https://images.unsplash.com/photo-1522383225653-ed111181a951?auto=format&fit=crop&w=1600&q=80',
  },
  {
    id: 'city-skyline',
    name: 'City Skyline',
    desc: 'Architectural towers',
    category: 'scenery',
    bgClass: 'bg-slate-900 border-sky-400/40',
    previewStyle: 'none',
    imageUrl:
      'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=crop&w=1600&q=80',
  },
  {
    id: 'night-sky',
    name: 'Starry Night',
    desc: 'Alpine night sky',
    category: 'scenery',
    bgClass: 'bg-slate-950 border-indigo-400/40',
    previewStyle: 'none',
    imageUrl:
      'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1600&q=80',
  },
  {
    id: 'mountains',
    name: 'Mountain Valley',
    desc: 'Crisp alpine peaks',
    category: 'scenery',
    bgClass: 'bg-emerald-950 border-emerald-400/40',
    previewStyle: 'none',
    imageUrl:
      'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1600&q=80',
  },
  {
    id: 'forest-mist',
    name: 'Misty Forest',
    desc: 'Calm pine woodland',
    category: 'scenery',
    bgClass: 'bg-emerald-950 border-teal-400/40',
    previewStyle: 'none',
    imageUrl:
      'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1600&q=80',
  },
  {
    id: 'ocean-sunset',
    name: 'Ocean Sunset',
    desc: 'Warm coastal horizon',
    category: 'scenery',
    bgClass: 'bg-amber-950 border-amber-400/40',
    previewStyle: 'none',
    imageUrl:
      'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1600&q=80',
  },
];

export function isChatWallpaper(value: unknown): value is ChatWallpaper {
  return value === 'custom' || CHAT_WALLPAPER_OPTIONS.some((option) => option.id === value);
}

export function isValidChatWallpaperUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface ChatTextThemeOption {
  id: ChatTextTheme;
  name: string;
  swatchClass: string;
  textMeClass: string;
  textThemClass: string;
  bubbleMeClass: string;
  editedMeClass: string;
}

export const CHAT_TEXT_THEME_OPTIONS: ChatTextThemeOption[] = [
  {
    id: 'default',
    name: 'Default',
    swatchClass: 'bg-slate-600',
    textMeClass: 'text-white',
    textThemClass: 'text-gray-900 dark:text-gray-100',
    bubbleMeClass: 'bg-indigo-600 text-white',
    editedMeClass: 'text-indigo-200',
  },
  {
    id: 'red',
    name: 'Crimson Red',
    swatchClass: 'bg-red-500',
    textMeClass: 'text-red-700 dark:text-red-200',
    textThemClass: 'text-red-700 dark:text-red-300',
    bubbleMeClass: 'border border-red-200 bg-red-50 dark:border-red-800/70 dark:bg-red-950/80',
    editedMeClass: 'text-red-500 dark:text-red-300',
  },
  {
    id: 'green',
    name: 'Emerald Green',
    swatchClass: 'bg-emerald-500',
    textMeClass: 'text-emerald-800 dark:text-emerald-200',
    textThemClass: 'text-emerald-700 dark:text-emerald-300',
    bubbleMeClass:
      'border border-emerald-200 bg-emerald-50 dark:border-emerald-800/70 dark:bg-emerald-950/80',
    editedMeClass: 'text-emerald-600 dark:text-emerald-300',
  },
  {
    id: 'blue',
    name: 'Ocean Blue',
    swatchClass: 'bg-blue-500',
    textMeClass: 'text-blue-800 dark:text-blue-200',
    textThemClass: 'text-blue-700 dark:text-blue-300',
    bubbleMeClass:
      'border border-blue-200 bg-blue-50 dark:border-blue-800/70 dark:bg-blue-950/80',
    editedMeClass: 'text-blue-600 dark:text-blue-300',
  },
  {
    id: 'pink',
    name: 'Sakura Pink',
    swatchClass: 'bg-pink-500',
    textMeClass: 'text-pink-800 dark:text-pink-200',
    textThemClass: 'text-pink-700 dark:text-pink-300',
    bubbleMeClass:
      'border border-pink-200 bg-pink-50 dark:border-pink-800/70 dark:bg-pink-950/80',
    editedMeClass: 'text-pink-600 dark:text-pink-300',
  },
  {
    id: 'orange',
    name: 'Sunset Orange',
    swatchClass: 'bg-orange-500',
    textMeClass: 'text-orange-800 dark:text-orange-200',
    textThemClass: 'text-orange-700 dark:text-orange-300',
    bubbleMeClass:
      'border border-orange-200 bg-orange-50 dark:border-orange-800/70 dark:bg-orange-950/80',
    editedMeClass: 'text-orange-600 dark:text-orange-300',
  },
  {
    id: 'yellow',
    name: 'Amber Yellow',
    swatchClass: 'bg-amber-400',
    textMeClass: 'text-amber-900 dark:text-amber-200',
    textThemClass: 'text-amber-800 dark:text-amber-300',
    bubbleMeClass:
      'border border-amber-200 bg-amber-50 dark:border-amber-700/70 dark:bg-amber-950/80',
    editedMeClass: 'text-amber-700 dark:text-amber-300',
  },
  {
    id: 'brown',
    name: 'Espresso Brown',
    swatchClass: 'bg-amber-800',
    textMeClass: 'text-stone-800 dark:text-amber-200',
    textThemClass: 'text-amber-900 dark:text-amber-400',
    bubbleMeClass:
      'border border-amber-900/20 bg-amber-100/80 dark:border-amber-800/60 dark:bg-stone-900/90',
    editedMeClass: 'text-amber-800 dark:text-amber-300',
  },
  {
    id: 'purple',
    name: 'Violet Purple',
    swatchClass: 'bg-purple-500',
    textMeClass: 'text-purple-800 dark:text-purple-200',
    textThemClass: 'text-purple-700 dark:text-purple-300',
    bubbleMeClass:
      'border border-purple-200 bg-purple-50 dark:border-purple-800/70 dark:bg-purple-950/80',
    editedMeClass: 'text-purple-600 dark:text-purple-300',
  },
  {
    id: 'teal',
    name: 'Mint Teal',
    swatchClass: 'bg-teal-500',
    textMeClass: 'text-teal-800 dark:text-teal-200',
    textThemClass: 'text-teal-700 dark:text-teal-300',
    bubbleMeClass:
      'border border-teal-200 bg-teal-50 dark:border-teal-800/70 dark:bg-teal-950/80',
    editedMeClass: 'text-teal-600 dark:text-teal-300',
  },
];

export function isChatTextTheme(value: unknown): value is ChatTextTheme {
  return CHAT_TEXT_THEME_OPTIONS.some((option) => option.id === value);
}

export function getChatTextThemeOption(themeId: ChatTextTheme): ChatTextThemeOption {
  const option = CHAT_TEXT_THEME_OPTIONS.find((item) => item.id === themeId);
  if (option) return option;

  const defaultOption = CHAT_TEXT_THEME_OPTIONS.find((item) => item.id === 'default');
  if (!defaultOption) throw new Error('The default chat text theme is not configured.');
  return defaultOption;
}

export function getChatWallpaperSurface(
  wallpaper: ChatWallpaper,
  customUrl?: string
): { className: string; style?: CSSProperties } {
  const scenery = CHAT_WALLPAPER_OPTIONS.find((item) => item.id === wallpaper && item.imageUrl);
  const safeCustomUrl =
    wallpaper === 'custom' && customUrl && isValidChatWallpaperUrl(customUrl)
      ? new URL(customUrl.trim()).href
      : undefined;
  const resolvedUrl =
    safeCustomUrl || scenery?.imageUrl;

  if (resolvedUrl) {
    return {
      className: 'bg-slate-900 bg-cover bg-center bg-no-repeat',
      style: {
        backgroundImage: `linear-gradient(to bottom, rgba(15, 23, 42, 0.28), rgba(15, 23, 42, 0.42)), url("${resolvedUrl}")`,
      },
    };
  }

  switch (wallpaper) {
    case 'default':
      return { className: 'bg-transparent' };
    case 'whatsapp':
      return {
        className: 'bg-[#efeae2] dark:bg-[#0b141a]',
        style: {
          backgroundImage:
            'radial-gradient(#128c7e18 1.5px, transparent 1.5px), radial-gradient(#00a88412 1.5px, transparent 1.5px)',
          backgroundSize: '20px 20px, 40px 40px',
        },
      };
    case 'telegram':
      return {
        className:
          'bg-gradient-to-b from-[#72b5e8]/25 via-[#2a75b2]/15 to-[#0e1621] dark:bg-[#0e1621]',
      };
    case 'cyberpunk':
      return {
        className: 'bg-[#06060e] text-white',
        style: {
          backgroundImage:
            'linear-gradient(to right, #ec489915 1px, transparent 1px), linear-gradient(to bottom, #3b82f615 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        },
      };
    case 'dots':
      return {
        className:
          'bg-[radial-gradient(#6366f125_1.5px,transparent_1.5px)] bg-[size:18px_18px] bg-indigo-50/40 dark:bg-[#0b0e14]',
      };
    case 'gradient':
      return {
        className:
          'bg-gradient-to-b from-indigo-500/10 via-purple-500/10 to-transparent bg-gray-50 dark:bg-gray-950',
      };
    case 'minimal':
      return {
        className: 'bg-gray-50 dark:bg-gray-900',
      };
    default:
      return {
        className:
          'bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] bg-gray-50/80 dark:bg-gray-950',
      };
  }
}
