import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createScene } from './scene';
import { addRipple, createPond, rippleNearKoi, stepPond, STEP } from './simulation';
import still from './pond-still.svg';

export type PondAvailability = 'starting' | 'live' | 'still';
export interface PondHandle {
  reset(): void;
  addRipple(): void;
}

interface Props {
  paused?: boolean;
  interactive?: boolean;
  className?: string;
  onAvailabilityChange?: (value: PondAvailability) => void;
}

const PondScene = forwardRef<PondHandle, Props>(function PondScene(
  { paused = false, interactive = false, className = '', onAvailabilityChange },
  ref
) {
  const glCanvas = useRef<HTMLCanvasElement>(null);
  const stillCanvas = useRef<HTMLCanvasElement>(null);
  const [availability, setAvailability] = useState<PondAvailability>('starting');
  const engine = useRef<{ reset(): void; ripple(): void; sync(paused: boolean): void } | null>(null);
  const initiallyPaused = useRef(paused);

  useImperativeHandle(
    ref,
    () => ({
      reset: () => engine.current?.reset(),
      addRipple: () => engine.current?.ripple(),
    }),
    []
  );

  useEffect(() => {
    onAvailabilityChange?.(availability);
  }, [availability, onAvailabilityChange]);

  useEffect(() => {
    engine.current?.sync(paused);
  }, [paused]);

  useEffect(() => {
    if (availability !== 'still' || !stillCanvas.current) return;
    const canvas = stillCanvas.current;
    const context = canvas.getContext('2d');
    if (!context) return;
    let alive = true;
    const image = new Image();
    image.onload = () => {
      if (!alive) return;
      canvas.width = 1440;
      canvas.height = 900;
      context.drawImage(image, 0, 0, 1440, 900);
    };
    image.src = still;
    return () => {
      alive = false;
      image.onload = null;
    };
  }, [availability]);

  useEffect(() => {
    const canvas = glCanvas.current;
    if (!canvas) return;
    let viewport: ReturnType<typeof createScene>;
    try {
      viewport = createScene(canvas);
    } catch {
      setAvailability('still');
      return;
    }

    let pond = createPond();
    const previous = createPond();
    let stopped = initiallyPaused.current;
    let failed = false;
    let frame = 0;
    let last = 0;
    let accumulator = 0;

    const stopFrame = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = last = accumulator = 0;
    };
    const show = () => {
      if (!failed) viewport.render(pond);
    };
    const animate = (now: number) => {
      frame = 0;
      if (failed || stopped || document.hidden) return;
      if (last) accumulator = Math.min(accumulator + (now - last) / 1000, STEP * 4);
      last = now;
      while (accumulator >= STEP) {
        previous.time = pond.time;
        pond.fish.forEach((koi, i) => {
          const prevFish = previous.fish[i];
          if (prevFish) Object.assign(prevFish, koi);
        });
        stepPond(pond);
        accumulator -= STEP;
      }
      if (pond.time > 0) viewport.render(pond, previous, accumulator / STEP);
      else show();
      frame = requestAnimationFrame(animate);
    };
    const syncFrame = () => {
      stopFrame();
      if (!failed && !stopped && !document.hidden) frame = requestAnimationFrame(animate);
    };
    const resize = () => {
      if (failed) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) {
        viewport.resize(w, h);
        show();
      }
    };
    const disturbed = (event: PointerEvent) => {
      if (failed || stopped || !event.isPrimary || event.button !== 0) return;
      if (canvas.dataset.interactive !== 'true') return;
      const target = event.target;
      if (target !== canvas) {
        if (!(target instanceof Element) || !target.closest('.app-main, .aqua-glass-page')) return;
        if (
          target.closest(
            'button, a, input, select, textarea, label, summary, [role="button"], [role="link"], [role="switch"], [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
          )
        ) {
          return;
        }
      }
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const hit = viewport.pick(
        (event.clientX - bounds.left) / bounds.width,
        (event.clientY - bounds.top) / bounds.height
      );
      if (hit) addRipple(pond, hit.x, hit.z);
    };
    const lost = () => {
      if (failed) return;
      failed = true;
      stopFrame();
      viewport.dispose();
      engine.current = null;
      setAvailability('still');
    };

    engine.current = {
      reset() {
        pond = createPond();
        accumulator = 0;
        show();
      },
      ripple() {
        if (!stopped && !failed) rippleNearKoi(pond);
      },
      sync(value) {
        stopped = value;
        syncFrame();
      },
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    document.addEventListener('pointerdown', disturbed, true);
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', syncFrame);

    try {
      resize();
      syncFrame();
      setAvailability('live');
    } catch {
      lost();
    }

    return () => {
      stopFrame();
      observer.disconnect();
      document.removeEventListener('pointerdown', disturbed, true);
      canvas.removeEventListener('webglcontextlost', lost);
      document.removeEventListener('visibilitychange', syncFrame);
      if (!failed) viewport.dispose();
      engine.current = null;
    };
  }, []);

  return (
    <div
      className={`auth-pond-canvas absolute inset-0 overflow-hidden bg-[#112820] ${className}`}
      aria-hidden="true"
    >
      {availability !== 'live' && (
        <>
          <img
            src={still}
            alt=""
            className="absolute inset-0 size-full object-cover"
            onError={(e) => {
              e.currentTarget.hidden = true;
            }}
          />
          {availability === 'still' && (
            <canvas ref={stillCanvas} className="absolute inset-0 size-full object-cover" />
          )}
        </>
      )}
      <canvas
        ref={glCanvas}
        data-interactive={interactive}
        className={`absolute inset-0 size-full ${
          availability !== 'live'
            ? 'invisible'
            : interactive && !paused
            ? 'pointer-events-auto cursor-crosshair touch-pan-y'
            : 'pointer-events-none'
        }`}
      />
    </div>
  );
});

export default PondScene;