import type { ReactNode } from 'react';
import PondScene from './pond/PondScene';
import { useTheme } from '../../context/ThemeContext';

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
  const { reduceMotion } = useTheme();

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-indigo-50/50 to-white px-3 py-5 transition-colors dark:from-[#090d17] dark:via-[#111827] dark:to-[#0d1117] sm:px-6 sm:py-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="auth-ambient-glow absolute -left-28 -top-24 h-72 w-72 rounded-full blur-3xl" />
        <div className="auth-ambient-glow absolute -bottom-32 -right-24 h-96 w-96 rounded-full blur-3xl" />
      </div>
      {showKoi && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <PondScene paused={reduceMotion} interactive={false} />
        </div>
      )}
      <div
        className={`auth-card relative z-10 w-full max-w-md space-y-5 overflow-hidden rounded-3xl border border-white/80 bg-white/90 p-5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/[0.03] backdrop-blur-xl dark:border-gray-700/80 dark:bg-[#161b22]/95 dark:shadow-black/40 dark:ring-white/[0.04] sm:space-y-6 sm:p-8 ${
          showKoi ? 'auth-card--liquid-glass' : ''
        } ${className}`}
      >
        <div
          aria-hidden="true"
          className="auth-card-accent-line pointer-events-none absolute inset-x-10 top-0 h-px"
        />
        {children}
      </div>
    </main>
  );
}