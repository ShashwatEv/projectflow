import type { ReactNode } from 'react';
import { LiquiGlass } from '@liqui-design/glass';
import PondScene from './pond/PondScene';
import { useTheme } from '../../context/ThemeContext';
import Aurora from './ui/Aurora';
import Silk from './ui/Silk';

interface AuthPageFrameProps {
  children: ReactNode;
  className?: string;
  showKoi?: boolean;
}

export default function AuthPageFrame({
  children,
  className = '',
  showKoi = false,
}: AuthPageFrameProps) {
  const { themeMode, reduceMotion, showAquaPond } = useTheme();
  const showPond = showKoi && themeMode === 'aqua-dark' && showAquaPond;
  const cardContent = (
    <>
      <div
        aria-hidden="true"
        className="auth-card-accent-line pointer-events-none absolute inset-x-10 top-0 h-px"
      />
      {children}
    </>
  );
  const cardClassName = `auth-card relative z-10 w-full max-w-md overflow-hidden ${className}`;

  return (
    <main className={`auth-page relative flex min-h-dvh items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-indigo-50/50 to-white px-3 py-5 transition-colors dark:from-[#090d17] dark:via-[#111827] dark:to-[#0d1117] sm:px-6 sm:py-8 ${themeMode === 'sky-light' ? 'sky-light-page aqua-glass-page' : ''}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        {themeMode === 'sky-light' ? (
          <Aurora
            colorStops={['#dbeeff', '#78b9ea', '#4b74ff']}
            amplitude={0.32}
            blend={0.38}
            speed={0.35}
            opacity={0.28}
            lightMode
            mouseInteraction={!reduceMotion}
            paused={reduceMotion}
            className="absolute inset-0"
          />
        ) : (
          <Silk
            speed={0.28}
            scale={1.1}
            color={themeMode === 'aqua-dark' ? '#1d5961' : '#4f46e5'}
            sheenColor={themeMode === 'aqua-dark' ? '#55d6c8' : '#8b5cf6'}
            noiseIntensity={0.18}
            rotation={0.12}
            sheen={0.55}
            depth={0.45}
            glow={0.24}
            ripple={0.18}
            wave={0.22}
            variation={0.35}
            mouseInteraction={!reduceMotion}
            interactionStrength={0.35}
            clickRipple={!reduceMotion}
            intro
            fade={0.22}
            lightMode={themeMode !== 'aqua-dark'}
            paused={reduceMotion}
            className="absolute inset-0"
          />
        )}
        <div className="auth-ambient-glow absolute -left-28 -top-24 h-72 w-72 rounded-full blur-3xl" />
        <div className="auth-ambient-glow absolute -bottom-32 -right-24 h-96 w-96 rounded-full blur-3xl" />
      </div>
      {showPond && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <PondScene paused={reduceMotion} interactive={!reduceMotion} />
        </div>
      )}
      {showKoi ? (
        <LiquiGlass
          radius={28}
          blur={2}
          refraction={120}
          bezel={24}
          frost={0.28}
          saturation={1.55}
          specular={0.98}
          hairline={0.85}
          edgeShade={0.4}
          elevated
          className={`${cardClassName} auth-card--liquid-glass border border-white/80 dark:border-gray-700/80`}
          contentClassName="relative space-y-5 p-5 sm:space-y-6 sm:p-8"
        >
          {cardContent}
        </LiquiGlass>
      ) : (
        <div
          className={`${cardClassName} space-y-5 rounded-3xl border border-white/80 bg-white/90 p-5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/[0.03] backdrop-blur-xl dark:border-gray-700/80 dark:bg-[#161b22]/95 dark:shadow-black/40 dark:ring-white/[0.04] sm:space-y-6 sm:p-8`}
        >
          {cardContent}
        </div>
      )}
    </main>
  );
}