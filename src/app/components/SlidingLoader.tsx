import { useEffect, useState } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { useAccentTheme } from '../../lib/useAccentTheme';
import AuthPondBackground from './AuthPondBackground';
import DarkVeil from './ui/DarkVeil';

interface LoadingSlide {
  id: number;
  image: string;
  badge: string;
  step: string;
  title: string;
  description: string;
}

const BASE = import.meta.env.BASE_URL || '/';

const SLIDES: LoadingSlide[] = [
  {
    id: 1,
    image: `${BASE}illustrations/1.svg`,
    badge: 'Live Collaboration',
    step: '01 / 04',
    title: 'Real-Time Meetings & Insights',
    description:
      'Sync with your team over WebRTC calls, screen sharing, and live sprint metrics.',
  },
  {
    id: 2,
    image: `${BASE}illustrations/2.svg`,
    badge: 'Sprint Planning',
    step: '02 / 04',
    title: 'Organized Tasks & Workflows',
    description:
      'Break down complex projects into actionable tasks across multi-team boards.',
  },
  {
    id: 3,
    image: `${BASE}illustrations/3.svg`,
    badge: 'Code Studio',
    step: '03 / 04',
    title: 'Build & Ship Together',
    description:
      'Inspect branches, review snippets, and streamline engineering workflows in one hub.',
  },
  {
    id: 4,
    image: `${BASE}illustrations/4.svg`,
    badge: 'Cloud Sync',
    step: '04 / 04',
    title: 'Fast, Encrypted & Always Ready',
    description:
      'Your workspace stays synchronized and protected across every device.',
  },
];

interface SlidingLoaderProps {
  /** Interval between slides in milliseconds; set to 0 to disable auto-advance. */
  intervalMs?: number;
  /** Optional callback when auto-dismiss completes */
  onComplete?: () => void;
  /** Auto-call onComplete after this duration (ms) when provided */
  autoDismissMs?: number;
}

export function SlidingLoader({
  intervalMs = 2200,
  onComplete,
  autoDismissMs,
}: SlidingLoaderProps) {
  const { themeMode, showAquaPond, reduceMotion } = useTheme();
  const accent = useAccentTheme();
  const isAquaTheme = themeMode === 'aqua-dark';
  const isSkyLight = themeMode === 'sky-light';
  const isGlassTheme = isAquaTheme || isSkyLight;
  const [activeIndex, setActiveIndex] = useState(0);
  const [cycleTick, setCycleTick] = useState(0);

  useEffect(() => {
    if (SLIDES.length <= 1 || intervalMs <= 0 || reduceMotion) return;

    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
      setCycleTick((t) => t + 1);
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [activeIndex, cycleTick, intervalMs, reduceMotion]);

  useEffect(() => {
    if (!onComplete || !autoDismissMs) return;
    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, autoDismissMs);
    return () => window.clearTimeout(doneTimer);
  }, [autoDismissMs, onComplete]);

  const safeIndex =
    SLIDES.length > 0 ? Math.min(Math.max(activeIndex, 0), SLIDES.length - 1) : 0;
  const currentSlide = SLIDES[safeIndex] ?? SLIDES[0]!;

  const handleSelectSlide = (index: number) => {
    setActiveIndex(index);
    setCycleTick((t) => t + 1);
  };

  return (
    <div
      className={`aqua-glass-page fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden px-4 py-8 ${
        isSkyLight
          ? 'sky-light-page bg-transparent'
          : isAquaTheme
          ? showAquaPond
            ? 'bg-transparent'
            : 'bg-[#e8f7f5] dark:bg-[#071d23]'
          : 'bg-slate-50/95 dark:bg-slate-950/95'
      }`}
      role="status"
      aria-live="polite"
    >
      {isAquaTheme && showAquaPond && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <AuthPondBackground loaderLayout />
        </div>
      )}
      {!isAquaTheme && (
        <DarkVeil
          color={isSkyLight ? '#78b9ea' : '#4f46e5'}
          speed={0.16}
          scale={1.1}
          rotation={0.08}
          flow={0.2}
          warp={0.16}
          variation={0.28}
          brightness={0.72}
          sheen={0.28}
          glow={0.22}
          grain={0.08}
          quality={0.7}
          mouseInteraction={!reduceMotion}
          mouseStrength={0.18}
          intro
          fade={0.18}
          opacity={0.16}
          lightMode={isSkyLight}
          paused={reduceMotion}
          className="absolute inset-0 z-0"
        />
      )}

      {/* Subtle Ambient Glows */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute z-[1] -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full blur-3xl ${
          isAquaTheme ? 'bg-teal-400/20 dark:bg-teal-300/10' : 'bg-[#4B74FF]/15 dark:bg-[#4B74FF]/20'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute z-[1] -bottom-24 right-1/4 h-64 w-64 rounded-full blur-3xl ${
          isAquaTheme ? 'bg-cyan-300/25 dark:bg-emerald-500/10' : 'bg-indigo-300/20 dark:bg-indigo-600/15'
        }`}
      />

      {/* Main Editorial Card */}
      <div
        data-aqua-surface={isGlassTheme ? 'loading-card' : undefined}
        className="relative z-10 m-auto w-full max-w-md overflow-hidden rounded-3xl border border-border bg-card text-foreground shadow-2xl shadow-slate-900/10 dark:shadow-black/40 sm:max-w-xl lg:max-w-2xl"
      >
        {/* Top Accent Line */}
        <div className={`h-1 w-full ${isAquaTheme ? 'bg-gradient-to-r from-teal-500 via-cyan-400 to-emerald-400' : 'bg-gradient-to-r from-[#4B74FF] via-indigo-500 to-violet-500'}`} />

        {/* Illustration Stage */}
        <div data-aqua-surface={isGlassTheme ? 'loading-stage' : undefined} className="relative aspect-[16/10] w-full overflow-hidden bg-muted/70 backdrop-blur-sm sm:aspect-[16/9]">
          {SLIDES.map((slide, index) => {
            const isActive = index === safeIndex;
            return (
              <img
                key={slide.id}
                src={slide.image}
                alt={slide.title}
                aria-hidden={!isActive}
                className={`absolute inset-0 h-full w-full object-contain p-3 transition-[opacity,transform,filter] ${
                  reduceMotion ? 'duration-0' : 'duration-500 ease-out'
                } sm:p-5 ${
                  isActive
                    ? 'scale-100 opacity-100 blur-0'
                    : 'pointer-events-none scale-[1.025] opacity-0 blur-[2px]'
                }`}
              />
            );
          })}

          {/* Top Badge & Slide Counter */}
          <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center justify-between">
            <span className={`rounded-full border border-border bg-background/85 px-3 py-1 text-xs font-semibold tracking-wide shadow-sm backdrop-blur-sm ${accent.textAccent}`}>
              {currentSlide.badge}
            </span>
            <span className="rounded-full bg-slate-900/75 px-2.5 py-1 font-mono text-[11px] font-medium text-white backdrop-blur-sm dark:bg-slate-800/90">
              {currentSlide.step}
            </span>
          </div>
        </div>

        {/* Copy & Slide Indicators */}
        <div className="px-6 pb-7 pt-6 text-center sm:px-10 sm:pb-8 sm:pt-7">
          <h2 className="text-lg font-bold tracking-tight text-foreground transition-opacity duration-300 sm:text-2xl">
            {currentSlide.title}
          </h2>
          <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            {currentSlide.description}
          </p>

          {/* Pagination Dots */}
          <div className="mt-6 flex items-center justify-center gap-2.5">
            {SLIDES.map((slide, index) => {
              const isActive = index === safeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  data-aqua-control="indicator"
                  onClick={() => handleSelectSlide(index)}
                  aria-label={`Show slide ${index + 1}: ${slide.title}`}
                  aria-current={isActive ? 'true' : undefined}
                  className={`h-2 rounded-full transition-all ${
                    reduceMotion ? 'duration-0' : 'duration-300'
                  } ${
                    isActive
                      ? `w-8 ${accent.progressBar}`
                      : 'w-2 bg-slate-300 hover:bg-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600'
                  }`}
                />
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            <span className={`h-1.5 w-1.5 rounded-full ${accent.progressBar} ${reduceMotion ? '' : 'animate-pulse'}`} />
            Preparing your workspace · {currentSlide.step}
          </div>
        </div>
      </div>
    </div>
  );
}

export default SlidingLoader;