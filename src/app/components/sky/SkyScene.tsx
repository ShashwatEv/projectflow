import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ForegroundWeather, CloudGrade } from './Atmosphere';
import CloudVolume from './CloudVolume';
import { DAY_LENGTH_MINUTES, MIDDAY_MINUTES, SKY_CYCLE_DURATION_MS, getSkyLighting } from './lighting';
import { NightSky } from './SkyLighting';
import { skyWeather } from './weather';

type SkyBird = {
  x: number;
  y: number;
  size: number;
  type: 'gull' | 'goose';
  delay: number;
};

const birds: SkyBird[] = [
  { x: 59, y: 34, size: 38, type: 'gull', delay: 0 },
  { x: 62, y: 37, size: 31, type: 'gull', delay: -2 },
  { x: 55, y: 38, size: 27, type: 'gull', delay: -4 },
  { x: 65, y: 32, size: 22, type: 'gull', delay: -6 },
  { x: 83, y: 24, size: 24, type: 'goose', delay: -5 },
  { x: 85, y: 27, size: 19, type: 'goose', delay: -5.2 },
  { x: 79.8, y: 27.4, size: 19, type: 'goose', delay: -5.3 },
  { x: 87, y: 30.2, size: 15, type: 'goose', delay: -5.4 },
  { x: 77.5, y: 31, size: 15, type: 'goose', delay: -5.6 },
];

function Bird({ bird }: { bird: SkyBird }) {
  const { x, y, size, delay, type } = bird;
  const wing =
    type === 'goose'
      ? 'M32 22C23 16 17 10 5 8c6 5 9 11 16 16l10 1Z'
      : 'M32 22C23 12 15 6 1 12l13 1c5 3 10 10 17 13Z';
  const shade = type === 'gull' ? '#edf5fc' : '#38495b';

  return (
    <div className="sky-bird-position" style={{ left: `${x}%`, top: `${y}%` }}>
      <svg
        width={size}
        viewBox="0 0 64 40"
        className={`sky-bird-shadow ${type === 'gull' ? 'sky-bird-drift' : 'sky-goose-trim'}`}
        style={{ animationDelay: `${delay}s` }}
        aria-hidden="true"
      >
        <g
          className={type === 'gull' ? 'sky-gull-wing' : 'sky-bird-wing'}
          style={{ transformOrigin: '32px 23px', animationDelay: `${delay}s` }}
        >
          <path d={wing} fill={shade} />
          <path d={wing} transform="translate(64 0) scale(-1 1)" fill={shade} />
          {type === 'gull' && (
            <>
              <path d="M1 12q9-3 14 1L8 13Zm62 0q-9-3-14 1l7 0Z" fill="#35435a" />
            </>
          )}
        </g>
        <path
          d={
            type === 'goose'
              ? 'M29 32l1-10 2-7 4-3 3 1-4 3-1 7 1 9-3-2Z'
              : 'M27 33l2-10 2-5 3-1 3 4-2 3 2 10-5-3Z'
          }
          fill={type === 'gull' ? '#d3e2f2' : '#303347'}
        />
      </svg>
    </div>
  );
}

function Balloon({ far = false }: { far?: boolean }) {
  const id = far ? 'far' : 'near';

  return (
    <svg
      viewBox="0 0 76 106"
      className={`sky-balloon ${far ? 'sky-balloon--far' : 'sky-balloon--near'}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`sky-balloon-${id}`}>
          <stop stopColor={far ? '#3b728c' : '#963c28'} />
          <stop offset=".42" stopColor={far ? '#b8dbe2' : '#f6a258'} />
          <stop offset=".65" stopColor={far ? '#77a6b0' : '#e56a40'} />
          <stop offset="1" stopColor={far ? '#295f7c' : '#963e30'} />
        </linearGradient>
      </defs>
      <path
        d="M38 3C18 3 4 16 4 35c0 24 15 36 26 49h16c11-13 26-25 26-49C72 16 58 3 38 3Z"
        fill={`url(#sky-balloon-${id})`}
      />
      <path
        d="M38 3C20 4 13 17 13 35c0 22 12 36 19 49h4C28 56 27 20 38 3Zm0 0c18 1 25 14 25 32 0 22-12 36-19 49h-4c8-28 9-64-2-81Z"
        fill={far ? '#edf8f1' : '#ffe1a2'}
        opacity=".79"
      />
      <path d="m31 83 3 13m11-13-3 13" stroke="#60422d" strokeWidth="1.6" />
      <path d="M31 95h14l-2 8H33Z" fill="#7f4b2c" />
    </svg>
  );
}

function initialReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export default function SkyScene({ paused = false }: { paused?: boolean }) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const [minutes, setMinutes] = useState(MIDDAY_MINUTES);
  const [isVisible, setIsVisible] = useState(
    () => typeof document === 'undefined' || !document.hidden
  );
  const [systemReducedMotion, setSystemReducedMotion] = useState(initialReducedMotion);
  const [imageError, setImageError] = useState(false);
  const motionPaused = paused || !isVisible || systemReducedMotion;
  const light = getSkyLighting(minutes);
  const cycleDaylight = Math.round(light.sunlight * 100);
  const cycleBrightness = Math.round(light.ambient * 100) / 100;
  const cycleDarkness = Math.round(light.darkness * 100);
  const weather =
    minutes < 6 * 60 + 30 ? skyWeather[1] : minutes >= 17 * 60 ? skyWeather[2] : skyWeather[0];

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--theme-cycle-daylight', `${cycleDaylight}%`);
    root.style.setProperty('--theme-cycle-brightness', cycleBrightness.toFixed(2));
    root.style.setProperty('--theme-cycle-darkness', `${(cycleDarkness * 0.44).toFixed(2)}%`);
  }, [cycleBrightness, cycleDarkness, cycleDaylight]);

  useEffect(() => {
    return () => {
      const root = document.documentElement;
      root.style.removeProperty('--theme-cycle-daylight');
      root.style.removeProperty('--theme-cycle-brightness');
      root.style.removeProperty('--theme-cycle-darkness');
    };
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotionPreference = () => setSystemReducedMotion(mediaQuery.matches);
    mediaQuery.addEventListener('change', syncMotionPreference);
    return () => mediaQuery.removeEventListener('change', syncMotionPreference);
  }, []);

  useEffect(() => {
    const syncVisibility = () => setIsVisible(!document.hidden);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  useEffect(() => {
    if (motionPaused) return;

    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = now - last;
      last = now;
      setMinutes((value) => (value + (elapsed * DAY_LENGTH_MINUTES) / SKY_CYCLE_DURATION_MS) % DAY_LENGTH_MINUTES);
    }, 250);
    return () => window.clearInterval(timer);
  }, [motionPaused]);

  useEffect(() => {
    const resetPerspective = () => {
      sceneRef.current?.style.setProperty('--sky-scene-x', '0px');
      sceneRef.current?.style.setProperty('--sky-scene-y', '0px');
    };
    const shiftPerspective = (event: PointerEvent) => {
      if (motionPaused || event.pointerType !== 'mouse') return;
      sceneRef.current?.style.setProperty(
        '--sky-scene-x',
        `${(0.5 - event.clientX / window.innerWidth) * 26}px`
      );
      sceneRef.current?.style.setProperty(
        '--sky-scene-y',
        `${(0.5 - event.clientY / window.innerHeight) * 18}px`
      );
    };

    window.addEventListener('pointermove', shiftPerspective);
    window.addEventListener('blur', resetPerspective);
    return () => {
      window.removeEventListener('pointermove', shiftPerspective);
      window.removeEventListener('blur', resetPerspective);
    };
  }, [motionPaused]);

  return (
    <div
      ref={sceneRef}
      className="sky-scene"
      data-paused={motionPaused ? 'true' : 'false'}
      style={{
        '--sky-scene-x': '0px',
        '--sky-scene-y': '0px',
        '--sky-drift-duration': `${30 - weather.wind}s`,
      } as CSSProperties}
      aria-hidden="true"
    >
      <CloudGrade sunlight={light.sunlight} warm={light.warm} evening={light.afternoon} />
      <div className="sky-scene-base" style={{ filter: light.filter }}>
        <div className="sky-scene-gradient" />
        <div className="sky-cloud-distant">
          {!imageError && (
            <img
              src={`${import.meta.env.BASE_URL}skyward-clouds.webp`}
              alt=""
              onError={() => setImageError(true)}
            />
          )}
          <div className="sky-cloud-bank">
            <CloudVolume />
          </div>
        </div>
      </div>
      <NightSky
        darkness={light.darkness * (1 - weather.haze * 0.55)}
        moonProgress={light.moonProgress}
      />
      <div
        className="sky-twilight-glow"
        style={{
          opacity: light.warm,
          background: `radial-gradient(ellipse at ${light.glowX}% 62%, rgb(${light.twilight} / .57), transparent 56%)`,
        }}
      />
      <div
        className="sky-scene-life"
        style={{
          filter: light.filter,
          opacity: 1 - light.darkness * 0.92,
          '--sky-motion': motionPaused ? 'paused' : 'running',
          '--sky-drift-duration': `${30 - weather.wind}s`,
        } as CSSProperties}
      >
        {birds.filter(({ type }) => type === 'gull').map((bird) => (
          <Bird key={`${bird.type}-${bird.x}`} bird={bird} />
        ))}
        <div className="sky-goose-formation">
          {birds.filter(({ type }) => type === 'goose').map((bird) => (
            <Bird key={`${bird.type}-${bird.x}`} bird={bird} />
          ))}
        </div>
        <Balloon far />
        <Balloon />
      </div>
      <ForegroundWeather weather={weather} darkness={light.darkness} paused={motionPaused} />
      <div className="sky-scene-wash" />
    </div>
  );
}
