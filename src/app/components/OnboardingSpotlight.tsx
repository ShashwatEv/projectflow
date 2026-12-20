import { useEffect, useState, useRef, useCallback } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  X,
  Sparkles,
  Compass,
  GripHorizontal,
  Keyboard,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useAccentTheme } from '../../lib/useAccentTheme';
import { useTheme } from '../../context/ThemeContext';

interface ShortcutTip {
  keys: string[];
  label: string;
}

interface SpotlightProps {
  targetSelector: string;
  title: string;
  description: string;
  actionHint: string;
  illustration?: string;
  badge?: string;
  shortcuts?: ShortcutTip[];
  stepIndex: number;
  totalSteps: number;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export default function OnboardingSpotlight({
  targetSelector,
  title,
  description,
  actionHint,
  illustration,
  badge,
  shortcuts,
  stepIndex,
  totalSteps,
  onNext,
  onBack,
  onSkip,
}: SpotlightProps) {
  const theme = useAccentTheme();
  const { themeMode } = useTheme();
  const isAquaTheme = themeMode === 'aqua-dark';
  const spotlightOverlayColor = isAquaTheme
    ? 'rgba(1, 13, 17, 0.62)'
    : 'rgba(5, 8, 15, 0.72)';
  const [rect, setRect] = useState<TargetRect | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('pf_tour_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  // Drag State
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ startX: number; startY: number; initialOffsetX: number; initialOffsetY: number }>({
    startX: 0,
    startY: 0,
    initialOffsetX: 0,
    initialOffsetY: 0,
  });

  // Reset drag position on step changes
  useEffect(() => {
    setDragOffset({ x: 0, y: 0 });
  }, [stepIndex]);

  useEffect(() => {
    try {
      window.localStorage.setItem('pf_tour_collapsed', isCollapsed ? 'true' : 'false');
    } catch {
      console.warn('Could not save the onboarding guide display preference.');
    }
  }, [isCollapsed]);

  const calculatePosition = useCallback(() => {
    const el = document.querySelector(targetSelector);
    if (el) {
      const domRect = el.getBoundingClientRect();
      if (domRect.width > 0 && domRect.height > 0) {
        setRect({
          top: domRect.top,
          left: domRect.left,
          width: domRect.width,
          height: domRect.height,
        });
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return true;
      }
    }
    return false;
  }, [targetSelector]);

  useEffect(() => {
    calculatePosition();

    let retries = 0;
    const interval = setInterval(() => {
      retries++;
      if (calculatePosition() || retries >= 15) {
        clearInterval(interval);
      }
    }, 100);

    const observer = new MutationObserver(() => {
      calculatePosition();
    });

    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', calculatePosition);
    window.addEventListener('scroll', calculatePosition);

    return () => {
      clearInterval(interval);
      observer.disconnect();
      window.removeEventListener('resize', calculatePosition);
      window.removeEventListener('scroll', calculatePosition);
    };
  }, [targetSelector, calculatePosition]);

  // Drag Event Handlers
  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialOffsetX: dragOffset.x,
      initialOffsetY: dragOffset.y,
    };
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartRef.current.startX;
      const dy = e.clientY - dragStartRef.current.startY;
      setDragOffset({
        x: dragStartRef.current.initialOffsetX + dx,
        y: dragStartRef.current.initialOffsetY + dy,
      });
    };

    const handlePointerUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
    }

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isDragging]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return;

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        onNext();
      } else if (event.key === 'ArrowLeft' && stepIndex > 0) {
        event.preventDefault();
        onBack();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onSkip();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBack, onNext, onSkip, stepIndex]);

  const padding = 10;
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;

  const cardWidth = isCollapsed ? 300 : 420;
  const baseTop = rect
    ? Math.min(viewportHeight - (tooltipRef.current?.offsetHeight ?? 480) - 20, Math.max(20, rect.top + rect.height + 16))
    : viewportHeight / 2 - 220;

  const baseLeft = rect
    ? Math.min(viewportWidth - (cardWidth + 20), Math.max(20, rect.left))
    : viewportWidth / 2 - cardWidth / 2;

  const tooltipHeight = tooltipRef.current?.offsetHeight ?? (isCollapsed ? 72 : 480);
  const computedTop = Math.max(10, Math.min(viewportHeight - tooltipHeight - 10, baseTop + dragOffset.y));
  const computedLeft = Math.max(10, Math.min(viewportWidth - (cardWidth + 10), baseLeft + dragOffset.x));

  return (
    <div className={`fixed inset-0 z-50 pointer-events-auto transition-opacity duration-300 ${
      isAquaTheme ? 'aqua-glass-page' : ''
    }`}>
      <span className="sr-only" aria-live="polite">
        Step {stepIndex + 1} of {totalSteps}: {title}
      </span>
      {/* SVG Spotlight Cutout Mask */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none">
        <defs>
          <mask id="spotlight-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={rect.left - padding}
                y={rect.top - padding}
                width={rect.width + padding * 2}
                height={rect.height + padding * 2}
                rx="16"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill={spotlightOverlayColor}
          mask="url(#spotlight-mask)"
        />
      </svg>

      {/* Target Pulsing Boundary Outline */}
      {rect && (
        <div
          style={{
            top: rect.top - padding,
            left: rect.left - padding,
            width: rect.width + padding * 2,
            height: rect.height + padding * 2,
          }}
          className={`absolute rounded-2xl border-2 ${theme.borderAccent} pointer-events-none shadow-lg shadow-indigo-500/20 animate-pulse transition-all duration-200`}
        />
      )}

      {/* Draggable Theme-Adaptive Floating Guide Box */}
      <div
        ref={tooltipRef}
        data-aqua-surface={isAquaTheme ? 'onboarding-spotlight' : undefined}
        style={{
          top: computedTop,
          left: computedLeft,
        }}
        className={`absolute max-h-[min(86dvh,680px)] max-w-[calc(100vw-2.5rem)] overflow-y-auto overscroll-contain rounded-3xl border border-border bg-background text-xs text-foreground shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-200 select-none ${
          isCollapsed ? 'w-[300px]' : 'w-[420px]'
        }`}
      >
        {/* Top Accent Strip */}
        <div className={`h-1 w-full ${theme.progressBar}`} />
        <div
          role="progressbar"
          aria-label="Tour progress"
          aria-valuemin={0}
          aria-valuemax={totalSteps}
          aria-valuenow={stepIndex + 1}
          className="h-1 w-full bg-muted"
        >
          <div
            className={`h-full transition-[width] duration-300 ${theme.progressBar}`}
            style={{ width: `${((stepIndex + 1) / totalSteps) * 100}%` }}
          />
        </div>

        {/* Header - Drag Handle */}
        <div
          onPointerDown={handlePointerDown}
          className="flex touch-none cursor-grab items-center justify-between border-b border-border px-5 pb-3 pt-4 active:cursor-grabbing"
          title="Drag to move guide"
        >
          <div className="flex min-w-0 items-center gap-2.5 pointer-events-none">
            <div className={`p-1.5 rounded-xl ${theme.bgSubtle} ${theme.textAccent} border ${theme.borderAccent}/30`}>
              <Sparkles size={16} />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Step {stepIndex + 1} of {totalSteps}
              </span>
              <h4 className="line-clamp-1 text-sm font-bold text-foreground">{title}</h4>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <GripHorizontal size={15} className="text-gray-400 dark:text-gray-500" />
            <button
              type="button"
              onClick={() => setIsCollapsed((current) => !current)}
              aria-label={isCollapsed ? 'Expand tour guide' : 'Minimize tour guide'}
              aria-expanded={!isCollapsed}
              title={isCollapsed ? 'Expand tour guide' : 'Minimize tour guide'}
              onPointerDown={(e) => e.stopPropagation()}
              className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isCollapsed ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
            </button>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Close tour"
              title="Close tour"
              onPointerDown={(e) => e.stopPropagation()}
              className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {!isCollapsed && illustration && (
          <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-border bg-muted">
            <img
              key={illustration}
              src={illustration}
              alt={title}
              className="h-full w-full object-contain p-3 transition-all duration-300"
            />
            {badge && (
              <span className={`pointer-events-none absolute left-3.5 top-3 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wide shadow-xs backdrop-blur-xs ${theme.borderAccent} ${theme.bgSubtle} ${theme.textAccent}`}>
                {badge}
              </span>
            )}
          </div>
        )}

        {!isCollapsed && (
          <div className="px-5 py-3.5 space-y-3">
          <p className="text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>

          {/* Action Hint with Full Multiline Text Wrap */}
          <div data-aqua-surface={isAquaTheme ? 'onboarding-hint' : undefined} className="flex items-start gap-2.5 rounded-2xl border border-border bg-muted p-3 font-mono text-[11px] text-muted-foreground">
            <Compass size={15} className={`${theme.textAccent} shrink-0 mt-0.5`} />
            <span className="break-words whitespace-normal leading-relaxed text-foreground">
              {actionHint}
            </span>
          </div>

          {shortcuts && shortcuts.length > 0 && (
            <section
              aria-label="Keyboard shortcuts"
              data-aqua-surface={isAquaTheme ? 'onboarding-shortcuts' : undefined}
              className="rounded-2xl border border-border bg-muted/80 p-3"
            >
              <h5 className="mb-2.5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                <Keyboard size={13} className={theme.textAccent} />
                Quick shortcuts
              </h5>
              <div className="grid grid-cols-2 gap-2">
                {shortcuts.map(({ keys, label }) => (
                  <div
                    key={label}
                    className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-card px-2.5 py-2"
                  >
                    <span className="truncate text-[10px] font-medium text-muted-foreground">{label}</span>
                    <span className="flex shrink-0 items-center gap-0.5">
                      {keys.map((key) => (
                        <kbd
                          key={key}
                          className="rounded-md border border-border bg-muted px-1 py-0.5 text-[9px] font-bold leading-none text-foreground shadow-[0_1px_0_rgba(0,0,0,0.08)]"
                        >
                          {key}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
          </div>
        )}

        {/* Footer Navigation */}
        {!isCollapsed && (
          <div className="flex items-center justify-between border-t border-border px-5 pb-4 pt-2">
          <button
            type="button"
            onClick={onSkip}
            className="text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground hover:underline"
          >
            Skip Guide
          </button>

          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={onBack}
                className="flex items-center gap-1 rounded-xl bg-muted px-3.5 py-1.5 font-bold text-foreground transition-all hover:bg-accent"
              >
                <ArrowLeft size={13} />
                <span>Back</span>
              </button>
            )}

            <button
              type="button"
              onClick={onNext}
              className={`px-4.5 py-1.5 rounded-xl ${theme.btnPrimary} text-white font-bold flex items-center gap-1 shadow-md transition-all active:scale-95`}
            >
              <span>{stepIndex === totalSteps - 1 ? 'Finish' : 'Next'}</span>
              <ArrowRight size={13} />
            </button>
          </div>
          </div>
        )}
      </div>
    </div>
  );
}