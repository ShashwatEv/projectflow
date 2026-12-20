import { useId } from 'react';
import { clamp01, smoothRange } from './lighting';

const fract = (value: number) => value - Math.floor(value);
const stars = Array.from({ length: 122 }, (_, index) => {
  const sample = (salt: number) =>
    fract(Math.sin((index + 1) * 46.37 + salt * 19.23) * 43858.5453);
  return {
    x: sample(1) * 1100,
    y: sample(2) * 380,
    radius: 0.35 + sample(3) ** 4 * 1.35,
    alpha: 0.22 + sample(4) * 0.74,
    color: sample(5) > 0.78 ? '#ffe9d4' : '#dfedff',
  };
});

export function NightSky({
  darkness,
  moonProgress,
}: {
  darkness: number;
  moonProgress: number;
}) {
  const arc = Math.sin(clamp01(moonProgress) * Math.PI);
  const moonX = 50 + clamp01(moonProgress) * 36;
  const moonY = 46 - arc * 24;
  const visibleMoon = smoothRange(0.03, 0.19, arc);
  const moonGradientId = `sky-moon-${useId().replace(/:/g, '')}`;
  const moonFilterId = `${moonGradientId}-grain`;
  const moonEdgeFilterId = `${moonGradientId}-edge`;

  return (
    <div className="sky-night" style={{ opacity: darkness }}>
      <div className="sky-night-shade" />
      <svg
        className="sky-stars"
        viewBox="0 0 1100 380"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {stars.map(({ x, y, radius, alpha, color }, index) => (
          <circle key={index} cx={x} cy={y} r={radius} opacity={alpha} fill={color} />
        ))}
      </svg>
      <div
        className="sky-moon"
        style={{ left: `${moonX}%`, top: `${moonY}%`, opacity: visibleMoon }}
      >
        <svg viewBox="0 0 100 100" className="size-full overflow-hidden rounded-full">
          <defs>
            <radialGradient id={moonGradientId} cx=".38" cy=".35" r=".66">
              <stop stopColor="#f9f8ed" />
              <stop offset=".75" stopColor="#dbe3eb" />
              <stop offset="1" stopColor="#8c9fb9" />
            </radialGradient>
            <filter id={moonFilterId}>
              <feTurbulence type="fractalNoise" baseFrequency=".14" numOctaves="4" seed="18" />
            </filter>
            <filter id={moonEdgeFilterId}>
              <feGaussianBlur stdDeviation="1.6" />
            </filter>
          </defs>
          <circle cx="50" cy="50" r="50" fill={`url(#${moonGradientId})`} />
          <g fill="#7c8696" opacity=".53" filter={`url(#${moonEdgeFilterId})`}>
            <path d="M23 21 35 17 45 22 50 31 46 38 53 45 46 52 35 50 28 41 19 39 16 30ZM60 24l12 2 9 12-4 7-9 2-12-6-2-9ZM25 62l9-7 12 4 4 9-9 14-10 2-9-11ZM60 48l9 3 8-3 8 9-5 12-11 3-8-9Z" />
          </g>
          <path
            d="M0 0h100v100H0z"
            filter={`url(#${moonFilterId})`}
            opacity=".27"
            className="mix-blend-multiply"
          />
          <circle cx="57" cy="77" r="2.4" fill="#f5f3e7" opacity=".65" />
        </svg>
      </div>
    </div>
  );
}
