import { Check, Sun, Moon, Laptop, Waves, Fish, CloudSun } from 'lucide-react';
import {
  useTheme,
  AccentColor,
  TypographySize,
  UiDensity,
  type ChatWallpaper,
} from '../../../context/ThemeContext';
import {
  CHAT_WALLPAPER_OPTIONS,
  getChatWallpaperSurface,
  isValidChatWallpaperUrl,
} from '../../../lib/chatThemes';
import { toast } from 'sonner';

const ACCENTS: { id: AccentColor; bg: string; ring: string }[] = [
  { id: 'indigo', bg: 'bg-[#4f46e5]', ring: 'ring-[#4f46e5]' },
  { id: 'emerald', bg: 'bg-[#10b981]', ring: 'ring-[#10b981]' },
  { id: 'blue', bg: 'bg-[#2563eb]', ring: 'ring-[#2563eb]' },
  { id: 'purple', bg: 'bg-[#9333ea]', ring: 'ring-[#9333ea]' },
  { id: 'rose', bg: 'bg-[#f43f5e]', ring: 'ring-[#f43f5e]' },
  { id: 'orange', bg: 'bg-[#ea580c]', ring: 'ring-[#ea580c]' },
];

export default function AppearanceSettings() {
  const {
    themeMode,
    setThemeMode,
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
  } = useTheme();
  const customWallpaperPreview = getChatWallpaperSurface('custom', customWallpaperUrl);
  const isCustomWallpaperUrlValid = isValidChatWallpaperUrl(customWallpaperUrl);

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      <div>
        <h2 className="text-xl font-bold text-gray-900 dark:text-white">Appearance</h2>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          Customize how ProjectFlow looks and feels across your devices.
        </p>
      </div>

      {/* 1. Interface Theme */}
      <div>
        <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">
          Interface Theme
        </label>
        <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
          Both backgrounds cycle from day to night, and blocks and buttons adapt with the lighting.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {/* Light Mode */}
          <button
            type="button"
            aria-pressed={themeMode === 'light'}
            onClick={() => {
              setThemeMode('light');
              toast.success('Switched to Light mode');
            }}
            className={`group text-left p-3.5 rounded-2xl border transition-all ${
              themeMode === 'light'
                ? 'border-indigo-600 bg-white ring-2 ring-indigo-500/20 shadow-md'
                : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-800 hover:border-gray-300'
            }`}
          >
            <div className="h-20 bg-gray-100 rounded-xl p-2.5 flex flex-col justify-between mb-3 border border-gray-200/60">
              <div className="flex gap-1.5">
                <div className="w-4 h-4 rounded bg-indigo-500" />
                <div className="w-12 h-2 rounded bg-gray-300" />
              </div>
              <div className="space-y-1">
                <div className="w-full h-2 rounded bg-gray-200" />
                <div className="w-3/4 h-2 rounded bg-gray-200" />
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
              <Sun size={15} className="text-amber-500" />
              <span>Light Mode</span>
            </div>
          </button>

          {/* Dark Mode */}
          <button
            type="button"
            aria-pressed={themeMode === 'dark'}
            onClick={() => {
              setThemeMode('dark');
              toast.success('Switched to Dark mode');
            }}
            className={`group text-left p-3.5 rounded-2xl border transition-all ${
              themeMode === 'dark'
                ? 'border-indigo-500 bg-[#161b22] ring-2 ring-indigo-500/30 shadow-md'
                : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-800 hover:border-gray-700'
            }`}
          >
            <div className="h-20 bg-[#0d1117] rounded-xl p-2.5 flex flex-col justify-between mb-3 border border-gray-800">
              <div className="flex gap-1.5">
                <div className="w-4 h-4 rounded bg-indigo-500" />
                <div className="w-12 h-2 rounded bg-gray-700" />
              </div>
              <div className="space-y-1">
                <div className="w-full h-2 rounded bg-gray-800" />
                <div className="w-3/4 h-2 rounded bg-gray-800" />
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
              <Moon size={15} className="text-indigo-400" />
              <span>Dark Mode</span>
            </div>
          </button>

          {/* System Default */}
          <button
            type="button"
            aria-pressed={themeMode === 'system'}
            onClick={() => {
              setThemeMode('system');
              toast.success('Matched system preference');
            }}
            className={`group text-left p-3.5 rounded-2xl border transition-all ${
              themeMode === 'system'
                ? 'border-indigo-500 bg-gray-50 dark:bg-gray-800 ring-2 ring-indigo-500/20 shadow-md'
                : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-800 hover:border-gray-300'
            }`}
          >
            <div className="h-20 bg-gradient-to-r from-gray-200 to-[#0d1117] rounded-xl p-2.5 flex items-center justify-center mb-3">
              <Laptop size={28} className="text-gray-400" />
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
              <Laptop size={15} className="text-gray-400" />
              <span>System Default</span>
            </div>
          </button>

          {/* Aqua Dark */}
          <button
            type="button"
            aria-pressed={themeMode === 'aqua-dark'}
            onClick={() => {
              setThemeMode('aqua-dark');
              toast.success('Switched to Aqua Dark mode');
            }}
            className={`group rounded-2xl border p-3.5 text-left transition-all ${
              themeMode === 'aqua-dark'
                ? 'border-cyan-500 bg-cyan-950/30 ring-2 ring-cyan-500/25 shadow-md'
                : 'border-gray-200 bg-white hover:border-cyan-300 dark:border-gray-800 dark:bg-gray-800'
            }`}
          >
            <div className="mb-3 flex h-20 flex-col justify-between rounded-xl border border-cyan-700/50 bg-gradient-to-br from-[#07323b] via-[#0d5960] to-[#09222b] p-2.5">
              <div className="flex items-center gap-1.5">
                <div className="h-4 w-4 rounded bg-cyan-400" />
                <div className="h-2 w-12 rounded bg-cyan-100/25" />
              </div>
              <div className="relative rounded-lg border border-white/80 bg-white/50 p-1.5 shadow-sm backdrop-blur-sm">
                <div className="h-1.5 w-full rounded bg-sky-800/20" />
                <div className="mt-1 h-1.5 w-3/4 rounded bg-sky-800/15" />
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
              <Fish size={15} className="text-cyan-500" />
              <span>Aqua Dark</span>
            </div>
          </button>

          {/* Sky Light */}
          <button
            type="button"
            aria-pressed={themeMode === 'sky-light'}
            onClick={() => {
              setThemeMode('sky-light');
              toast.success('Switched to Sky Light mode');
            }}
            className={`group rounded-2xl border p-3.5 text-left transition-all ${
              themeMode === 'sky-light'
                ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-500/25 shadow-md'
                : 'border-gray-200 bg-white hover:border-sky-300 dark:border-gray-800 dark:bg-gray-800'
            }`}
          >
            <div className="relative mb-3 flex h-20 flex-col justify-between overflow-hidden rounded-xl border border-sky-200/80 bg-gradient-to-br from-sky-500 via-sky-300 to-blue-100 p-2.5">
              <div className="absolute -right-2 -top-5 h-16 w-16 rounded-full bg-white/70 blur-md" />
              <div className="relative flex items-center gap-1.5">
                <CloudSun size={19} className="text-white drop-shadow-sm" />
                <div className="h-2 w-12 rounded bg-white/70" />
              </div>
              <div className="relative rounded-lg border border-white/80 bg-white/50 p-1.5 shadow-sm backdrop-blur-sm">
                <div className="h-1.5 w-full rounded bg-sky-800/20" />
                <div className="mt-1 h-1.5 w-3/4 rounded bg-sky-800/15" />
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
              <CloudSun size={15} className="text-sky-600" />
              <span>Sky Light</span>
            </div>
          </button>
        </div>
      </div>

      {/* 2. Accent Color */}
      <div>
        <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">
          Accent Color
        </label>
        <div className="flex items-center gap-3">
          {ACCENTS.map((item) => {
            const isSelected = accentColor === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={`Set accent color to ${item.id}`}
                aria-pressed={isSelected}
                data-aqua-control="accent-swatch"
                onClick={() => {
                  setAccentColor(item.id);
                  toast.success(`Accent color changed to ${item.id}`);
                }}
                className={`relative w-10 h-10 rounded-full ${item.bg} flex items-center justify-center transition-all ${
                  isSelected ? `ring-4 ${item.ring} ring-offset-2 ring-offset-white dark:ring-offset-gray-900 scale-110 shadow-md` : 'hover:scale-105 opacity-90'
                }`}
              >
                {isSelected && <Check size={16} className="text-white drop-shadow" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
        {/* 3. Typography Size & Interface Density */}
        <div className="space-y-5">
          <div>
            <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">
              Typography Size
            </label>
            <div className="inline-flex bg-gray-100 dark:bg-gray-800 p-1 rounded-xl border border-gray-200 dark:border-gray-700">
              {(['compact', 'default', 'large'] as TypographySize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setTypographySize(size);
                    toast.success(`Font scale set to ${size}`);
                  }}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold capitalize transition-all ${
                    typographySize === size
                      ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
                      : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">
              Interface Density
            </label>
            <div className="inline-flex bg-gray-100 dark:bg-gray-800 p-1 rounded-xl border border-gray-200 dark:border-gray-700">
              {(['comfortable', 'compact'] as UiDensity[]).map((density) => (
                <button
                  key={density}
                  type="button"
                  onClick={() => {
                    setUiDensity(density);
                    toast.success(`Interface density set to ${density}`);
                  }}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold capitalize transition-all ${
                    uiDensity === density
                      ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
                      : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {density}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4. Accessibility / Reduce Motion */}
        <div>
          <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">
            Accessibility
          </label>
          <div className="space-y-3">
            <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl border border-gray-200 dark:border-gray-700 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-gray-900 dark:text-white">Reduce Motion</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  Minimize interface animations. Fish remain visible but still.
                </p>
              </div>
              <button
                type="button"
                aria-label="Toggle reduced motion"
                aria-pressed={reduceMotion}
                onClick={() => {
                  const nextState = !reduceMotion;
                  setReduceMotion(nextState);
                  toast.success(nextState ? 'Reduced motion enabled' : 'Reduced motion disabled');
                }}
                className={`w-11 h-6 shrink-0 flex items-center rounded-full p-1 transition-colors duration-200 ${
                  reduceMotion ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ${
                    reduceMotion ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl border border-gray-200 dark:border-gray-700 flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <Waves size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-teal-600 dark:text-teal-300" />
                <div>
                  <p className="text-xs font-bold text-gray-900 dark:text-white">Animated Background</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Show the koi pond in Aqua Dark or the animated sky in Sky Light.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Toggle animated background"
                aria-pressed={showAquaPond}
                onClick={() => {
                  const nextState = !showAquaPond;
                  setShowAquaPond(nextState);
                  toast.success(nextState ? 'Animated background enabled' : 'Animated background disabled');
                }}
                className={`w-11 h-6 shrink-0 flex items-center rounded-full p-1 transition-colors duration-200 ${
                  showAquaPond ? 'bg-teal-600' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ${
                    showAquaPond ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Chat Wallpaper & Theming Studio */}
      <div className="pt-4 border-t border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between mb-3">
          <div>
            <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider">
              Default Chat Wallpaper
            </label>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Used for conversations without a saved wallpaper. Choose per-conversation wallpapers in chat.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {CHAT_WALLPAPER_OPTIONS.map((item) => {
            const isSelected = chatWallpaper === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const wallpaper: ChatWallpaper = item.id;
                  setChatWallpaper(wallpaper);
                  toast.success(`Default chat wallpaper set to ${item.name}`);
                }}
                aria-pressed={isSelected}
                className={`group text-left p-3 rounded-2xl border transition-all relative overflow-hidden flex flex-col justify-between ${
                  isSelected
                    ? 'border-indigo-600 dark:border-indigo-400 ring-2 ring-indigo-500/30 shadow-md bg-white dark:bg-gray-800'
                    : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-800/80 hover:border-gray-300 dark:hover:border-gray-700'
                }`}
              >
                <div
                  className={`h-16 w-full rounded-xl border border-gray-200/60 dark:border-gray-700/60 mb-2.5 p-2 flex flex-col justify-end relative overflow-hidden ${item.bgClass}`}
                  style={{
                    backgroundImage: item.imageUrl
                      ? `linear-gradient(to bottom, rgba(15,23,42,0.2), rgba(15,23,42,0.4)), url("${item.imageUrl}")`
                      : item.previewStyle !== 'none'
                      ? item.previewStyle
                      : undefined,
                    backgroundSize: item.imageUrl
                      ? 'cover'
                      : item.previewStyle !== 'none'
                      ? '12px 12px'
                      : undefined,
                  }}
                >
                  {item.id === 'default' && (
                    <Fish
                      aria-hidden="true"
                      size={22}
                      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-teal-700/55 dark:text-teal-200/60"
                    />
                  )}
                  <div className="flex gap-1.5 justify-end">
                    <div className="w-12 h-2.5 bg-indigo-500/80 rounded-md shadow-2xs" />
                  </div>
                  <div className="flex gap-1.5 justify-start mt-1">
                    <div className="w-8 h-2 bg-gray-300/80 dark:bg-gray-700 rounded-md shadow-2xs" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-gray-900 dark:text-white truncate">{item.name}</p>
                    {isSelected && <Check size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />}
                  </div>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate mt-0.5">{item.desc}</p>
                </div>
              </button>
            );
          })}
          <button
            type="button"
            disabled={!isCustomWallpaperUrlValid}
            onClick={() => {
              setChatWallpaper('custom');
              toast.success('Custom wallpaper set as the default');
            }}
            aria-pressed={chatWallpaper === 'custom'}
            className={`group text-left p-3 rounded-2xl border transition-all relative overflow-hidden flex flex-col justify-between disabled:cursor-not-allowed disabled:opacity-60 ${
              chatWallpaper === 'custom'
                ? 'border-indigo-600 dark:border-indigo-400 ring-2 ring-indigo-500/30 shadow-md bg-white dark:bg-gray-800'
                : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-800/80 hover:border-gray-300 dark:hover:border-gray-700'
            }`}
          >
            <div
              className={`h-16 w-full rounded-xl border border-gray-200/60 dark:border-gray-700/60 mb-2.5 p-2 flex flex-col justify-end relative overflow-hidden ${customWallpaperPreview.className}`}
              style={customWallpaperPreview.style}
            >
              <span className="self-end rounded-md bg-indigo-600 px-2 py-0.5 text-[9px] font-semibold text-white">
                Custom image
              </span>
            </div>
            <div className="flex w-full items-center justify-between">
              <span className="text-xs font-bold text-gray-900 dark:text-white">Custom URL</span>
              {chatWallpaper === 'custom' && (
                <Check size={14} className="text-indigo-600 dark:text-indigo-400" />
              )}
            </div>
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-gray-200 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-gray-900/50">
          <label
            htmlFor="default-chat-wallpaper-url"
            className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400"
          >
            Custom wallpaper image URL
          </label>
          <input
            id="default-chat-wallpaper-url"
            type="url"
            value={customWallpaperUrl}
            onChange={(event) => setCustomWallpaperUrl(event.target.value)}
            placeholder="https://example.com/image.jpg"
            aria-invalid={Boolean(customWallpaperUrl) && !isCustomWallpaperUrlValid}
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          />
          {Boolean(customWallpaperUrl) && !isCustomWallpaperUrlValid && (
            <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
              Enter a valid HTTP or HTTPS image URL.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}